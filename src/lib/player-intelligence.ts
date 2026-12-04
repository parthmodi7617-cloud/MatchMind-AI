import type {Match} from './cricket-engine';
export function playerSnapshot(match:Match,batter:string,bowler:string){
 const events=match.events.filter(e=>e.tactical.batter===batter);
 const summarize=(es:Match['events'])=>{const legal=es.filter(e=>e.outcome!=='WD'&&e.outcome!=='NB');const runs=es.reduce((n,e)=>n+(typeof e.outcome==='number'?e.outcome:0),0);return {balls:legal.length,runs,dots:legal.filter(e=>e.outcome===0).length,boundaries:legal.filter(e=>e.outcome===4||e.outcome===6).length,dismissals:legal.filter(e=>e.outcome==='W').length};};
 const zones=Object.entries(events.reduce<Record<string,number>>((a,e)=>{if(typeof e.outcome==='number'&&e.outcome>0){const z=e.tactical.zone;a[z]=(a[z]||0)+e.outcome;}return a;},{})).sort((a,b)=>b[1]-a[1]);
 return {batter,bowler,overall:summarize(events),matchup:summarize(events.filter(e=>e.tactical.bowler===bowler)),zones,recent:events.slice(-6).map(e=>({over:e.over,outcome:e.outcome,shot:e.tactical.shot,line:e.tactical.line,length:e.tactical.length})),context:{format:match.format,cap:match.cap,runs:match.runs,wickets:match.wickets,balls:match.balls,target:match.target,result:match.result,field:match.field,nextStriker:match.result?null:match.batters[match.striker]?.name,nextBowler:match.result?null:match.bowlers[Math.floor(match.balls/6)%match.bowlers.length]?.name}};
}
