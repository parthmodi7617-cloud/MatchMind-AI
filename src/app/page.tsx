'use client';

import dynamic from 'next/dynamic';
import {useRoomPlayback} from '../components/useRoomPlayback';
import MatchMindTour from '../components/MatchMindTour';
import {useEffect,useState} from 'react';
import {Activity,ArrowRight,BarChart3,BrainCircuit,ChartNoAxesCombined,ChevronRight,GraduationCap,GitBranch,LayoutDashboard,Menu,MessageCircle,ScanEye,Search,Sparkles,X} from 'lucide-react';
import {analyseMatch} from '../lib/match-intelligence';
import {demos,type Demo} from '../lib/formats';
import {createMatch,nextBall,type Match} from '../lib/cricket-engine';

const loadingFeature=()=><div className="panel feature-loading" role="status">Loading cricket intelligence…</div>;
const FanExperience=dynamic(()=>import('../components/FanExperience'),{loading:loadingFeature});
const PlayerIntelligence=dynamic(()=>import('../components/PlayerIntelligence'),{loading:loadingFeature});
const AskMatchMind=dynamic(()=>import('../components/AskMatchMind'),{loading:loadingFeature});
const CricketTutor=dynamic(()=>import('../components/CricketTutor'),{loading:loadingFeature});
const WhatIfSimulator=dynamic(()=>import('../components/WhatIfSimulator'),{loading:loadingFeature});
const TacticalVision=dynamic(()=>import('../components/TacticalVision'),{loading:loadingFeature});
const LiveMatchCentre=dynamic(()=>import('../components/LiveMatchCentre'),{loading:loadingFeature});
const MatchExplorer=dynamic(()=>import('../components/MatchExplorer'),{loading:loadingFeature});

const fanNames=['Catch Me Up','Predict Next Over','Group Watch','Glance Mode','Language & Accessibility'];
const nav=[
 {name:'Explore Matches',icon:LayoutDashboard},
 {name:'Overview',icon:BarChart3},
 {name:'Live Match Centre',icon:Activity},
 {name:'AI Tactical Vision',icon:ScanEye},
 {name:'Cricket Tutor',icon:GraduationCap},
 {name:'What-If Simulator',icon:GitBranch},
 {name:'Player Intelligence',icon:ChartNoAxesCombined},
 ...fanNames.map(name=>({name,icon:Sparkles})),
 {name:"Ask MatchMind AI",icon:MessageCircle}
];

function dashboardMetrics(match:Match){
 const intelligence=analyseMatch(match);
 const target=Math.max(match.target,1);
 const chaseProgress=match.runs/target;
 const inningsProgress=match.balls/Math.max(match.cap,1);
 const wicketFactor=(10-match.wickets)/10;
 const illustrativeChance=Math.round(Math.max(2,Math.min(98,50+(chaseProgress-inningsProgress)*42+(wicketFactor-0.8)*18)));
 const pressure=match.format==='Test'?null:intelligence.required===null||intelligence.current===null?null:intelligence.required-intelligence.current;
 const events=match.events.slice(-18);
 const points=[{balls:0,runs:0},...events.map(event=>({balls:event.balls,runs:event.runs}))];
 const maxBalls=Math.max(match.cap,1);
 const chartPoints=points.map(point=>`${30+(point.balls/maxBalls)*360},${126-(Math.min(point.runs,target)/target)*100}`).join(' ');
 return {intelligence,illustrativeChance,pressure,points:chartPoints,events};
}

