import {phase as matchPhase} from './formats';
import type { Match } from './cricket-engine';
export function analyseMatch(m: Match) {
  const ballsLeft = Math.max(0,m.cap-m.balls), runsLeft=Math.max(0,m.target-m.runs);
  const required = m.format!=='Test' && !m.result && ballsLeft ? runsLeft*6/ballsLeft : null;
  const current=m.balls?m.runs*6/m.balls:null;
  const start=Math.max(0,m.balls-30);
  const baseline=start===0?undefined:m.events.find(e=>e.balls===start);
  const recent=m.events.filter(e=>e.id>(baseline?.id??0));
  const recentRuns=m.runs-(baseline?.runs??0), recentBalls=m.balls-start;
  const dots=recent.filter(e=>e.outcome===0).length;
  const boundaries=recent.filter(e=>e.outcome===4||e.outcome===6).length;
  const lastWicket=[...m.events].reverse().find(e=>e.outcome==='W');
  const phase=m.result?'Completed':matchPhase(m.format,m.balls);
  const afterDot=required!==null&&ballsLeft>1?runsLeft*6/(ballsLeft-1):null;
  const afterFour=required!==null&&ballsLeft>1?Math.max(0,runsLeft-4)*6/(ballsLeft-1):null;
  const situation=m.result||(m.format==='Test'?`Fourth-innings demo: ${runsLeft} runs needed; ${10-m.wickets} wickets in hand. Session ball budget is illustrative.`:`${m.battingTeam} need ${runsLeft} from ${ballsLeft} balls with ${10-m.wickets} wickets in hand. ${current===null?'The chase has not started.':required!==null&&required>current?'The required rate exceeds the innings scoring rate.':'The innings scoring rate is at or above the required rate.'}`);
  return {phase,ballsLeft,runsLeft,required,current,recentRuns,recentBalls,recentRate:recentBalls?recentRuns*6/recentBalls:null,dots,dotPercent:recentBalls?100*dots/recentBalls:null,boundaries,recentWickets:recent.filter(e=>e.outcome==='W').length,afterDot,afterFour,lastWicket:lastWicket?{over:lastWicket.over,score:`${lastWicket.runs}/${lastWicket.wickets}`,text:lastWicket.text}:null,partnershipRuns:m.partnership,partnershipBalls:m.partnershipBalls,partnershipRate:m.partnershipBalls?6*m.partnership/m.partnershipBalls:null,situation};
}
export function buildMatchContext(m:Match){return {source:'simulated' as const,format:m.format,battingTeam:m.battingTeam,bowlingTeam:m.bowlingTeam,score:{runs:m.runs,wickets:m.wickets,legalBalls:m.balls,target:m.target,result:m.result},analysis:analyseMatch(m),batters:m.batters,bowlers:m.bowlers,recentDeliveries:m.events.slice(-30)};}
