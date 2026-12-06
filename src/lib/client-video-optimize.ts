/**
 * Re-encode a complete short cricket clip in the browser, preserving its
 * chronological action while reducing huge phone/camera bitrates. Optional:
 * browsers without canvas recording fall back to the original video.
 */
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
  video.style.cssText='position:fixed;width:1px;height:1px;opacity:0.01;pointer-events:none;top:0;left:0;z-index:-1';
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
  stream=canvas.captureStream(12);
  recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:650000});
  const parts:Blob[]=[];
  const finished=new Promise<Blob>((resolve,reject)=>{
   recorder!.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
   recorder!.onerror=()=>reject(new Error('Video encoder unavailable'));
   recorder!.onstop=()=>resolve(new Blob(parts,{type:mime.split(';')[0]}));
  });
  const render=()=>{
   if(video.readyState>=2)ctx.drawImage(video,0,0,canvas.width,canvas.height);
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
  if(blob.size<2048||blob.size>=original.size)return original;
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
