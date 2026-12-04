type RoomRequest={room:string;name:string;score:number};
type LeaderboardMember={name:string;score:number};

function parseRoomRequest(value:unknown):RoomRequest|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const input=value as Record<string,unknown>;
 const room=typeof input.room==='string'?input.room.trim():'';
 const name=typeof input.name==='string'?input.name.trim():'';
 if(!/^[a-zA-Z0-9-]{3,32}$/.test(room)||!name||name.length>32)return null;
 if(typeof input.score!=='number'||!Number.isInteger(input.score)||input.score<0||input.score>100000)return null;
 return {room,name,score:input.score};
}

export async function POST(request:Request){
 let raw:string;
 try{raw=await request.text();}catch{return Response.json({error:'Invalid room request.'},{status:400});}
 if(raw.length>4000)return Response.json({error:'Room request is too large.'},{status:413});
 let input:RoomRequest|null;
 try{input=parseRoomRequest(JSON.parse(raw));}catch{return Response.json({error:'Invalid room request JSON.'},{status:400});}
 if(!input)return Response.json({error:'Invalid room code, nickname, or demo score.'},{status:400});
 const configuredUrl=process.env.SUPABASE_URL?.trim();
 const serviceKey=process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
 if(!configuredUrl||!serviceKey)return Response.json({error:'Shared rooms are not configured. Local fan features remain available.'},{status:503});
 let projectUrl:URL;
 try{projectUrl=new URL(configuredUrl);}catch{return Response.json({error:'Supabase URL configuration is invalid.'},{status:503});}
 const localDevelopment=process.env.NODE_ENV==='development'&&['localhost','127.0.0.1'].includes(projectUrl.hostname);
 if(projectUrl.protocol!=='https:'&&!localDevelopment)return Response.json({error:'Supabase must use HTTPS.'},{status:503});
 const endpoint=new URL('/rest/v1/fan_scores',projectUrl);
 const headers={apikey:serviceKey,Authorization:`Bearer ${serviceKey}`,'Content-Type':'application/json'};
 const signal=AbortSignal.timeout(10000);
 try{
  const writeUrl=new URL(endpoint);
  writeUrl.searchParams.set('on_conflict','room,name');
  const write=await fetch(writeUrl,{method:'POST',headers:{...headers,Prefer:'resolution=merge-duplicates'},body:JSON.stringify(input),signal,cache:'no-store'});
  if(!write.ok)return Response.json({error:'Could not save this demo score to the room.'},{status:502});
  const readUrl=new URL(endpoint);
  readUrl.searchParams.set('room',`eq.${input.room}`);
  readUrl.searchParams.set('select','name,score');
  readUrl.searchParams.set('order','score.desc');
  readUrl.searchParams.set('limit','50');
  const read=await fetch(readUrl,{headers,signal,cache:'no-store'});
  if(!read.ok)return Response.json({error:'Could not refresh the room leaderboard.'},{status:502});
  const members=await read.json() as LeaderboardMember[];
  return Response.json({members},{headers:{'Cache-Control':'no-store'}});
 }catch(error){
  const timedOut=error instanceof Error&&error.name==='TimeoutError';
  return Response.json({error:timedOut?'Room service timed out. Try again.':'Room service unavailable.'},{status:timedOut?504:502});
 }
}