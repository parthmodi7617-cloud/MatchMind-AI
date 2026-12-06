import {createHmac,randomUUID,timingSafeEqual} from 'node:crypto';

// Temporary private staging for whole-clip Gemini analysis. Upload bytes never pass
// through a Vercel Function request. Free Supabase projects cap files at 50 MB.
export const VIDEO_BUCKET='matchmind-temp-videos';
export const MAX_STORED_VIDEO_BYTES=50*1024*1024;
const TICKET_LIFETIME_MS=20*60*1000;
export type StoredMime='video/mp4'|'video/webm'|'video/quicktime';

export function permittedMime(value:unknown):StoredMime|null{
 return value==='video/mp4'||value==='video/webm'||value==='video/quicktime'?value:null;
}
function configuration(){
 const raw=process.env.SUPABASE_URL?.trim();
 const key=process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
 if(!raw||!key)throw Object.assign(new Error('Video uploads need SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY on the server.'),{status:503});
 let url:URL;
 try{url=new URL(raw);}catch{throw Object.assign(new Error('SUPABASE_URL is invalid.'),{status:503});}
 if(url.protocol!=='https:'||url.username||url.password)throw Object.assign(new Error('SUPABASE_URL must be an HTTPS project URL.'),{status:503});
 return {base:url.origin,key,headers:{Authorization:`Bearer ${key}`,apikey:key}};
}
function assertPath(path:string){
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mp4|webm|mov)$/.test(path))throw Object.assign(new Error('Invalid temporary video reference.'),{status:400});
}
function filePath(mime:StoredMime){
 return `${randomUUID()}.${mime==='video/mp4'?'mp4':mime==='video/webm'?'webm':'mov'}`;
}
function seal(path:string,mime:StoredMime,size:number,duration:number,expires:number){
 const {key}=configuration();
 return createHmac('sha256',key).update([path,mime,size,duration,expires].join('|')).digest('base64url');
}
export function makeTicket(path:string,mime:StoredMime,size:number,duration:number){
 const expires=Date.now()+TICKET_LIFETIME_MS;
 return `${expires}.${seal(path,mime,size,duration,expires)}`;
}
export function verifyTicket(path:string,mime:StoredMime,size:number,duration:number,ticket:string){
 assertPath(path);
 const [expiryText,signature,extra]=ticket.split('.');
 const expiry=Number(expiryText);
 if(extra!==undefined||!Number.isSafeInteger(expiry)||expiry<Date.now()||expiry>Date.now()+TICKET_LIFETIME_MS||!signature)return false;
 const expected=Buffer.from(seal(path,mime,size,duration,expiry));
 const actual=Buffer.from(signature);
 return expected.length===actual.length&&timingSafeEqual(expected,actual);
}
function authHeaders(extra:Record<string,string>={}){
 return {...configuration().headers,...extra};
}
// Supabase storage can intermittently reset connections. Retry only short,
// transient failures and identify the stage in errors rather than returning "network error".
async function storageFetch(url:string,options:RequestInit,stage:string):Promise<Response>{
 let last:unknown;
 const requestTimeout=stage==='downloading the video for Gemini'?90000:25000;
 for(let attempt=0;attempt<3;attempt++){
  try{
   const response=await fetch(url,{...options,signal:options.signal?AbortSignal.any([options.signal,AbortSignal.timeout(requestTimeout)]):AbortSignal.timeout(25000)});
   if(![408,429,500,502,503,504].includes(response.status)||attempt===2)return response;
   await response.body?.cancel();
  }catch(error){
   if(options.signal?.aborted)throw error;
   last=error;
   if(attempt===2){
    console.error('[video-storage] Connection failed at',stage,error instanceof Error?error.name:'Unknown');
    throw Object.assign(new Error(`Storage network connection failed during ${stage}. Check Supabase availability and retry.`),{status:503});
   }
  }
  await new Promise(resolve=>setTimeout(resolve,400*(attempt+1)));
 }
 throw Object.assign(new Error(`Storage request failed during ${stage}: ${last instanceof Error?last.name:'Unknown'}`),{status:503});
}

