'use client';
import {useEffect,useRef,useState} from 'react';
import {createMatch,nextBall,type Match} from '../lib/cricket-engine';
export function useRoomPlayback(setMatch:(m:Match)=>void){
 const [room,setRoom]=useState('');const [host,setHost]=useState(false);const [playing,setPlaying]=useState(false);const [error,setError]=useState('');const [connected,setConnected]=useState(false);
 const busy=useRef(false);const revision=useRef(-1);const current=useRef('');const cursor=useRef(-1);
 useEffect(()=>{const check=()=>{try{const r=JSON.parse(sessionStorage.getItem('mm-room-identity')||'null')?.room||'';if(r!==current.current){current.current=r;revision.current=-1;cursor.current=-1;setConnected(false);setHost(false);setPlaying(false);setRoom(r);}}catch{}};check();const t=setInterval(check,200);return()=>clearInterval(t);},[]);
 async function send(action:string){if(!room||busy.current)return;busy.current=true;try{let token=sessionStorage.getItem('mm-playback-token');if(!token){token=crypto.randomUUID();sessionStorage.setItem('mm-playback-token',token);}const r=await fetch('/api/room-playback',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({room,token,action})});const d=await r.json();if(current.current!==room)return;if(!r.ok)throw Error(d.error);if(d.revision<revision.current)return;revision.current=d.revision;setHost(d.host);setPlaying(d.playing);setConnected(true);setError('');if(cursor.current!==d.cursor){cursor.current=d.cursor;let m=createMatch();for(let i=0;i<d.cursor&&!m.result;i++)m=nextBall(m);setMatch(m);if(m.result&&d.playing&&d.host)setPlaying(false);}}catch(e){setError(e instanceof Error?e.message:'Sync failed');}finally{busy.current=false;}}
 useEffect(()=>{if(!room)return;void send('join');const t=setInterval(()=>void send('join'),900);return()=>clearInterval(t);},[room]);
 useEffect(()=>{if(!room||!host||!playing)return;const t=setInterval(()=>void send('next'),1400);return()=>clearInterval(t);},[room,host,playing]);
 return {room,host,playing,error,connected,send};
}
