import {createSignedVideoUpload,MAX_STORED_VIDEO_BYTES,permittedMime} from '../../../lib/video-storage';

export async function POST(request:Request){
 try{
  const length=Number(request.headers.get('content-length')||0);
  if(length>4096)return Response.json({error:'Invalid upload request.'},{status:413});
  const payload=await request.json() as {size?:number;duration?:number;mimeType?:string};
  const mime=permittedMime(payload.mimeType);
  if(!mime)return Response.json({error:'Choose an MP4, WebM or MOV video.'},{status:415});
  const size=Number(payload.size),duration=Number(payload.duration);
  if(!Number.isInteger(size)||size<=0||size>MAX_STORED_VIDEO_BYTES){
   return Response.json({error:'Choose a video no larger than 50 MB. This is the configured Supabase Free storage limit.'},{status:413});
  }
  if(!Number.isFinite(duration)||duration<=0||duration>3600)return Response.json({error:'Video must be no longer than 60 minutes.'},{status:422});
  const upload=await createSignedVideoUpload(mime,size,duration);
  return Response.json(upload,{headers:{'Cache-Control':'no-store'}});
 }catch(cause){
  const error=cause as Error & {status?:number};
  return Response.json({error:error.message||'Unable to authorize direct video upload.'},{status:error.status||503});
 }
}