async function storageError(response:Response,description:string){
 const text=(await response.text()).slice(0,500);
 // Do not return sensitive provider internals to users.
 console.error('[video-storage]',description,response.status,text);
 return Object.assign(new Error(`${description} (HTTP ${response.status}). Check Supabase Storage configuration and quota.`),{status:response.status===413?413:503});
}
export async function prepareStorageBucket(){
 const {base}=configuration();
 const lookup=await storageFetch(`${base}/storage/v1/bucket/${VIDEO_BUCKET}`,{headers:authHeaders(),cache:'no-store'},'checking the video bucket');
 if(lookup.ok){
  const data=await lookup.json() as {public?:boolean};
  if(data.public)throw Object.assign(new Error('The temporary video bucket must be private.'),{status:503});
  return;
 }
 // Supabase Storage sometimes returns HTTP 400 with an embedded 404
 // and code NoSuchBucket when a bucket has not been created yet.
 // Only create on a genuine not-found; do not hide invalid credentials.
 const lookupBody=await lookup.text();
 let missing=lookup.status===404;
 if(lookup.status===400){
  try{
   const info=JSON.parse(lookupBody) as {statusCode?:number|string;code?:string;error?:string;message?:string};
   missing=info.code==='NoSuchBucket'||(
    String(info.statusCode)==='404'&&/bucket not found/i.test([info.error,info.message].join(' '))
   );
  }catch{}
 }
 if(!missing){
  console.error('[video-storage] Bucket lookup failed',lookup.status,lookupBody.slice(0,500));
  const issue=lookup.status===400||lookup.status===401||lookup.status===403
   ?'Supabase rejected the storage bucket lookup. Verify SUPABASE_URL points to the same project as SUPABASE_SERVICE_ROLE_KEY, and that the key is the legacy service_role secret.'
   :'Unable to inspect the video storage bucket. Check Supabase Storage availability.';
  throw Object.assign(new Error(issue),{status:503});
 }
 const created=await storageFetch(`${base}/storage/v1/bucket`,{
  method:'POST',headers:authHeaders({'Content-Type':'application/json'}),
  body:JSON.stringify({id:VIDEO_BUCKET,name:VIDEO_BUCKET,public:false,file_size_limit:MAX_STORED_VIDEO_BYTES,allowed_mime_types:['video/mp4','video/webm','video/quicktime']})
 },'creating the video bucket');
 if(!created.ok&&created.status!==409)throw await storageError(created,'Unable to create private video bucket');
}
export async function createSignedVideoUpload(mime:StoredMime,size:number,duration:number){
 if(!Number.isInteger(size)||size<=0||size>MAX_STORED_VIDEO_BYTES||!Number.isFinite(duration)||duration<=0||duration>3600){
  throw Object.assign(new Error('Choose a supported video up to 50 MB and 60 minutes.'),{status:413});
 }
 await prepareStorageBucket();
 const path=filePath(mime);
 const {base}=configuration();
 const endpoint=`${base}/storage/v1/object/upload/sign/${VIDEO_BUCKET}/${path}`;
 const response=await storageFetch(endpoint,{method:'POST',headers:authHeaders({'Content-Type':'application/json'}),body:'{}'},'creating a signed upload');
 if(!response.ok)throw await storageError(response,'Unable to authorize direct video upload');
 const data=await response.json() as {url?:string};
 if(!data.url)throw Object.assign(new Error('Supabase did not issue an upload authorization.'),{status:503});
 const issuedUrl=new URL(data.url.startsWith('/storage/v1/')?data.url:`/storage/v1${data.url}`,base);
 const token=issuedUrl.searchParams.get('token');
 if(!token)throw Object.assign(new Error('Supabase returned an invalid upload authorization.'),{status:503});
 const signedUrl=new URL(`/storage/v1/object/upload/sign/${VIDEO_BUCKET}/${path}`,base);
 signedUrl.searchParams.set('token',token);
 return {path,signedUrl:signedUrl.toString(),ticket:makeTicket(path,mime,size,duration)};
}
export async function downloadStoredVideo(path:string,size:number,signal:AbortSignal){
 assertPath(path);
 const {base}=configuration();
 const response=await storageFetch(`${base}/storage/v1/object/${VIDEO_BUCKET}/${path}`,{
  headers:authHeaders(),cache:'no-store',signal
 },'downloading the video for Gemini');
 if(!response.ok)throw await storageError(response,'Unable to retrieve temporary video');
 const reported=Number(response.headers.get('content-length'));
 if(Number.isFinite(reported)&&reported>MAX_STORED_VIDEO_BYTES)throw Object.assign(new Error('Temporary video exceeded size restrictions.'),{status:413});
 const buffer=await response.arrayBuffer();
 if(buffer.byteLength!==size||buffer.byteLength>MAX_STORED_VIDEO_BYTES)throw Object.assign(new Error('Uploaded video size does not match its authorization. Please select the video again.'),{status:422});
 return buffer;
}
export async function deleteStoredVideo(path:string){
 assertPath(path);
 const {base}=configuration();
 const response=await fetch(`${base}/storage/v1/object/${VIDEO_BUCKET}`,{
  method:'DELETE',headers:authHeaders({'Content-Type':'application/json'}),
  body:JSON.stringify({prefixes:[path]})
 });
 if(!response.ok)console.error('[video-storage] Temporary video cleanup failed',response.status);
}
