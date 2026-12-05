'use client';

import {useEffect,useRef,useState} from 'react';
import {type Match,overs} from '../lib/cricket-engine';

type Pick={id:string;end:number;start:number;r:number;w:number;runs:number;wickets:number;score?:number};
type Member={name:string;score:number};
const languages=['English','Hindi','Hinglish'];

function resolvePicks(picks:Pick[],match:Match):Pick[]{
 return picks.map(pick=>{
  if(pick.id!==match.id||pick.score!==undefined||match.balls<pick.end)return pick;
  const event=match.events.find(item=>item.balls===pick.end);
  if(!event)return pick;
  return {...pick,score:Math.max(0,5-Math.abs(event.runs-pick.r))+(event.wickets-pick.wickets===pick.w?5:0)};
 });
}

function restorePicks(value:unknown):Pick[]{
 if(!Array.isArray(value))return [];
 return value.filter((item):item is Pick=>!!item&&typeof item==='object'&&typeof item.id==='string'&&Number.isInteger(item.start)&&Number.isInteger(item.end)&&Number.isInteger(item.r)&&Number.isInteger(item.w)&&Number.isInteger(item.runs)&&Number.isInteger(item.wickets)&&(item.score===undefined||Number.isInteger(item.score)));
}

export default function FanExperience({match,mode,advance,follower=false}:{match:Match;mode:string;advance:()=>void;follower?:boolean}){
 const [language,setLanguage]=useState('English');
 const [level,setLevel]=useState('Beginner');
 const [answer,setAnswer]=useState('');
 const [busy,setBusy]=useState(false);
 const [roomBusy,setRoomBusy]=useState(false);
 const [predictedRuns,setPredictedRuns]=useState(8);
 const [predictedWickets,setPredictedWickets]=useState(0);
 const [picks,setPicks]=useState<Pick[]>([]);
 const [ready,setReady]=useState(false);
 const [room,setRoom]=useState('');
 const [name,setName]=useState('');
 const [joined,setJoined]=useState(false);
 const [members,setMembers]=useState<Member[]>([]);
 const [notice,setNotice]=useState('');
 const aiInFlight=useRef(false);
 const roomInFlight=useRef(false);
 const aiController=useRef<AbortController|null>(null);

 useEffect(()=>{
  let active=true;
  void Promise.resolve().then(()=>{
   if(!active)return;
   try{
    setPicks(restorePicks(JSON.parse(sessionStorage.getItem('mm-picks')||'[]')));
    const identity=JSON.parse(sessionStorage.getItem('mm-room-identity')||'null');
    if(identity?.room&&identity?.name){setRoom(identity.room);setName(identity.name);setJoined(true);}
    const invited=new URLSearchParams(location.search).get('room');
    if(invited&&!identity?.room)setRoom(invited);
    const storedLanguage=localStorage.getItem('mm-lang');
    if(storedLanguage&&languages.includes(storedLanguage))setLanguage(storedLanguage);
   }catch{}
   setReady(true);
  });
  return()=>{active=false;aiController.current?.abort();};
 },[]);

 const resolvedPicks=resolvePicks(picks,match);
 const matchPicks=resolvedPicks.filter(pick=>pick.id===match.id);
 const completedPicks=matchPicks.filter(pick=>pick.score!==undefined);
 const score=completedPicks.reduce((total,pick)=>total+(pick.score||0),0);
 const streak=completedPicks.slice().reverse().findIndex(pick=>pick.score!==10);
 const recent=match.events.filter(event=>event.balls>Math.max(0,match.balls-18));
 const baseline=match.events.filter(event=>event.balls<=Math.max(0,match.balls-18)).at(-1);
 const englishSummary=`${match.battingTeam} ${match.runs}/${match.wickets} (${overs(match.balls)} overs). Recent runs: ${match.runs-(baseline?.runs||0)}, wickets: ${match.wickets-(baseline?.wickets||0)}. Need ${Math.max(0,match.target-match.runs)} from ${Math.max(0,match.cap-match.balls)} balls.`;
 const need=Math.max(0,match.target-match.runs), left=Math.max(0,match.cap-match.balls);
 const summary=language==='Hindi'?`${match.battingTeam}: ${match.runs}/${match.wickets} (${overs(match.balls)} ओवर)। जीत के लिए ${left} गेंदों में ${need} रन चाहिए।`:language==='Hinglish'?`${match.battingTeam}: ${match.runs}/${match.wickets} (${overs(match.balls)} overs). Jeet ke liye ${left} balls mein ${need} runs chahiye.`:englishSummary;
 const moment=[...match.events].reverse().find(event=>event.outcome==='W'||event.outcome===6)||match.events.at(-1);

 useEffect(()=>{
  if(!ready)return;
  try{
   sessionStorage.setItem('mm-picks',JSON.stringify(resolvedPicks));
   localStorage.setItem('mm-lang',language);
  }catch{}
 },[language,match.balls,match.events,match.id,ready,resolvedPicks]);

 async function generateAi(){
  if(aiInFlight.current)return;
  aiInFlight.current=true;
  const controller=new AbortController();
  aiController.current=controller;
  setBusy(true);
  setAnswer('');
  setNotice('');
  try{
   const response=await fetch('/api/fan',{method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,body:JSON.stringify({language,level,mode,summary:englishSummary,events:recent.slice(-24).map(event=>event.text),moment:moment?.text})});
   const data=await response.json() as {answer?:string;error?:string};
   if(!response.ok)throw Error(data.error||`Fan assistant unavailable (${response.status}).`);
   setAnswer(data.answer||'No response was returned.');
  }catch(error){
   if(!controller.signal.aborted){setNotice(error instanceof Error?error.message:'Fan assistant unavailable.');setAnswer(summary);}
  }finally{
   if(aiController.current===controller)aiController.current=null;
   aiInFlight.current=false;
   setBusy(false);
  }
 }

 async function syncRoom(quiet=false){
  if(roomInFlight.current)return;
  roomInFlight.current=true;
  if(!quiet){setRoomBusy(true);setNotice('');}
  try{
   const response=await fetch('/api/fan-room',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({room,name,score})});
   const data=await response.json() as {members?:Member[];error?:string};
   if(!response.ok)throw Error(data.error||`Room service unavailable (${response.status}).`);
   setMembers(data.members||[]);
   sessionStorage.setItem('mm-room-identity',JSON.stringify({room:room.trim(),name:name.trim()}));
   setJoined(true);
   setNotice('Room synced. Scores are self-reported demo points.');
  }catch(error){setNotice(error instanceof Error?error.message:'Room service unavailable.');}
  finally{roomInFlight.current=false;setRoomBusy(false);}
 }

 useEffect(()=>{
  if(!ready||!joined||!room||!name||!['Group Watch','Predict Next Over'].includes(mode))return;
  void syncRoom(true);
  const timer=window.setInterval(()=>void syncRoom(true),4000);
  return()=>window.clearInterval(timer);
  // Sync only when room identity or calculated score changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[ready,joined,room,name,score,mode]);
 function leaveRoom(){sessionStorage.removeItem('mm-room-identity');setJoined(false);setRoom('');setName('');setMembers([]);setNotice('');}
 const leaderboard=<div style={{border:'1px solid #28554c',borderRadius:16,padding:20,display:'grid',gap:10,background:'#101f29'}}><h3>Prediction leaderboard</h3><small>Room {room} · Refreshes every 4 seconds · Demo scores</small>{members.map((member,index)=><div key={member.name} style={{display:'flex',alignItems:'center',gap:14,padding:14,borderRadius:10,background:member.name===name?'#173c35':'#182936'}}><strong style={{color:'#7ceac2'}}>{index+1}</strong><span style={{flex:1}}>{member.name}{member.name===name?' (You)':''}</span><strong>{member.score} pts</strong></div>)}<small role="status">{notice}</small></div>;
 const [audioUrl,setAudioUrl]=useState('');
 const [audioBusy,setAudioBusy]=useState(false);
 const [audioNotice,setAudioNotice]=useState('');
 const audioRequest=useRef<AbortController|null>(null);
 const speech=useRef<SpeechSynthesisUtterance|null>(null);
 useEffect(()=>()=>{if(audioUrl)URL.revokeObjectURL(audioUrl);},[audioUrl]);
 useEffect(()=>{setAudioUrl('');setAudioNotice('');setAudioBusy(false);return()=>{audioRequest.current?.abort();window.speechSynthesis?.cancel();};},[language,answer,summary,mode]);
 async function readAloud(){
  audioRequest.current?.abort();
  const controller=new AbortController();audioRequest.current=controller;
  setAudioBusy(true);setAudioNotice('Preparing audio…');setAudioUrl('');window.speechSynthesis?.cancel();
  try{
   const response=await fetch('/api/recap-audio',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:(answer||summary).slice(0,1800),language}),signal:controller.signal});
   if(!response.ok)throw Error('Audio unavailable');
   const blob=await response.blob();if(controller.signal.aborted)return;
   setAudioUrl(URL.createObjectURL(blob));setAudioNotice('Audio ready. Tap Play below.');
  }catch{if(!controller.signal.aborted)setAudioNotice('Online audio unavailable. Try device voice below.');}
  finally{if(!controller.signal.aborted)setAudioBusy(false);}
 }
 function deviceVoice(){
  if(!window.speechSynthesis||typeof SpeechSynthesisUtterance==='undefined'){setAudioNotice('Device speech is unavailable.');return;}
  const u=new SpeechSynthesisUtterance(answer||summary);u.lang=language==='Hindi'?'hi-IN':'en-IN';
  const voices=window.speechSynthesis.getVoices();const voice=voices.find(v=>v.lang.toLowerCase()===u.lang.toLowerCase())||voices.find(v=>v.lang.split('-')[0]===u.lang.split('-')[0]);if(voice)u.voice=voice;
  u.onerror=()=>setAudioNotice('Device voice failed. Please retry online audio.');u.onend=()=>setAudioNotice('Playback finished.');
  window.speechSynthesis.cancel();speech.current=u;window.speechSynthesis.speak(u);setAudioNotice('Playing device voice…');
 }

 const streakLength=streak<0?completedPicks.length:streak;
 const canLock=ready&&!match.result&&match.balls%6===0&&!matchPicks.some(pick=>pick.start===match.balls)&&Number.isInteger(predictedRuns)&&predictedRuns>=0&&predictedRuns<=36&&Number.isInteger(predictedWickets)&&predictedWickets>=0&&predictedWickets<=6;
 const roomCode=()=>{
  const generated=window.crypto?.randomUUID?.()||`${Date.now().toString(36)}${Math.random().toString(36).slice(2,8)}`;
  setRoom(generated.slice(0,8));
 };

 return <section className="panel fan-experience" style={{padding:24,display:'grid',gap:16}}>
  <h2>{mode}</h2>
  <small>Simulated match · Fan experience</small>
  <div>{summary}</div>
  <label>Language <select value={language} onChange={event=>{setLanguage(event.target.value);setAnswer('');setNotice('');window.speechSynthesis?.cancel();}}>{languages.map(option=><option key={option}>{option}</option>)}</select></label>
  {mode==='Catch Me Up'||mode==='Language & Accessibility'?<>
   <label>Explanation <select value={level} onChange={event=>setLevel(event.target.value)}><option>Beginner</option><option>Expert</option></select></label>
   <div className="fan-actions"><button className="primary" disabled={busy} onClick={generateAi}>{busy?'Generating…':'Generate 15-second recap'}</button><button disabled={busy||audioBusy||!answer&&!summary} onClick={readAloud}>{audioBusy?'Preparing audio…':'Read aloud'}</button></div>
   {audioUrl&&<audio key={audioUrl} controls preload="auto" src={audioUrl} style={{width:'100%'}} onError={()=>setAudioNotice('Audio playback failed. Try device voice.')}/> }
   <div className="fan-actions"><button onClick={deviceVoice}>Use device voice</button><button onClick={()=>{window.speechSynthesis?.cancel();setAudioUrl('');setAudioNotice('Playback stopped.');}}>Stop audio</button></div>
   {audioNotice&&<p role="status">{audioNotice}</p>}
   {busy&&<p role="status">Preparing recap…</p>}
   {notice&&<p role="alert">{notice}</p>}
   <p aria-live="polite">{answer}</p>
  </>:mode==='Predict Next Over'?<>
   {joined?leaderboard:<p>Join a room in Group Watch to compete with friends.</p>}
   <p>Points: {score} · Perfect streak: {streakLength}</p>
   <p>Predict at the start of an over. Statistical baseline: {Math.round(match.balls?match.runs/match.balls*6:8)} runs.</p>
   <label>Runs <input type="number" min={0} max={36} value={predictedRuns} onChange={event=>setPredictedRuns(Number(event.target.value))}/></label>
   <label>Wickets <input type="number" min={0} max={6} value={predictedWickets} onChange={event=>setPredictedWickets(Number(event.target.value))}/></label>
   {match.balls%6!==0&&<p>Predictions unlock after {6-match.balls%6} legal deliveries.</p>}
   <button className="primary" disabled={!canLock} onClick={()=>setPicks(current=>[...current,{id:match.id,start:match.balls,end:match.balls+6,r:predictedRuns+match.runs,w:predictedWickets,runs:predictedRuns,wickets:match.wickets}])}>Lock prediction</button>
   <button disabled={follower} onClick={advance}>{follower?'Following host':'Next ball'}</button>
   {matchPicks.map(pick=><p key={pick.start}>Over {pick.end/6}: {pick.score===undefined?'Pending':`${pick.score}/10 points`}</p>)}
  </>:mode==='Group Watch'?<>
   <h3>Fan Lounge</h3><p>Invite friends, then open Predict Next Over to compete. Match playback follows the room host; scores are self-reported demo points.</p>
   <label>Room code <input placeholder="Room code" value={room} maxLength={32} disabled={roomBusy||joined} onChange={event=>setRoom(event.target.value)}/></label>
   <button disabled={roomBusy||joined} onClick={roomCode}>Create room code</button>
   <label>Nickname <input placeholder="Nickname" value={name} maxLength={32} disabled={roomBusy||joined} onChange={event=>setName(event.target.value)}/></label>
   <button className="primary" disabled={roomBusy||!room||!name.trim()} onClick={()=>void syncRoom()}>{roomBusy?'Syncing…':joined?'Refresh room':'Join room'}</button>
   <p role="status">{notice||'Leaderboard data is user-entered and may be inaccurate.'}</p>
   {joined&&<><button onClick={async()=>{try{const url=new URL(location.href);url.searchParams.set('room',room);await navigator.clipboard.writeText(url.toString());setNotice('Invitation copied. Open Group Watch after following the link.');}catch{setNotice('Copy the room code manually.');}}}>Copy invitation link</button><button disabled={roomBusy} onClick={leaveRoom}>Leave room on this device</button><h3>Room participants</h3>{members.map(member=><p key={member.name}>{member.name}{member.name===name?' (You)':''}</p>)}</>}
  </>:<>
   <h1>{match.runs}/{match.wickets}</h1>
   <p>Required rate: {match.cap>match.balls?(Math.max(0,match.target-match.runs)*6/(match.cap-match.balls)).toFixed(2):'—'}</p>
   <p>Last six deliveries: {match.events.slice(-6).map(event=>event.outcome).join(' · ')}</p>
   <p>{moment?.text}</p>
   <button disabled={follower} onClick={advance}>{follower?'Following host':'Next ball'}</button>
  </>}
 </section>;
}