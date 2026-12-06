import {normalize,hasUsefulVideoEvidence,type VideoAnalysisResult} from '../../../lib/video-analysis';
import {downloadStoredVideo,deleteStoredVideo,verifyTicket,MAX_STORED_VIDEO_BYTES,permittedMime} from '../../../lib/video-storage';

export const maxDuration=300;

const FALLBACK_MODELS=['gemini-2.5-flash','gemini-3.8-flash','gemini-3.7-flash','gemini-3.6-flash'];
const CACHE_DURATION=5*60*1000;
const MAX_VIDEO_BYTES=MAX_STORED_VIDEO_BYTES;
const MAX_DURATION_SECONDS=60*60;
const INLINE_VIDEO_BYTES=14*1024*1024;
const INLINE_DURATION_SECONDS=60;
const TRANSIENT_RETRIES=0;
const MODEL_LIST_TIMEOUT=10000;
const PROVIDER_TIMEOUT=30000;
// Transferring a 40–50 MB whole video needs a longer deadline than small JSON requests.
const GEMINI_FILE_TRANSFER_TIMEOUT=115000;
const GENERATE_TIMEOUT=70000;
const ANALYSIS_DEADLINE=105000;
const FILE_PROCESSING_TIMEOUT=120000;
let modelCache:{expiresAt:number;models:Set<string>}|undefined;

type ProviderFailure={status:number;message:string;body:string;retryAfter:string|null};
type GeminiMime='video/mp4'|'video/webm'|'video/mov';
type UploadedGeminiFile={name:string;uri:string;mimeType:GeminiMime};
type AnalysisEvent={type:'stage';message:string}|{type:'model';model:string}|{type:'result';model:string;analysis:VideoAnalysisResult}|{type:'error';status:number;error:string};