function Overview({match,select}:{match:Match;select:(name:string)=>void}){
 const metrics=dashboardMetrics(match);
 const lastEvent=metrics.events.at(-1);
 const turningPoints=match.events.filter(event=>event.outcome==='W'||event.outcome===4||event.outcome===6).slice(-3).reverse();
 const quickAccess=nav.filter(item=>item.name!=='Overview');
 const winTone=metrics.illustrativeChance>=60?'positive':metrics.illustrativeChance<=40?'caution':'';
 return <div className="overview">
  <section className="dashboard-intro">
   <div><span className="eyebrow"><Sparkles size={15}/> MATCHMIND AI · BEYOND THE SCOREBOARD</span><h1>Read the match,<br/><em>not just the score.</em></h1><p>Cricket intelligence built around the state of this demonstration match.</p></div>
   <div className="universe-radar" aria-hidden="true"><i/><i/><i/><b/></div><div className="intro-status"><span className="demo-mark"><span/> DEMO SIMULATION</span><strong>{match.result?'Completed':match.events.length?'In progress':'Ready to play'}</strong><small>Fictional, deterministic match data</small><button className="primary" onClick={()=>select('Live Match Centre')}>Open live match centre <ArrowRight size={16}/></button></div>
  </section>

  <section className="dashboard-score panel" aria-label="Current match score">
   <div className="dashboard-score-head"><div><small>{match.format} · CHASE</small><h2>{match.battingTeam} <span>vs</span> {match.bowlingTeam}</h2></div><span className="demo-badge">SIMULATED DATA</span></div>
   <div className="dashboard-score-main"><strong>{match.runs}<span>/{match.wickets}</span></strong><div><b>{Math.floor(match.balls/6)}.{match.balls%6} <small>overs</small></b><small>{match.result||`${Math.max(0,match.target-match.runs)} runs needed from ${Math.max(0,match.cap-match.balls)} balls`}</small></div><button className="text-action" onClick={()=>select('Live Match Centre')}>Scorecard <ArrowRight size={15}/></button></div>
   <div className="dashboard-progress"><span style={{width:`${Math.min(100,match.runs/Math.max(match.target,1)*100)}%`}}/></div>
  </section>

  <section className="mobile-shortcuts" aria-label="Popular features"><button onClick={()=>select('Explore Matches')}><LayoutDashboard size={22}/><span>Choose match</span></button><button onClick={()=>select('AI Tactical Vision')}><ScanEye size={22}/><span>AI tactics</span></button><button onClick={()=>select('Catch Me Up')}><Activity size={22}/><span>Catch me up</span></button><button onClick={()=>select('Predict Next Over')}><Sparkles size={22}/><span>Predict over</span></button></section>
  <section className="overview-metrics" aria-label="Match metrics">
   <article className="metric-tile"><small>Current run rate</small><strong>{metrics.intelligence.current?.toFixed(2)||'—'}</strong><span>Runs per over</span></article>
   <article className="metric-tile"><small>Required run rate</small><strong>{metrics.intelligence.required?.toFixed(2)||'—'}</strong><span>{match.format==='Test'?'Test-session demo':'To reach the target'}</span></article>
   <article className="metric-tile"><small>Match pressure</small><strong className={metrics.pressure!==null&&metrics.pressure>0?'caution':''}>{metrics.pressure===null?'Not applicable':metrics.pressure>0?`+${metrics.pressure.toFixed(2)}`:metrics.pressure.toFixed(2)}</strong><span>{metrics.pressure===null?'No chase-rate comparison':metrics.pressure>0?'Required rate above current':'Current rate meets required rate'}</span></article>
   <article className={`metric-tile ${winTone}`}><small>Win probability · simulation</small><strong>{match.result?(match.result.startsWith(match.battingTeam)?'100':'0'):`${metrics.illustrativeChance}%`}</strong><span>Illustrative score-state estimate, not a prediction</span></article>
  </section>

  <section className="overview-grid">
   <article className="panel momentum-panel"><div className="paneltop"><div><small>RUNS VS TARGET</small><h3>Match momentum</h3></div><span className="demo-badge">DEMO</span></div><div className="momentum-chart"><svg viewBox="0 0 420 150" role="img" aria-label="Simulated cumulative score compared with target pace"><line x1="30" y1="126" x2="390" y2="126"/><line x1="30" y1="26" x2="30" y2="126"/><line className="target-line" x1="30" y1="26" x2="390" y2="26"/><polyline points={metrics.points}/><circle cx={metrics.points.split(' ').at(-1)?.split(',')[0]} cy={metrics.points.split(' ').at(-1)?.split(',')[1]} r="4"/></svg><div className="chart-axis"><span>0 overs</span><span>{match.format==='Test'?'Session':`${match.cap/6} overs`}</span></div></div><p>Deterministic replay score compared with the target. No live feed or real match prediction.</p></article>
   <article className="panel insight-panel"><div className="paneltop"><div><small>RULE-BASED · DEMO DATA</small><h3>AI match insights</h3></div><BrainCircuit size={19}/></div><p>{metrics.intelligence.situation}</p><div className="insight-facts"><span>{metrics.intelligence.dots} recent dots</span><span>{metrics.intelligence.boundaries} recent boundaries</span><span>{10-match.wickets} wickets in hand</span></div><button className="text-action" onClick={()=>select('Live Match Centre')}>Explore match intelligence <ArrowRight size={15}/></button></article>
  </section>

  <section className="overview-grid overview-lower">
   <article className="panel"><div className="paneltop"><div><small>RECENT EVENTS</small><h3>Turning points</h3></div><button className="text-action" onClick={()=>select('Live Match Centre')}>All deliveries <ArrowRight size={14}/></button></div>{turningPoints.length? <ul className="turning-list">{turningPoints.map(event=><li key={event.id}><strong>{event.outcome==='W'?'WICKET':`${event.outcome} RUNS`}</strong><span>{event.over}</span><p>{event.text}</p></li>)}</ul>:<p>{lastEvent?`Latest delivery: ${lastEvent.text}`:'Turning points will appear as the demo match progresses.'}</p>}</article>
   <article className="panel quick-panel"><div className="paneltop"><div><small>YOUR WORKSPACE</small><h3>Quick access</h3></div></div><div className="quick-grid">{quickAccess.map(item=><button key={item.name} title={`Open ${item.name}`} onClick={()=>select(item.name)}><item.icon size={18}/><span>{item.name}</span><ChevronRight size={15}/></button>)}</div></article>
  </section>
  <p className="demo-disclaimer">DEMO MODE · All scores, player names and match events in this workspace are generated or fictional. No live match data is shown.</p>
 </div>;
}

