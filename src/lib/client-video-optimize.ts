/**
 * Re-encode a complete short cricket clip in the browser, preserving its
 * chronological action while reducing huge phone/camera bitrates. Optional:
 * browsers without canvas recording fall back to the original video.
 */
/** Check playable duration before handing a re-encoded clip to the AI. */
async function readEncodedDuration(blob:Blob,signal:AbortSignal):Promise<number|null>{
 const probe=document.createElement('video');
 const url=URL.createObjectURL(blob);
 try{
  probe.preload='metadata';
  probe.muted=true;
  probe.src=url;
  return await new Promise<number|null>(resolve=>{
   const finish=(result:number|null)=>{clearTimeout(timer);probe.onloadedmetadata=null;probe.onerror=null;resolve(result);};
   const timer=setTimeout(()=>finish(null),7000);
   probe.onloadedmetadata=()=>finish(Number.isFinite(probe.duration)&&probe.duration>0?probe.duration:null);
   probe.onerror=()=>finish(null);
   if(signal.aborted)finish(null);
  });
 }finally{
  probe.removeAttribute('src');probe.load();URL.revokeObjectURL(url);
 }
}

export async function optimizeCricketVideo(
 original:File,
 duration:number,
 signal:AbortSignal,
 onProgress:(message:string)=>void,
):Promise<File>{
 if(original.size<=3*1024*1024||duration>45||duration<=0||
    typeof document==='undefined'||typeof MediaRecorder==='undefined')return original;
 const mime=['video/webm;codecs=vp8','video/webm','video/mp4'].find(m=>MediaRecorder.isTypeSupported(m));
 if(!mime)return original;
 const src=URL.createObjectURL(original);
 const video=document.createElement('video');
 const canvas=document.createElement('canvas');
 const ctx=canvas.getContext('2d',{alpha:false});
 if(!ctx){URL.revokeObjectURL(src);return original;}
 let stream:MediaStream|undefined;
 let recorder:MediaRecorder|undefined;
 let drawId=0;
 let watchdog:ReturnType<typeof setTimeout>|undefined;
 const failFast=()=>{try{video.pause();}catch{};try{recorder?.stop();}catch{}};
 try{
  video.muted=true;
  video.playsInline=true;
  video.preload='auto';
  video.src=src;
  // Keep the source actively rendered: some browsers throttle a fully hidden video.
  video.style.cssText='position:fixed;width:2px;height:2px;opacity:0.01;pointer-events:none;top:0;left:0;z-index:-1';
  document.body.appendChild(video);
  await new Promise<void>((resolve,reject)=>{
   if(signal.aborted){reject(new DOMException('Cancelled','AbortError'));return;}
   const timeout=setTimeout(()=>reject(new Error('Video metadata timed out')),12000);
   video.onloadedmetadata=()=>{clearTimeout(timeout);resolve();};
   video.onerror=()=>{clearTimeout(timeout);reject(new Error('Video decoder unavailable'));};
  });
  const width=video.videoWidth, height=video.videoHeight;
  if(!width||!height)throw Error('Cannot decode video');
  const scale=Math.min(1,640/Math.max(width,height));
  canvas.width=Math.max(2,Math.round(width*scale/2)*2);
  canvas.height=Math.max(2,Math.round(height*scale/2)*2);
  if(typeof canvas.captureStream!=='function')return original;
  stream=canvas.captureStream(24);
  recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:1050000});
  const parts:Blob[]=[];
  const finished=new Promise<Blob>((resolve,reject)=>{
   recorder!.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
   recorder!.onerror=()=>reject(new Error('Video encoder unavailable'));
   recorder!.onstop=()=>resolve(new Blob(parts,{type:mime.split(';')[0]}));
  });
  let firstFrameTime=Number.POSITIVE_INFINITY;
  let finalFrameTime=0;
  let uniqueFrames=0;
  let lastObservedTime=-1;
  let largestGap=0;
  // requestAnimationFrame can draw duplicates; count unique video times to
  // verify the actual beginning-to-end visual sequence was captured.
  const render=()=>{
   if(video.readyState>=2){
    const t=video.currentTime;
    ctx.drawImage(video,0,0,canvas.width,canvas.height);
    if(t>lastObservedTime+0.025){
     if(lastObservedTime>=0)largestGap=Math.max(largestGap,t-lastObservedTime);
     firstFrameTime=Math.min(firstFrameTime,t);
     lastObservedTime=t;
     finalFrameTime=Math.max(finalFrameTime,t);
     uniqueFrames++;
    }
   }
   if(!video.paused&&!video.ended)drawId=requestAnimationFrame(render);
  };
  const stop=()=>{cancelAnimationFrame(drawId);if(recorder?.state==='recording')recorder.stop();};
  video.onended=stop;
  signal.addEventListener('abort',failFast,{once:true});
  recorder.start(500);
  onProgress('Optimizing full video locally for faster analysis…');
  await video.play();
  render();
  watchdog=setTimeout(stop,Math.min(65000,(duration+8)*1000));
  const blob=await finished;
  if(signal.aborted)throw new DOMException('Cancelled','AbortError');
  const extension=mime.startsWith('video/mp4')?'mp4':'webm';
  // Never submit an incomplete accelerated recording as a complete-video analysis.
  // Verify both source playback coverage and the encoded file's timeline.
  if(firstFrameTime>0.8||finalFrameTime<duration-0.45||
    uniqueFrames<Math.max(14,Math.floor(duration*6))||
    largestGap>1.5||blob.size<2048||blob.size>=original.size){
   onProgress('Full video compression was incomplete; using the original clip…');
   return original;
  }
  const verifiedDuration=await readEncodedDuration(blob,signal);
  // Chrome MediaRecorder WebM commonly has duration=Infinity / missing duration
  // despite containing the complete playable recording. In that case verify
  // coverage via the original decoded frame timeline instead of discarding it.
  const unknownWebmDuration=(verifiedDuration===null&&mime.startsWith('video/webm'));
  if(!unknownWebmDuration&&(!verifiedDuration||verifiedDuration<duration-0.65||verifiedDuration>duration+3)){
   onProgress('Compressed clip did not preserve the complete timeline; using original video…');
   return original;
  }
  onProgress('Video optimized · sending complete clip to AI…');
  return new File([blob],`matchmind-optimized.${extension}`,{type:blob.type});
 }catch(error){
  if(signal.aborted)throw error;
  onProgress('Optimization unsupported on this device; using original video…');
  return original;
 }finally{
  if(watchdog)clearTimeout(watchdog);
  cancelAnimationFrame(drawId);
  failFast();
  stream?.getTracks().forEach(track=>track.stop());
  video.removeAttribute('src');video.load();video.remove();
  URL.revokeObjectURL(src);
 }
}