function sanitizeProviderText(text:string,key:string){
 return text.replaceAll(key,'[REDACTED]').replace(/AIza[\w-]{20,}/g,'[REDACTED]').replace(/Bearer\s+[^\s"']+/gi,'Bearer [REDACTED]').slice(0,2000);
}

async function responseBody(response:Response,key:string):Promise<{body:string;message:string}>{
 const body=sanitizeProviderText(await response.text(),key);
 let message=body;
 try{const parsed=JSON.parse(body);if(typeof parsed?.error?.message==='string')message=parsed.error.message;}catch{}
 return {body,message:message.slice(0,1000)};
}

function providerFailure(response:Response,detail:{body:string;message:string}):ProviderFailure{
 return {status:response.status,message:detail.message,body:detail.body,retryAfter:response.headers.get('retry-after')};
}

function logProviderFailure(label:string,model:string|undefined,failure:ProviderFailure){
 console.error(`[video-analysis] ${label}`,JSON.stringify({model,status:failure.status,body:failure.body}));
}

async function discoverCompatibleModels(key:string,primary:string):Promise<string[]>{
 if(modelCache&&modelCache.expiresAt>Date.now())return ['gemini-2.5-flash',primary,...FALLBACK_MODELS].filter((model,index,all)=>all.indexOf(model)===index&&modelCache!.models.has(model));
 const available=new Set<string>();
 let pageToken='';
 for(let page=0;page<4;page++){
  const url=new URL('https://generativelanguage.googleapis.com/v1beta/models');
  url.searchParams.set('pageSize','1000');
  if(pageToken)url.searchParams.set('pageToken',pageToken);
  const response=await fetch(url,{headers:{'x-goog-api-key':key},signal:AbortSignal.timeout(MODEL_LIST_TIMEOUT)});
  if(!response.ok){
   const detail=await responseBody(response,key);
   const failure=providerFailure(response,detail);
   logProviderFailure('Gemini model discovery failed',undefined,failure);
   throw failure;
  }
  const data=await response.json() as {models?:{name?:string;supportedGenerationMethods?:string[]}[];nextPageToken?:string};
  for(const entry of data.models||[]){
   const name=entry.name?.replace(/^models\//,'');
   if(name&&entry.supportedGenerationMethods?.includes('generateContent'))available.add(name);
  }
  pageToken=data.nextPageToken||'';
  if(!pageToken)break;
 }
 modelCache={expiresAt:Date.now()+CACHE_DURATION,models:available};
 return [primary,...FALLBACK_MODELS].filter((model,index,all)=>all.indexOf(model)===index&&available.has(model));
}

function retryDelay(retryAfter:string|null,retry:number):number{
 if(retryAfter){
  const seconds=Number(retryAfter);
  const requested=Number.isFinite(seconds)?seconds*1000:Date.parse(retryAfter)-Date.now();
  if(Number.isFinite(requested)&&requested>=0)return requested<=8000?requested:-1;
 }
 return Math.min(800,250*2**retry)+Math.floor(Math.random()*200);
}

function errorMessage(status:number,detail:string,model='Gemini'):string{
 const suffix=detail?` Provider detail: ${detail}`:'';
 if(status===400)return `Gemini rejected the video request (HTTP 400).${suffix}`;
 if(status===401)return `Gemini rejected the API credentials (HTTP 401). Check GEMINI_API_KEY.${suffix}`;
 if(status===403)return `Gemini denied access to this model or API (HTTP 403). Check project permissions.${suffix}`;
 if(status===404)return `${model} is unavailable (HTTP 404).${suffix}`;
 if(status===429)return `Gemini quota or request limit was reached (HTTP 429). Check quota and retry later.${suffix}`;
 if(status===503)return `Gemini is temporarily unavailable (HTTP 503).${suffix}`;
 return `Gemini request failed (HTTP ${status}).${suffix}`;
}

function geminiMimeType(mimeType:string):GeminiMime|null{
 if(mimeType==='video/mp4'||mimeType==='video/webm')return mimeType;
 if(mimeType==='video/quicktime')return 'video/mov';
 return null;
}

async function hasValidSignature(file:File,mimeType:GeminiMime):Promise<boolean>{
 const header=new Uint8Array(await file.slice(0,12).arrayBuffer());
 if(mimeType==='video/webm')return header.length>=4&&header[0]===0x1a&&header[1]===0x45&&header[2]===0xdf&&header[3]===0xa3;
 return header.length>=8&&String.fromCharCode(...header.slice(4,8))==='ftyp';
}

async function validateVideoRequest(req:Request):Promise<{file:File;mimeType:GeminiMime;duration:number;storedPath?:string}>{
 if(req.headers.get('content-type')?.includes('application/json')){
  let payload:{path?:string;ticket?:string;mimeType?:string;size?:number;duration?:number};
  try{payload=await req.json();}catch{throw Object.assign(new Error('Invalid video upload reference.'),{status:400});}
  const mime=permittedMime(payload.mimeType);
  const size=Number(payload.size),duration=Number(payload.duration);
  if(!mime||!Number.isInteger(size)||size<=0||size>MAX_VIDEO_BYTES||!Number.isFinite(duration)||duration<=0||duration>MAX_DURATION_SECONDS||typeof payload.path!=='string'||typeof payload.ticket!=='string'||!verifyTicket(payload.path,mime,size,duration,payload.ticket)){
   throw Object.assign(new Error('Video upload authorization is invalid or expired. Please upload again.'),{status:403});
  }
  const bytes=await downloadStoredVideo(payload.path,size,req.signal);
  const uploaded=new File([bytes],'cricket-video',{type:mime});
  const geminiMime=geminiMimeType(mime);
  if(!geminiMime||!await hasValidSignature(uploaded,geminiMime))throw Object.assign(new Error('Uploaded file is not a supported video.'),{status:415});
  return {file:uploaded,mimeType:geminiMime,duration,storedPath:payload.path};
 }

 const declaredLength=Number(req.headers.get('content-length'));
 if(Number.isFinite(declaredLength)&&declaredLength>MAX_VIDEO_BYTES+1024*1024)throw Object.assign(new Error('Video exceeds the 100 MB upload limit.'),{status:413});
 let form:FormData;
 try{form=await req.formData();}catch{throw Object.assign(new Error('Upload the video as multipart form data.'),{status:400});}
 const uploaded=form.get('video');
 if(!(uploaded instanceof File)||uploaded.size===0)throw Object.assign(new Error('Choose a video file to analyze.'),{status:400});
 if(uploaded.size>MAX_VIDEO_BYTES)throw Object.assign(new Error('Video exceeds the 100 MB upload limit.'),{status:413});
 const mimeType=geminiMimeType(String(form.get('mimeType')||uploaded.type));
 if(!mimeType)throw Object.assign(new Error('Use an MP4, WebM, or QuickTime video.'),{status:415});
 if(!await hasValidSignature(uploaded,mimeType))throw Object.assign(new Error('The uploaded file does not match a supported video format.'),{status:415});
 const duration=Number(form.get('duration'));
 if(!Number.isFinite(duration)||duration<=0)throw Object.assign(new Error('Video duration could not be read. Wait for the preview to load, then try again.'),{status:422});
 if(duration>MAX_DURATION_SECONDS)throw Object.assign(new Error('Videos must be 60 minutes or shorter.'),{status:413});
 return {file:uploaded,mimeType,duration};
}

async function uploadToGemini(file:File,mimeType:GeminiMime,key:string,signal:AbortSignal,onUploaded:(file:UploadedGeminiFile)=>void):Promise<UploadedGeminiFile>{
 const start=await fetch('https://generativelanguage.googleapis.com/upload/v1beta/files',{method:'POST',headers:{'x-goog-api-key':key,'X-Goog-Upload-Protocol':'resumable','X-Goog-Upload-Command':'start','X-Goog-Upload-Header-Content-Length':String(file.size),'X-Goog-Upload-Header-Content-Type':mimeType,'Content-Type':'application/json'},body:JSON.stringify({file:{display_name:file.name.slice(0,100)}}),signal:AbortSignal.any([signal,AbortSignal.timeout(PROVIDER_TIMEOUT)])});
 if(!start.ok){const detail=await responseBody(start,key);const failure=providerFailure(start,detail);logProviderFailure('Gemini Files API upload initialization failed',undefined,failure);throw failure;}
 const uploadUrl=start.headers.get('x-goog-upload-url');
 if(!uploadUrl)throw Object.assign(new Error('Gemini Files API did not return an upload URL.'),{status:502});
 let parsedUrl:URL;
 try{parsedUrl=new URL(uploadUrl);}catch{throw Object.assign(new Error('Gemini Files API returned an invalid upload URL.'),{status:502});}
 if(parsedUrl.protocol!=='https:'||parsedUrl.hostname!=='generativelanguage.googleapis.com')throw Object.assign(new Error('Gemini Files API returned an untrusted upload URL.'),{status:502});
 const bytes=Buffer.from(await file.arrayBuffer());
 let uploaded:Response;
 try{uploaded=await fetch(parsedUrl,{method:'POST',headers:{'Content-Length':String(bytes.byteLength),'X-Goog-Upload-Offset':'0','X-Goog-Upload-Command':'upload, finalize'},body:bytes,signal:AbortSignal.any([signal,AbortSignal.timeout(GEMINI_FILE_TRANSFER_TIMEOUT)])});}
 catch(error){
  if(signal.aborted)throw error;
  console.error('[video-analysis] Gemini file transfer connection failure',error instanceof Error?error.name:'Unknown failure');
  throw Object.assign(new Error('Gemini video transfer failed or exceeded its network timeout. The temporary upload reached storage, but Gemini did not receive it. Try again or use a smaller MP4 file.'),{status:503});
 }
 if(!uploaded.ok){const detail=await responseBody(uploaded,key);const failure=providerFailure(uploaded,detail);logProviderFailure('Gemini Files API upload failed',undefined,failure);throw failure;}
 const payload=await uploaded.json() as {file?:{name?:string;uri?:string;state?:string}};
 const resource=payload.file;
 if(!resource?.name||!/^files\/[A-Za-z0-9._-]+$/.test(resource.name))throw Object.assign(new Error('Gemini Files API returned invalid file metadata.'),{status:502});
 const uploadedFile={name:resource.name,uri:resource.uri||'',mimeType};
 onUploaded(uploadedFile);
 return await waitForReadyFile(uploadedFile,key,signal);
}

async function waitForReadyFile(file:UploadedGeminiFile,key:string,signal:AbortSignal):Promise<UploadedGeminiFile>{
 const deadline=Date.now()+FILE_PROCESSING_TIMEOUT;
 while(Date.now()<deadline){
  const response=await fetch(`https://generativelanguage.googleapis.com/v1beta/${file.name}`,{headers:{'x-goog-api-key':key},signal:AbortSignal.any([signal,AbortSignal.timeout(PROVIDER_TIMEOUT)])});
  if(!response.ok){const detail=await responseBody(response,key);const failure=providerFailure(response,detail);logProviderFailure('Gemini file status check failed',undefined,failure);throw failure;}
  const resource=await response.json() as {name?:string;uri?:string;state?:string;error?:{message?:string}};
  if(resource.state==='ACTIVE'){
   if(!resource.uri)throw Object.assign(new Error('Gemini file became active without a video URI.'),{status:502});
   return {...file,uri:resource.uri};
  }
  if(resource.state==='FAILED')throw Object.assign(new Error(resource.error?.message||'Gemini could not process this video.'),{status:422});
  if(resource.state!=='PROCESSING')throw Object.assign(new Error(`Unexpected Gemini file state: ${resource.state||'unknown'}.`),{status:502});
  await new Promise(resolve=>setTimeout(resolve,2000));
 }
 throw Object.assign(new Error('Gemini video processing timed out. Try a shorter clip.'),{status:503});
}

async function deleteGeminiFile(file:UploadedGeminiFile,key:string){
 try{
  const response=await fetch(`https://generativelanguage.googleapis.com/v1beta/${file.name}`,{method:'DELETE',headers:{'x-goog-api-key':key},signal:AbortSignal.timeout(PROVIDER_TIMEOUT)});
  if(!response.ok){const detail=await responseBody(response,key);const failure=providerFailure(response,detail);logProviderFailure('Gemini temporary video cleanup failed',undefined,failure);}
 }catch(error){console.error('[video-analysis] Gemini temporary video cleanup failed',sanitizeProviderText(error instanceof Error?error.message:'Unknown error',key));}
}

function promptFor(duration:number){
 const first=(duration*0.25).toFixed(1);
 const middle=(duration*0.50).toFixed(1);
 const late=(duration*0.75).toFixed(1);
 return `You are analyzing ONE COMPLETE, REAL cricket video of ${duration.toFixed(1)} seconds. Your job is to explain what actually occurs from START TO FINISH. Do not stop after describing the setup or the first second. The full video is attached before this prompt.

MANDATORY TEMPORAL PROCEDURE:
(1) Inspect 00:00 through ${first}s: bowler approach, field and batter setup.
(2) Inspect ${first}s through ${middle}s: approach, bowling arm, delivery stride and visible release.
(3) Inspect ${middle}s through ${late}s: ball travel, striker's footwork, bat swing, shot selection and any visible contact.
(4) Inspect ${late}s through ${duration.toFixed(1)}s: follow-through, ball travel, fielding response and visible outcome.
These are ANALYSIS CHECKPOINTS, not claims that a particular event must occur at those times. Locate real events at their actual timestamps, never manufacture timestamps. If video contains replays or camera changes, describe those as separate visual phases; do not assume one continuous delivery.

CRICKET PRIORITIES (in this order):
1. Batter's actual action: stance, movement, shot type (including defensive block if CLEARLY visible), approximate contact point, bat follow-through, and whether the ball appears defended, left, struck or missed. Explain the batter's likely intent separately from what is visibly proven.
2. Bowler's run-up, anatomical LEFT or RIGHT releasing arm (not image/screen left vs right!), delivery and follow-through. Give handedness ONLY when an unobstructed release establishes it; otherwise Cannot reliably determine with Low confidence.
3. Ball movement, visible fielding and resulting play. Never invent exact line, length, shot type, runs or wickets if footage does not show them.
4. Provide a coherent beginning-to-end explanation of the ENTIRE clip, in ordinary cricket language, with a useful beginner explanation and tactical interpretation grounded in the action.

NO filler about kit colors, hat, stripes, shirt, umpire clothing or background unless directly important to a cricket event. Do not replace actual action analysis with generic rules or a first-second-only object inventory. Do not include categories that cannot be observed. Evidence entries and match events must span the meaningful phases of the entire video. If a shot or release is not visible, accurately state the limitation in limitations rather than inventing the action. Timestamp seconds are floats between 0 and ${duration.toFixed(1)}. Confidence High/Medium/Low must reflect the actual visibility. Do not contradict handedness between sections.

Return JSON ONLY with precisely these keys:
videoSummary:string (connected 3-6 sentence narrative of beginning, actual delivery and outcome);
events:array of {timestamp:number,type:string,title:string,description:string,evidence:string,interpretation:string,confidence:"High"|"Medium"|"Low"};
batting:{observations:string[],evidence:string[]};
bowling:{observations:string[],evidence:string[]};
fielding:{observations:string[],evidence:string[]};
scoringGaps:string[];
tactics:{strategies:string[],effectiveness:string[],alternatives:string[]};
keyMoments:array of events, centered on run-up/release, batter movement/shot and outcome when visible;
beginnerExplanation:string;
recommendations:{batting:string[],bowling:string[],fielding:string[]};
limitations:string[];
verification:{
 bowlingHandedness:{value:"Left-arm"|"Right-arm"|"Cannot reliably determine",observation:string,evidence:string,timestamp:number|null,confidence:"High"|"Medium"|"Low"},
 battingHandedness:{value:"Left-handed"|"Right-handed"|"Unknown",observation:string,evidence:string,timestamp:number|null,confidence:"High"|"Medium"|"Low"},
 observations:array of {category:string,observation:string,evidence:string,timestamp:number|null,confidence:"High"|"Medium"|"Low"},
 conflicts:string[]
}.
Return specific, cricket-relevant observations at actual early, middle and late timestamps whenever footage permits. Never fabricate visual evidence to satisfy the format.`;
}

function makeParts(prompt:string,mimeType:GeminiMime,model:string,inlineData?:string,fileUri?:string){
 const videoPart=inlineData?{inlineData:{mimeType,data:inlineData}}:{fileData:{mimeType,fileUri}};
 // The standard full-video request avoids the much slower agentic/high-resolution pass.
 // Gemini still inspects the full file; this is not a still-frame shortcut.
 const videoInput={...videoPart,videoMetadata:{fps:4}};
 return [videoInput,{text:prompt}];
}

function mapOutput(payload:unknown):string{
 const data=payload as {candidates?:{content?:{parts?:{text?:string;thought?:boolean}[]}}[]};
 return data.candidates?.[0]?.content?.parts?.filter(part=>!part.thought).map(part=>part.text||'').join('')||'';
}

export async function POST(req:Request){
 const key=process.env.GEMINI_API_KEY?.trim();
 if(!key)return Response.json({error:'Configure GEMINI_API_KEY in .env.local'},{status:503});
 let video:{file:File;mimeType:GeminiMime;duration:number;storedPath?:string};
 try{video=await validateVideoRequest(req);}
 catch(error){const failure=error as Error&{status?:number};const message=failure.message||'Invalid video upload.';return Response.json({error:/network error/i.test(message)?'Video could not be retrieved from Supabase Storage. Check the storage service status and retry.':message},{status:failure.status||400});}
 const storedPath=video.storedPath;
 const primary=(process.env.GEMINI_MODEL||'gemini-2.5-flash').replace(/^models\//,'').trim();
 let models:string[];
 try{models=await discoverCompatibleModels(key,primary);}
 catch(error){
  const failure=error as ProviderFailure;
  // Model listing is an optimization, not a prerequisite for generateContent.
  // Preserve credential/quota failures; on a transient listing outage try
  // known candidate names directly and let generateContent report errors.
  if([400,401,403,429].includes(failure.status)){
   if(storedPath)await deleteStoredVideo(storedPath);
   return Response.json({error:errorMessage(failure.status,failure.message||'Model listing was rejected.',primary)},{status:failure.status});
  }
  console.warn('[video-analysis] Gemini model discovery unavailable; using direct candidates',failure.message||'Temporary network failure');
  models=[primary,...FALLBACK_MODELS].filter((model,index,list)=>list.indexOf(model)===index);
 }
 if(!models.length){if(storedPath)await deleteStoredVideo(storedPath);return Response.json({error:'No configured Gemini model is currently available with generateContent support.'},{status:503});}

 const encoder=new TextEncoder();
 const stream=new ReadableStream<Uint8Array>({start(controller){
  const emit=(event:AnalysisEvent)=>controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
  void (async()=>{
   let temporaryFile:UploadedGeminiFile|undefined;
   const analysisStartedAt=Date.now();
   try{
    const useFilesApi=video.file.size>INLINE_VIDEO_BYTES||video.duration>INLINE_DURATION_SECONDS;
    let inlineData:string|undefined;
    if(useFilesApi){
     emit({type:'stage',message:'Uploading complete video to Gemini Files…'});
   temporaryFile=await uploadToGemini(video.file,video.mimeType,key,req.signal,file=>{temporaryFile=file;});
     emit({type:'stage',message:'Video is ready. Analyzing its full timeline…'});
    }else{
     emit({type:'stage',message:'Preparing complete video for inline analysis…'});
     inlineData=Buffer.from(await video.file.arrayBuffer()).toString('base64');
    }
    let lastFailure:ProviderFailure|undefined;
    for(const model of models){
     if(Date.now()-analysisStartedAt>ANALYSIS_DEADLINE)break;
     emit({type:'model',model});
        const parts=makeParts(promptFor(video.duration),video.mimeType,model,inlineData,temporaryFile?.uri);
        const body=JSON.stringify({contents:[{parts}],generationConfig:{responseMimeType:'application/json',temperature:0.1,maxOutputTokens:6000,...(model.startsWith('gemini-2.5-')?{thinkingConfig:{thinkingBudget:256}}:{})}});
     for(let retry=0;retry<=TRANSIENT_RETRIES;retry++){
         if(req.signal.aborted)return;
         const remaining=ANALYSIS_DEADLINE-(Date.now()-analysisStartedAt);
         if(remaining<5000)break;
      let response:Response;
      try{
       response=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key},body,signal:AbortSignal.any([req.signal,AbortSignal.timeout(Math.min(GENERATE_TIMEOUT,remaining))])});
      }catch(error){
          if(req.signal.aborted)return;
       lastFailure={status:503,message:error instanceof Error?error.message:'Network error',body:'',retryAfter:null};
       if(retry<TRANSIENT_RETRIES){await new Promise(resolve=>setTimeout(resolve,retryDelay(null,retry)));continue;}
       break;
      }
      if(response.ok){
       try{
        const output=mapOutput(await response.json());
        const analysis=normalize(JSON.parse(output),video.duration);
        if(!hasUsefulVideoEvidence(analysis,video.duration)){
         console.warn('[video-analysis] Model produced insufficient video evidence',model);
         lastFailure={status:422,message:'Gemini returned an incomplete cricket analysis without batting, bowling, and full-timeline evidence.',body:'',retryAfter:null};
         break; // Try next compatible model if there is time left.
        }
        emit({type:'result',model,analysis});
        controller.close();
        return;
       }catch(error){
        console.error('[video-analysis] Gemini returned invalid analysis',JSON.stringify({model,error:error instanceof Error?error.message:'Invalid response'}));
        emit({type:'error',status:502,error:'Gemini returned an unreadable analysis. No analysis was generated; try again.'});
        controller.close();
        return;
       }
      }
      const detail=await responseBody(response,key);
      lastFailure=providerFailure(response,detail);
      logProviderFailure('Gemini generateContent failed',model,lastFailure);
      if([400,401,403,429].includes(response.status)){
       emit({type:'error',status:response.status,error:errorMessage(response.status,detail.message,model)});
       controller.close();
       return;
      }
      const transient=[408,500,502,503,504].includes(response.status);
      if(transient&&retry<TRANSIENT_RETRIES){
       const delay=retryDelay(lastFailure.retryAfter,retry);
       if(delay>=0){await new Promise(resolve=>setTimeout(resolve,delay));continue;}
      }
      break;
     }
    }
    const last=lastFailure;
    const detail=last?.message||'All discovered compatible models failed.';
    const message=last?.status===422?'Gemini did not analyze the full cricket sequence with sufficient batting and bowling evidence. A partial first-second report was rejected. Try a clearer clip or re-upload to retry.':last&&[401,403,429].includes(last.status)?errorMessage(last.status,detail,models.at(-1)||primary):`Gemini did not complete the video analysis within the fast processing window. Try a shorter or compressed video, or retry when Gemini is less busy. ${last?`Last provider response: HTTP ${last.status}. ${detail}`:''}`;
    emit({type:'error',status:last&&[400,401,403,422,429].includes(last.status)?last.status:503,error:message});
    controller.close();
   }catch(error){
      if(req.signal.aborted)return;
    const failure=error as Error&{status?:number;message:string};
    const status=failure.status||503;
    const cleaned=sanitizeProviderText(failure.message||'Unknown error',key);
    const message=/network error/i.test(cleaned)?'A video processing network request failed between Vercel, Supabase Storage or Gemini. Please retry. Check Vercel function logs for the failing stage.':failure.status&&status!==503?errorMessage(status,cleaned):`Video analysis failed: ${cleaned}`;
    console.error('[video-analysis] Native video processing failed',sanitizeProviderText(failure.message,key));
    emit({type:'error',status,error:message});
    controller.close();
   }finally{
    if(temporaryFile)await deleteGeminiFile(temporaryFile,key);
    if(storedPath)await deleteStoredVideo(storedPath);
   }
  })();
 }});
 return new Response(stream,{headers:{'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store, no-transform','X-Content-Type-Options':'nosniff'}});
}