import {createMatch,nextBall} from '../../../lib/cricket-engine';
import {demos} from '../../../lib/formats';
import {createHash} from 'node:crypto';
export async function POST(req:Request){
 try{
 const {room,token,action}=await req.json();
 if(typeof room!=='string'||!/^[\w-]{3,32}$/.test(room)||typeof token!=='string'||!/^[a-f0-9-]{36}$/.test(token)||!['join','read','next','play','pause'].includes(action))return Response.json({error:'Invalid request'},{status:400});
 const key=process.env.SUPABASE_SERVICE_ROLE_KEY,base=process.env.SUPABASE_URL;
 if(!key||!base)return Response.json({error:'Supabase not configured'},{status:503});
 const url=new URL('/rest/v1/fan_playback',base); const headers={apikey:key,Authorization:`Bearer ${key}`,'Content-Type':'application/json'};
 const hash=createHash('sha256').update(token).digest('hex');
 const filter=new URL(url);filter.searchParams.set('room',`eq.${room}`);
 const read=async()=>{const r=await fetch(filter,{headers,cache:'no-store'});if(!r.ok)throw Error('Run the playback SQL migration first.');return (await r.json())[0];};
 let row=await read();
 if(!row&&action==='join'){const r=await fetch(url,{method:'POST',headers:{...headers,Prefer:'resolution=ignore-duplicates'},body:JSON.stringify({room,host_hash:hash})});if(!r.ok)throw Error('Room creation failed');row=await read();}
 if(!row)return Response.json({error:'Room not found'},{status:404});
 const host=row.host_hash===hash;
 if(['next','play','pause'].includes(action)){
 if(!host)return Response.json({error:'Only the host controls playback'},{status:403});
 const match=createMatch(demos[0]);let m=match;for(let i=0;i<row.cursor&&!m.result;i++)m=nextBall(m);
 const cursor=action==='next'&&!m.result?row.cursor+1:row.cursor;
 const patch=new URL(filter);patch.searchParams.set('revision',`eq.${row.revision}`);
 const r=await fetch(patch,{method:'PATCH',headers:{...headers,Prefer:'return=representation'},body:JSON.stringify({cursor,playing:action==='play'?true:action==='pause'?false:row.playing,revision:row.revision+1})});if(!r.ok)throw Error('Playback update failed');row=(await r.json())[0]||await read();
 }
 return Response.json({cursor:row.cursor,playing:row.playing,host,revision:row.revision},{headers:{'Cache-Control':'no-store'}});
 }catch(e){return Response.json({error:e instanceof Error?e.message:'Playback unavailable'},{status:502});}
}
