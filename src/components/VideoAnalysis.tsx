'use client';

import {useEffect,useRef,useState} from 'react';
import type {MatchEvent,VerifiedObservation,VideoAnalysisResult} from '../lib/video-analysis';
import {optimizeCricketVideo} from '../lib/client-video-optimize';

type AnalysisEvent={type:'stage';message:string}|{type:'model';model:string}|{type:'result';model:string;analysis:VideoAnalysisResult}|{type:'error';status:number;error:string};
const MAX_VIDEO_BYTES=50*1024*1024;
const MAX_DURATION_SECONDS=60*60;
const ACCEPTED_TYPES=['video/mp4','video/webm','video/quicktime'];

function formatTime(seconds:number){
 const minutes=Math.floor(seconds/60);
 const remaining=Math.floor(seconds%60);
 return `${String(minutes).padStart(2,'0')}:${String(remaining).padStart(2,'0')}`;
}

function formatBytes(bytes:number){
 return `${(bytes/(1024*1024)).toFixed(1)} MB`;
}

function fileMimeType(file:File){
 if(ACCEPTED_TYPES.includes(file.type))return file.type;
 const extension=file.name.toLowerCase().split('.').pop();
 if(extension==='mp4')return 'video/mp4';
 if(extension==='webm')return 'video/webm';
 if(extension==='mov')return 'video/quicktime';
 return '';
}

async function parseApiError(response:Response){
 const text=await response.text();
 try{const payload=JSON.parse(text) as {error?:string};if(payload.error)return payload.error;}catch{}
 if(response.status===413)return 'Video upload is too large for this service. Please choose a smaller file.';
 if(response.status===429)return 'Upload or AI quota is exhausted. Please try again later.';
 if(response.status===503)return 'Video analysis is temporarily unavailable. Please retry later.';
 return `Request failed (HTTP ${response.status}). ${text.slice(0,150)}`;
}

function sendDirectUpload(url:string,file:File,signal:AbortSignal,onProgress:(percent:number)=>void):Promise<void>{
 return new Promise((resolve,reject)=>{
  const xhr=new XMLHttpRequest();
  xhr.open('PUT',url,true);
  xhr.setRequestHeader('Content-Type',file.type||'application/octet-stream');
  xhr.upload.onprogress=event=>{if(event.lengthComputable)onProgress(Math.floor(event.loaded/event.total*100));};
  xhr.onload=()=>{
   if(xhr.status>=200&&xhr.status<300){onProgress(100);resolve();}
   else reject(new Error(xhr.status===413?'Storage rejected this video because it exceeds the storage limit.':`Direct video upload failed (HTTP ${xhr.status}). Check storage quota and permissions.`));
  };
  xhr.onerror=()=>reject(new Error('Unable to upload the video. Check your connection and retry.'));
  xhr.onabort=()=>reject(new DOMException('Upload cancelled.','AbortError'));
  const abort=()=>xhr.abort();
  signal.addEventListener('abort',abort,{once:true});
  xhr.onloadend=()=>signal.removeEventListener('abort',abort);
  xhr.send(file);
 });
}

function EventTimeline({events,seek}:{events:MatchEvent[];seek:(timestamp:number)=>void}){
 if(!events.length)return <p>No key cricket moments were established clearly enough to report.</p>;
 return <ol style={{paddingLeft:20}}>{events.map((event,index)=><li key={`${event.timestamp}-${event.title}-${index}`} style={{marginBottom:10}}>
  <button type="button" onClick={()=>seek(event.timestamp)} title={`Seek to ${formatTime(event.timestamp)}`} style={{marginRight:8}}>{formatTime(event.timestamp)}</button>
    <strong>{event.title}</strong> <span>({event.type} · {event.confidence})</span>
  <p>{event.description}</p>
    <small>Evidence: {event.evidence}</small>
    <p><small>Interpretation: {event.interpretation}</small></p>
 </li>)}</ol>;
}

function IntelligenceSection({title,observations,evidence}:{title:string;observations:string[];evidence:string[]}){
 return <div className="panel">
  <h3>{title}</h3>
  <ul>{(observations.length?observations:['Not established from the uploaded video.']).map((item,index)=><li key={`${item}-${index}`}>{item}</li>)}</ul>
  {evidence.length>0&&<><h4>Visible evidence</h4><ul>{evidence.map((item,index)=><li key={`${item}-${index}`}>{item}</li>)}</ul></>}
 </div>;
}