export default function Home(){
 const [active,setActive]=useState('Overview');
 const [menu,setMenu]=useState(false);
 const [commandOpen,setCommandOpen]=useState(false);
 const [commandQuery,setCommandQuery]=useState('');
 const [match,setMatch]=useState(()=>createMatch());
 const [demo,setDemo]=useState<Demo>(demos[0]);
 const [playing,setPlaying]=useState(false);
 const [speed,setSpeed]=useState(1);
 const shared=useRoomPlayback(setMatch,match.id);
 const advance=()=>{if(shared.room){if(shared.host)void shared.send('next');return;}setPlaying(false);setMatch(nextBall);};
 const toggle=()=>{if(shared.room){if(shared.host)void shared.send(shared.playing?'pause':'play');return;}setPlaying(!playing);};
 const reset=()=>{if(shared.room){if(shared.host)void shared.send('reset');return;}setPlaying(false);setMatch(createMatch(demos.find(d=>d.id===match.id)||demo));};

 useEffect(()=>{
  if(shared.room||!playing||match.result)return;
  const timer=setInterval(()=>setMatch(nextBall),1200/speed);
  return()=>clearInterval(timer);
 },[playing,speed,match.result,shared.room]);

 useEffect(()=>{
  if(!menu)return;
  const closeOnEscape=(event:KeyboardEvent)=>{if(event.key==='Escape')setMenu(false);};
  window.addEventListener('keydown',closeOnEscape);
  return()=>window.removeEventListener('keydown',closeOnEscape);
 },[menu]);

 useEffect(()=>{
  const handleKeys=(event:KeyboardEvent)=>{
   if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){
    event.preventDefault();
    setCommandOpen(value=>!value);
   }
   if(event.key==='Escape')setCommandOpen(false);
  };
  window.addEventListener('keydown',handleKeys);
  return()=>window.removeEventListener('keydown',handleKeys);
 },[]);

 function choose(name:string){
  setActive(name);
  setCommandQuery('');
  setMenu(false);
  if(window.matchMedia('(max-width: 820px)').matches)window.scrollTo({top:0,behavior:'auto'});
    if(name==='Explore Matches'||name==='What-If Simulator'||name==='Cricket Tutor'||name==='Ask MatchMind AI'||name==='Player Intelligence'||name==='Overview'||fanNames.includes(name))setPlaying(false);
 }

 const headerStatus=active==='Explore Matches'?'DEMO MATCH LIBRARY':`${match.battingTeam} · ${match.format} · DEMO`;

 return <div className="shell">
  <MatchMindTour activeTab={active} />
  {commandOpen&&<>
   <button className="command-backdrop" aria-label="Close command palette" onClick={()=>setCommandOpen(false)}/>
   <div className="command-palette" role="dialog" aria-label="Command palette">
    <div className="command-search"><Search size={18}/><input autoFocus aria-label="Search workspace" placeholder="Jump to a feature..." value={commandQuery} onChange={e=>setCommandQuery(e.target.value)}/><kbd>ESC</kbd></div>
    <div className="command-results">{nav.filter(item=>item.name.toLowerCase().includes(commandQuery.toLowerCase())).map(item=><button key={item.name} onClick={()=>{choose(item.name);setCommandOpen(false)}}><item.icon size={17}/><span>{item.name}</span><ChevronRight size={15}/></button>)}</div>
   </div>
  </>}
  {menu&&<button className="nav-backdrop" aria-label="Close navigation" onClick={()=>setMenu(false)}/>}
  <aside id="primary-navigation" className={`sidebar ${menu?'open':''}`} aria-label="Primary navigation">
   <button className="drawer-close" onClick={()=>setMenu(false)} aria-label="Close navigation"><X size={20}/></button>
   <div className="brand"><div className="logo"><BrainCircuit/></div><div>MatchMind <b>AI</b><small>BEYOND THE SCOREBOARD</small></div></div>
   <div className="navlabel">WORKSPACE</div>
   <nav className="nav-list">{nav.map(item=><button key={item.name} title={item.name} aria-current={active===item.name?'page':undefined} className={`nav ${active===item.name?'selected':''}`} onClick={()=>choose(item.name)}><item.icon size={19}/><span>{item.name}</span><ChevronRight size={14}/></button>)}</nav>
   <div className="sidefoot"><span className="demo-mark"><span/> DEMO WORKSPACE</span><small>Simulated cricket intelligence · No live data</small></div>
  </aside>
  <main>
   <header className="app-header">
    <div className="headerleft"><button className="mobile" onClick={()=>setMenu(!menu)} aria-label="Open navigation" aria-expanded={menu} aria-controls="primary-navigation">{menu?<X/>:<Menu/>}</button><div><small>WORKSPACE / CRICKET</small><h2>{active}</h2></div></div>
    <div className="header-actions"><button className="command-trigger" onClick={()=>setCommandOpen(true)}><Search size={15}/><span>Quick switch</span><kbd>Ctrl K</kbd></button><span className="status"><i/> {headerStatus}</span></div>
   </header>
   {shared.room&&<div className="panel" style={{padding:16,marginBottom:16}} role="status"><strong>Shared match · {shared.room}</strong><p>{shared.error||(!shared.connected?'Connecting…':shared.host?'You control playback':'Following host · playback controls are host-only')}</p><small>{match.battingTeam} vs {match.bowlingTeam} · Host can switch matches in Explore Matches.</small></div>}
   <div className="universe-stage" key={active}>
   {active==='Explore Matches'?<MatchExplorer select={selected=>{if(shared.room){if(shared.host){setPlaying(false);void shared.send('select',selected.id).then(ok=>{if(ok)setActive('Live Match Centre');});}else{window.alert('Only the room host can change the shared match. Leave the room to select your own match.');}return;}setPlaying(false);setDemo(selected);setMatch(createMatch(selected));setActive('Live Match Centre')}}/>:
    active==='Overview'?<Overview match={match} select={choose}/>:
    active==='Live Match Centre'?<LiveMatchCentre key={match.id} match={match} playing={(shared.room?shared.playing:playing)&&!match.result} speed={speed} toggle={toggle} advance={advance} reset={reset} setSpeed={setSpeed}/>:
    active==='AI Tactical Vision'?<TacticalVision key={match.id} match={match} playing={(shared.room?shared.playing:playing)&&!match.result} toggle={toggle} advance={advance} reset={reset}/>:
    active==='Ask MatchMind AI'?<AskMatchMind key={match.id} match={match}/>: 
    active==='Cricket Tutor'?<CricketTutor key={match.id} match={match}/>:
    active==='What-If Simulator'?<WhatIfSimulator key={`${match.id}-${match.events.length}`} match={match} advance={advance}/>:
    active==='Player Intelligence'?<PlayerIntelligence key={match.id} match={match}/>:
    fanNames.includes(active)?<FanExperience key={`${match.id}-${active}`} match={match} mode={active} advance={advance} follower={!!shared.room&&!shared.host}/>:
    <Overview match={match} select={choose}/>}
   </div>
   <footer>MatchMind AI · Fictional match replay · No live sports feed</footer>
  </main>
  <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
   {[{name:'Overview',label:'Home',icon:BarChart3},{name:'Live Match Centre',label:'Match',icon:Activity},{name:'Ask MatchMind AI',label:'Ask AI',icon:MessageCircle},{name:'Group Watch',label:'Fans',icon:Sparkles}].map(item=><button key={item.name} aria-current={active===item.name?'page':undefined} className={active===item.name?'active':''} onClick={()=>{choose(item.name);window.scrollTo({top:0,behavior:'instant'});}}><item.icon size={22}/><span>{item.label}</span></button>)}
   <button aria-label="All features" aria-expanded={menu} aria-controls="primary-navigation" onClick={()=>setMenu(!menu)}><Menu size={22}/><span>More</span></button>
  </nav>
 </div>;
}