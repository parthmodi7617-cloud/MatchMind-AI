'use client';
import {useEffect,useState,useRef} from 'react';
import {createPortal} from 'react-dom';
import './matchmind-tour.css';


const steps = [
 ['Explore Matches','Pick your match','Choose a match scenario to begin. The demo uses simulated cricket data.','SELECT → MATCH → PLAY','◉'],
 ['Overview','Understand the big picture','See the score, target, required run rate and match insights in one place.','SCORE → CONTEXT → INSIGHTS','▥'],
 ['Live Match Centre','Follow every delivery','Press play or advance one ball at a time. Watch the score and match situation change.','PLAY → BALL → SCORE','▶'],
 ['AI Tactical Vision','See cricket differently','Upload a cricket clip for AI analysis, or explore the available tactical tools.','UPLOAD → ANALYSE → LEARN','◎'],
 ['Ask MatchMind AI','Any cricket-related problems?','Ask any cricket-related question, from rules and technique to match strategy. Continue with follow-up questions.','ASK → EXPLORE → UNDERSTAND','?'],
 ['Cricket Tutor','Ask anything about cricket','Type a question about rules, tactics or the match. Read the AI explanation.','ASK → UNDERSTAND','?'],
 ['What-If Simulator','Think like a captain','Choose a scenario and compare possible outcomes. Estimates are not guarantees.','CHANGE → COMPARE','↗'],
 ['Player Intelligence','Know your players','Explore available player statistics, strengths and matchups.','PLAYER → STATS → INSIGHT','◇'],
 ['Catch Me Up','Missed the action?','Open the recap to understand what has happened in the match so far.','RECAP → KEY MOMENTS','↶'],
 ['Predict Next Over','Make your prediction','Choose your prediction before the next over and check your result.','PREDICT → PLAY → SCORE','⚡'],
 ['Moment of the Match','Find the turning point','Explore important match moments and why they matter.','MOMENT → IMPACT','✦'],
 ['Group Watch','Enjoy cricket together','Create or join a room using its code and compare scores with friends.','ROOM → INVITE → COMPETE','♧'],
 ['Game Mode','Play along','Explore the available cricket fan challenges and test your match knowledge.','PLAY → CHALLENGE → SCORE','⚡'],
 ['Glance Mode','Just the essentials','Open a simplified match view when you only need the important information.','GLANCE → FOLLOW','◫'],
 ['Language & Accessibility','Make it yours','Explore available language and accessibility settings for a comfortable experience.','PREFERENCES → APPLY','Aa'],
];
type Intro = {id:number; item: string[] | null};
const duration=5850;
const cricketSvg = "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 1000 520\">\n<defs><linearGradient id=\"blue\" x2=\"1\" y2=\"1\"><stop stop-color=\"#7cc9ff\"/><stop offset=\".45\" stop-color=\"#2469bd\"/><stop offset=\"1\" stop-color=\"#102b57\"/></linearGradient><linearGradient id=\"gold\" x2=\"1\" y2=\"1\"><stop stop-color=\"#fff0a0\"/><stop offset=\".5\" stop-color=\"#e6b735\"/><stop offset=\"1\" stop-color=\"#9a5d13\"/></linearGradient><filter id=\"glow\"><feGaussianBlur stdDeviation=\"4\"/></filter></defs>\n<ellipse cx=\"500\" cy=\"392\" rx=\"450\" ry=\"105\" fill=\"#092c25\" opacity=\".88\"/><ellipse cx=\"500\" cy=\"392\" rx=\"440\" ry=\"96\" fill=\"none\" stroke=\"#4effc2\" stroke-width=\"3\" stroke-dasharray=\"100 28\" opacity=\".7\"><animate attributeName=\"stroke-dashoffset\" from=\"0\" to=\"512\" dur=\"5.85s\"/></ellipse><ellipse cx=\"500\" cy=\"392\" rx=\"410\" ry=\"79\" fill=\"none\" stroke=\"#3ce5b0\" stroke-dasharray=\"18 24\" opacity=\".5\"><animate attributeName=\"stroke-dashoffset\" from=\"0\" to=\"-420\" dur=\"5.85s\"/></ellipse>\n<path d=\"M205 347 L790 347 L840 420 L160 420Z\" fill=\"#aa9267\"/><path d=\"M240 348L207 420 M754 348L787 420\" stroke=\"#f9f5dc\" stroke-width=\"3\"/>\n<g stroke=\"#e9c88a\" stroke-width=\"5\" stroke-linecap=\"round\"><path d=\"M797 345v65m12-65v65m12-65v65M795 345h28\"/></g>\n<g transform=\"translate(245 0)\"><g><animateTransform attributeName=\"transform\" type=\"translate\" values=\"-125 0;0 0;35 0;45 0;45 0\" keyTimes=\"0;.25;.39;.55;1\" dur=\"5.85s\" fill=\"freeze\"/><ellipse cx=\"0\" cy=\"407\" rx=\"45\" ry=\"9\" fill=\"#000\" opacity=\".35\"/><g stroke=\"#163e77\" stroke-width=\"19\" stroke-linecap=\"round\"><path d=\"M0 320L-18 360L-43 399\"><animate attributeName=\"d\" values=\"M0 320L-18 360L-43 399;M0 320L20 356L38 398;M0 320L-18 360L-43 399;M0 320L20 356L38 398;M0 320L-18 360L-43 399\" dur=\"1.45s\" repeatCount=\"1\" fill=\"freeze\"/></path><path d=\"M12 320L30 358L50 400\"><animate attributeName=\"d\" values=\"M12 320L30 358L50 400;M12 320L-20 358L-45 400;M12 320L30 358L50 400\" dur=\".72s\" repeatCount=\"2\" fill=\"freeze\"/></path></g><path d=\"M-25 254Q0 240 26 254L23 320Q0 333 -20 320Z\" fill=\"url(#blue)\" stroke=\"#8dcfff\" stroke-width=\"1.5\"/><circle cx=\"0\" cy=\"226\" r=\"19\" fill=\"#b97d55\"/><path d=\"M-20 226Q-20 200 0 204Q22 204 20 226L8 215L-15 218Z\" fill=\"#142337\"/><path d=\"M-20 262L-44 294L-22 315\" stroke=\"#b97d55\" stroke-width=\"13\" fill=\"none\" stroke-linecap=\"round\"/><g><animateTransform attributeName=\"transform\" type=\"rotate\" values=\"-50 22 260;-50 22 260; -160 22 260; 70 22 260;100 22 260;100 22 260\" keyTimes=\"0;.24;.32;.43;.52;1\" dur=\"5.85s\" fill=\"freeze\"/><path d=\"M22 260L48 232L57 202\" stroke=\"#b97d55\" stroke-width=\"13\" fill=\"none\" stroke-linecap=\"round\"/></g><path d=\"M-48 400h20m70 0h20\" stroke=\"#e8f4ff\" stroke-width=\"9\" stroke-linecap=\"round\"/></g></g>\n<g transform=\"translate(755 0)\"><ellipse cx=\"0\" cy=\"407\" rx=\"50\" ry=\"9\" fill=\"#000\" opacity=\".4\"/><path d=\"M-12 322L-30 360L-38 400M12 322L32 358L42 400\" stroke=\"#bd8b21\" stroke-width=\"23\" stroke-linecap=\"round\" fill=\"none\"/><path d=\"M-31 356L-38 394M32 356L42 394\" stroke=\"#ffe29a\" stroke-width=\"20\" stroke-linecap=\"round\"/><path d=\"M-28 252Q0 238 28 252L20 324H-20Z\" fill=\"url(#gold)\" stroke=\"#ffdf78\" stroke-width=\"1.5\"/><circle cy=\"225\" r=\"20\" fill=\"#b77b52\"/><path d=\"M-23 225A23 23 0 0 1 23 225H-23Z\" fill=\"url(#gold)\"/><path d=\"M-24 225H30M18 228v16h-17\" stroke=\"#c6d3d7\" stroke-width=\"3\" fill=\"none\"/><g><animateTransform attributeName=\"transform\" type=\"rotate\" values=\"-20 0 270;-20 0 270;-65 0 270;115 0 270;145 0 270;145 0 270\" keyTimes=\"0;.42;.48;.58;.66;1\" dur=\"5.85s\" fill=\"freeze\"/><path d=\"M-20 260L-37 285L-8 298M20 260L12 284L-8 298\" stroke=\"#b77b52\" stroke-width=\"12\" fill=\"none\" stroke-linecap=\"round\"/><circle cx=\"-8\" cy=\"298\" r=\"11\" fill=\"#f3f4e8\"/><path d=\"M-8 298L-26 315\" stroke=\"#283c3d\" stroke-width=\"8\"/><path d=\"M-26 315L-76 367\" stroke=\"#dfb97a\" stroke-width=\"17\" stroke-linecap=\"round\"/></g><path d=\"M-48 402h25m57 0h25\" stroke=\"#f7f2db\" stroke-width=\"9\" stroke-linecap=\"round\"/></g>\n<path d=\"M700 315Q820 80 1010 30\" fill=\"none\" stroke=\"#4affc0\" stroke-width=\"6\" stroke-dasharray=\"420\" stroke-dashoffset=\"420\" filter=\"url(#glow)\"><animate attributeName=\"stroke-dashoffset\" values=\"420;420;0;0\" keyTimes=\"0;.53;.82;1\" dur=\"5.85s\" fill=\"freeze\"/></path><circle r=\"7\" fill=\"#fff8e5\"><animate attributeName=\"opacity\" values=\"0;0;1;1;0;0\" keyTimes=\"0;.36;.39;.79;.83;1\" dur=\"5.85s\" fill=\"freeze\"/><animateMotion path=\"M310 205 Q490 390 700 315 Q820 80 1010 30\" keyPoints=\"0;0;.48;1;1\" keyTimes=\"0;.39;.53;.82;1\" calcMode=\"linear\" dur=\"5.85s\" fill=\"freeze\"/></circle><text x=\"500\" y=\"140\" text-anchor=\"middle\" font-family=\"system-ui,sans-serif\" font-size=\"76\" font-weight=\"900\" fill=\"#baffdf\" opacity=\"0\">SIX!<animate attributeName=\"opacity\" values=\"0;0;1;1;0\" keyTimes=\"0;.76;.81;.94;1\" dur=\"5.85s\" fill=\"freeze\"/></text></svg>\n";
export default function MatchMindTour({activeTab}:{activeTab:string}){
 const [intro,setIntro]=useState<Intro|null>(null);
 const dialog=useRef<HTMLDivElement>(null);
 useEffect(()=>{setIntro({id:0,item:null});},[]);
 const serial=useRef(0);
 const previousTab=useRef(activeTab);
 const startupOpen=intro?.id===0;
 useEffect(()=>{
   if(previousTab.current===activeTab)return;
   previousTab.current=activeTab;
   const item=steps.find(step=>step[0]===activeTab);
   if(item&&!startupOpen)setIntro({id:++serial.current,item});
 },[activeTab,startupOpen]);
 const introId=intro?.id;
 useEffect(()=>{
   if(introId===undefined)return;
   const deadline=Date.now()+duration;
   const dismiss=()=>setIntro(active=>active?.id===introId?null:active);
   const timer=window.setTimeout(dismiss,duration);
   const check=()=>{if(Date.now()>=deadline)dismiss()};
   document.addEventListener('visibilitychange',check);
   window.addEventListener('pageshow',check);
   return()=>{window.clearTimeout(timer);document.removeEventListener('visibilitychange',check);window.removeEventListener('pageshow',check)};
 },[introId]);
 const isOpen=!!intro;
 useEffect(()=>{if(!isOpen)return;const previous=document.activeElement as HTMLElement|null;dialog.current?.focus();return()=>{previous?.focus()}},[isOpen]);
 if(!intro)return null;
 const item=intro.item;
 const close=()=>{setIntro(active=>active?.id===intro.id?null:active)};
 return createPortal(<div key={intro.id} className={startupOpen?"mm-tour-overlay mm-startup-overlay":"mm-tour-overlay"} onAnimationEnd={e=>{if(e.target===e.currentTarget&&e.animationName==='mm-overlay-deadline-v4')close()}}><div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label={item?.[0]||'Welcome to MatchMind AI'} className={item?"mm-tour-dialog":"mm-tour-dialog mm-cinema"} onKeyDown={e=>{if(e.key==='Escape')close();if(e.key==='Tab'){const buttons=Array.from(dialog.current?.querySelectorAll<HTMLButtonElement>('button')||[]);if(e.shiftKey&&(document.activeElement===buttons[0]||document.activeElement===dialog.current)){e.preventDefault();buttons.at(-1)?.focus()}else if(!e.shiftKey&&document.activeElement===buttons.at(-1)){e.preventDefault();buttons[0]?.focus()}}}}>
 {item ? <><div className="mm-tour-top"><span>MATCHMIND AI / FEATURE BRIEF</span><button onClick={close}>Skip ×</button></div>
 <div className="mm-tour-stage" key={intro.id}><div className="mm-tour-field" aria-hidden="true"><i/><i/><i/><b>{item[4]}</b></div><div className="mm-tour-copy"><small>{item[1]}</small><h1>{item[0]}</h1><p>{item[2]}</p><div className="mm-tour-flow">{item[3]}</div></div></div></> : <><div className="mm-cinema-film" aria-hidden="true"/><div className="mm-hybrid-action" aria-hidden="true" dangerouslySetInnerHTML={{__html:cricketSvg}}/><div className="mm-cinema-brand">MatchMind <em>AI</em></div><button className="mm-cinema-skip" onClick={close}>Skip ×</button><div className="mm-cinema-tag">Don't just watch cricket. Understand it.</div></>}
 </div></div>,document.body);
}