function VerificationRow({label,value,item,seek}:{label:string;value:string;item:VerifiedObservation;seek:(timestamp:number)=>void}){
 return <div style={{padding:'8px 0',borderBottom:'1px solid #ffffff18'}}>
  <strong>{label}: {value}</strong> · {item.confidence}
  <p>{item.evidence}</p>
  {item.timestamp!==null&&<button type="button" onClick={()=>seek(item.timestamp!)} title={`Seek to ${formatTime(item.timestamp)}`}>{formatTime(item.timestamp)}</button>}
  {item.timestamp===null&&<small>Timestamp unavailable</small>}
  {item.observation!==value&&<p>{item.observation}</p>}
 </div>;
}

export default function VideoAnalysis(){
 const player=useRef<HTMLVideoElement>(null);
 const requestInFlight=useRef(false);
 const requestController=useRef<AbortController|null>(null);
 const startedAt=useRef(0);
 const [file,setFile]=useState<File|null>(null);
 const [mimeType,setMimeType]=useState('');
 const [url,setUrl]=useState('');
 const [duration,setDuration]=useState<number|null>(null);
 const [analysis,setAnalysis]=useState<VideoAnalysisResult|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [progress,setProgress]=useState('');
 const [model,setModel]=useState('');
 const [elapsed,setElapsed]=useState(0);
 const [dragging,setDragging]=useState(false);
 const [uploadPercent,setUploadPercent]=useState(0);
 const [processingInfo,setProcessingInfo]=useState('');

 useEffect(()=>()=>{if(url)URL.revokeObjectURL(url)},[url]);
 useEffect(()=>()=>requestController.current?.abort(),[]);
 useEffect(()=>{
  if(!busy)return;
  const timer=setInterval(()=>setElapsed(Math.floor((Date.now()-startedAt.current)/1000)),1000);
  return()=>clearInterval(timer);
 },[busy]);

 function chooseVideo(selected:File|undefined){
  if(!selected)return;
  setError('');
  setAnalysis(null);
  setDuration(null);
  setModel('');
  setProgress('');
  setUploadPercent(0);
  setProcessingInfo('');
  const selectedMimeType=fileMimeType(selected);
  if(!selectedMimeType){setFile(null);setUrl('');setError('Choose an MP4, WebM, or QuickTime video.');return;}
  if(selected.size===0){setFile(null);setUrl('');setError('The selected video is empty.');return;}
  if(selected.size>MAX_VIDEO_BYTES){setFile(null);setUrl('');setError('Choose a video no larger than 50 MB.');return;}
  setFile(selected);
  setMimeType(selectedMimeType);
  setUrl(URL.createObjectURL(selected));
 }

 async function analyze(){
  if(requestInFlight.current)return;
  if(!file||!duration||duration<=0){setError('Wait for the video preview to load before analyzing.');return;}
  if(duration>MAX_DURATION_SECONDS){setError('Videos must be 60 minutes or shorter.');return;}
  requestInFlight.current=true;
  const controller=new AbortController();
  requestController.current=controller;
  startedAt.current=Date.now();
  setElapsed(0);
  setBusy(true);
  setError('');
  setAnalysis(null);
  setProgress('Preparing complete video…');
  setModel('');
  let currentStage='upload authorization';
  try{
   setUploadPercent(0);
   currentStage='local video optimization';
   setProgress('Preparing faster full-video analysis…');
   const inputFile=await optimizeCricketVideo(file,duration,controller.signal,setProgress);
   const optimized=inputFile!==file;
   setProcessingInfo(optimized?`Full clip preserved · optimized ${formatBytes(file.size)} → ${formatBytes(inputFile.size)}`:`Using original ${formatBytes(file.size)} video (browser optimization was unavailable or incomplete)`);
   const inputMime=fileMimeType(inputFile);
   if(!inputMime)throw Error('Optimized video format is unsupported.');
   let response:Response;
   if(inputFile.size<=3*1024*1024){
    // Small videos bypass Supabase Storage and Gemini Files API,
    // avoiding two unnecessary full-file transfers.
    currentStage='direct complete-video analysis';
    setProgress('Analyzing optimized complete video…');
    const form=new FormData();
    form.append('video',inputFile,inputFile.name);
    form.append('mimeType',inputMime);
    form.append('duration',String(duration));
    response=await fetch('/api/video-analysis',{method:'POST',body:form,signal:controller.signal});
   }else{
    currentStage='upload authorization';
    setProgress('Authorizing secure video upload…');
    const authorized=await fetch('/api/video-upload',{
     method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({size:inputFile.size,duration,mimeType:inputMime}),signal:controller.signal
    });
    if(!authorized.ok)throw Error(await parseApiError(authorized));
    const {signedUrl,path,ticket}=await authorized.json() as {signedUrl:string;path:string;ticket:string};
    currentStage='browser-to-storage transfer';
    setProgress('Uploading video directly to private storage…');
    await sendDirectUpload(signedUrl,inputFile,controller.signal,setUploadPercent);
    currentStage='server-side video retrieval and Gemini analysis';
    setProgress('Preparing complete Gemini video analysis…');
    response=await fetch('/api/video-analysis',{
     method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({path,ticket,size:inputFile.size,duration,mimeType:inputMime}),signal:controller.signal
    });
   }
   if(!response.ok)throw Error(await parseApiError(response));
   if(!response.body)throw Error('Gemini returned an empty response.');
   const reader=response.body.getReader();
   const decoder=new TextDecoder();
   let pending='';
   let completed=false;
   while(true){
    const {value,done}=await reader.read();
    pending+=decoder.decode(value,{stream:!done});
    const lines=pending.split('\n');
    pending=lines.pop()||'';
    for(const line of lines){
     if(!line.trim())continue;
     let event:AnalysisEvent;try{event=JSON.parse(line) as AnalysisEvent;}catch{throw Error('The analysis service returned an unreadable response. Please retry.');}
     if(event.type==='stage')setProgress(event.message);
     if(event.type==='model'){setModel(event.model);setProgress('Analyzing the complete video…');}
     if(event.type==='result'){setAnalysis(event.analysis);setModel(event.model);completed=true;}
     if(event.type==='error')throw Error(event.error||`Video analysis failed (HTTP ${event.status}).`);
    }
    if(done)break;
   }
   if(pending.trim()){
    let event:AnalysisEvent;try{event=JSON.parse(pending) as AnalysisEvent;}catch{throw Error('The analysis service returned an incomplete response. Please retry.');}
    if(event.type==='error')throw Error(event.error||`Video analysis failed (HTTP ${event.status}).`);
    if(event.type==='result'){setAnalysis(event.analysis);setModel(event.model);completed=true;}
   }
   if(!completed)throw Error('Gemini ended the request without returning an analysis.');
   setProgress('Complete video analysis finished.');
  }catch(cause){
    const raw=cause instanceof Error?cause.message:'Video analysis failed.';
    const stageMessage=currentStage;
    setError(controller.signal.aborted?'Analysis cancelled.':`Failed during ${stageMessage}: ${raw}${/network error|failed to fetch|load failed|networkerror/i.test(raw)?' Check whether Supabase Storage or Gemini is reachable.':''}`);
    console.error('[video-analysis] Failure',stageMessage,raw);
    setProgress('');
   }
  finally{requestController.current=null;requestInFlight.current=false;setBusy(false);}
 }

 function cancelAnalysis(){requestController.current?.abort();}

 function seekTo(timestamp:number){
  const element=player.current;
  if(!element)return;
  element.currentTime=Math.max(0,Math.min(timestamp,element.duration||timestamp));
  void element.play().catch(()=>{});
 }

 const timeline=analysis?(analysis.keyMoments.length?analysis.keyMoments:analysis.events):[];

 return <section className="panel" style={{marginTop:16}}>
  <div className="paneltop">VIDEO INTELLIGENCE <small>Full-clip cricket analysis</small></div>
  <h2>Analyze a cricket video</h2>
  <p>Upload a cricket clip to analyze the full video timeline. The video is sent to Gemini only when you request analysis.</p>
  <div className={`video-drop ${dragging?'dragging':''}`} onDragEnter={event=>{event.preventDefault();if(!busy)setDragging(true);}} onDragOver={event=>event.preventDefault()} onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setDragging(false);}} onDrop={event=>{event.preventDefault();setDragging(false);if(!busy)chooseVideo(event.dataTransfer.files[0]);}}>
   <label htmlFor="cricket-video-upload">Drop a video here or choose a file</label>
   <input id="cricket-video-upload" type="file" accept="video/mp4,video/webm,video/quicktime" disabled={busy} onChange={event=>chooseVideo(event.target.files?.[0])} style={{margin:'8px 0 0',maxWidth:'100%'}}/>
   <small>MP4, WebM, or QuickTime · up to 50 MB · maximum 60 minutes</small>
  </div>
  {url&&<>
   <video ref={player} src={url} controls playsInline preload="metadata" onLoadedMetadata={event=>{
    const loadedDuration=event.currentTarget.duration;
    if(!Number.isFinite(loadedDuration)||loadedDuration<=0){setDuration(null);setError('The video duration could not be read.');return;}
    if(loadedDuration>MAX_DURATION_SECONDS){setDuration(null);setError('Videos must be 60 minutes or shorter.');return;}
    setDuration(loadedDuration);
    setError('');
   }} style={{width:'100%',maxHeight:380,background:'#000'}}/>
   {file&&duration!==null&&<p>{file.name} · {formatTime(duration)} · {formatBytes(file.size)}</p>}
  </>}
  <div className="simulation-controls">
   <button type="button" disabled={!file||duration===null||busy} onClick={analyze}>{busy?'Analyzing complete video…':'Analyze Complete Video'}</button>
    {busy&&<button type="button" onClick={cancelAnalysis}>Cancel analysis</button>}
  </div>
    {processingInfo&&<p role="status" style={{color:'#8beac0'}}>{processingInfo}</p>}
  {busy&&<p role="status" aria-live="polite">{progress||'Preparing full-video analysis…'}{model?` · Model: ${model}`:''} · Elapsed {formatTime(elapsed)}</p>}
  {busy&&progress.startsWith('Uploading video directly')&&<progress aria-label="Video upload progress" max={100} value={uploadPercent} style={{width:'100%'}}/>}
  {error&&<p role="alert" style={{color:'#fca5a5'}}>{error}</p>}
  {analysis&&<>
   <p>Model: {model} · Complete-video report</p>
   <div className="panel">
    <h3>What happened in the full video?</h3>
    <p>{analysis.videoSummary}</p>
   </div>
   <div className="panel">
    <h3>Delivery timeline — watch the full play</h3>
    <EventTimeline events={timeline} seek={seekTo}/>
   </div>
   <div className="live-grid">
    <IntelligenceSection title="Batter's Footwork & Shot" observations={analysis.batting.observations} evidence={analysis.batting.evidence}/>
    <IntelligenceSection title="Bowler's Action & Delivery" observations={analysis.bowling.observations} evidence={analysis.bowling.evidence}/>
   </div>
   <div className="panel">
    <h3>Beginner-Friendly Explanation</h3><p>{analysis.beginnerExplanation}</p>
   </div>
   <div className="panel">
    <h3>Supporting Video Evidence</h3>
    <p>Visible cricket actions with timestamps and confidence; unclear details remain unverified.</p>
    <VerificationRow label="Bowling arm" value={analysis.verification.bowlingHandedness.value} item={analysis.verification.bowlingHandedness} seek={seekTo}/>
    <VerificationRow label="Batting stance" value={analysis.verification.battingHandedness.value} item={analysis.verification.battingHandedness} seek={seekTo}/>
    {analysis.verification.observations.map((item,index)=><VerificationRow key={`${item.category}-${index}`} label={item.category} value={item.observation} item={item} seek={seekTo}/>)}
    {analysis.verification.conflicts.length>0&&<div role="status"><h4>Unresolved contradictions</h4><ul>{analysis.verification.conflicts.map((conflict,index)=><li key={`conflict-${index}`}>{conflict}</li>)}</ul></div>}
   </div>
   <IntelligenceSection title="Fielding Intelligence" observations={analysis.fielding.observations} evidence={analysis.fielding.evidence}/>
   <div className="live-grid">
    <div className="panel"><h3>Tactical Intelligence</h3><h4>Observed strategies</h4><ul>{(analysis.tactics.strategies.length?analysis.tactics.strategies:['No strategy can be established from the visible evidence.']).map((item,index)=><li key={`strategy-${index}`}>{item}</li>)}</ul><h4>Effectiveness</h4><ul>{(analysis.tactics.effectiveness.length?analysis.tactics.effectiveness:['Effectiveness is not established by the available video.']).map((item,index)=><li key={`effectiveness-${index}`}>{item}</li>)}</ul><h4>Possible alternatives</h4><ul>{(analysis.tactics.alternatives.length?analysis.tactics.alternatives:['No evidence-based alternative can be established.']).map((item,index)=><li key={`alternative-${index}`}>{item}</li>)}</ul></div>
    <div className="panel"><h3>Potential Scoring Gaps</h3><ul>{(analysis.scoringGaps.length?analysis.scoringGaps:['No scoring gap can be established from visible field positions.']).map((item,index)=><li key={`gap-${index}`}>{item}</li>)}</ul></div>
   </div>
   <div className="live-grid">
    <div className="panel"><h3>Strategic Recommendations</h3>{(['batting','bowling','fielding'] as const).map(area=><div key={area}><h4>{area[0].toUpperCase()+area.slice(1)}</h4><ul>{(analysis.recommendations[area].length?analysis.recommendations[area]:['No specific recommendation is supported by this video.']).map((item,index)=><li key={`${area}-${index}`}>{item}</li>)}</ul></div>)}</div>
    <div className="panel"><h3>Analysis Limitations</h3><ul>{(analysis.limitations.length?analysis.limitations:['Only events established by the uploaded video are reported.']).map((item,index)=><li key={`limitation-${index}`}>{item}</li>)}</ul></div>
   </div>
  </>}
 </section>;
}