import {limit,phase,type Format} from './formats';
import type {Outcome} from './cricket-engine';
export const positions={Point:[110,220],Cover:[145,150],MidOff:[205,110],MidOn:[295,110],Midwicket:[355,150],SquareLeg:[390,220],FineLeg:[365,340],ThirdMan:[135,340],Slip:[210,290],DeepCover:[75,105],DeepMidwicket:[425,105],DeepPoint:[45,220],DeepSquareLeg:[455,220],LongOff:[175,35],LongOn:[325,35]} as const;
export type Position=keyof typeof positions;
export type Field=Position[];
const deep=new Set<Position>(['FineLeg','ThirdMan','DeepCover','DeepMidwicket','DeepPoint','DeepSquareLeg','LongOff','LongOn']);
export function validField(f:Field,balls:number,format:Format='T20'){return f.length===9&&new Set(f).size===9&&f.filter(p=>deep.has(p)).length<=limit(format,balls)&&f.filter(p=>p==='FineLeg'||p==='SquareLeg'||p==='DeepSquareLeg').length<=3;}
export function baseField():Field{return ['Point','Cover','MidOff','MidOn','Midwicket','SquareLeg','FineLeg','ThirdMan','Slip'];}
export function annotate(outcome:Outcome,id:number,field:Field,balls:number,nextBalls:number,batter:string,bowler:string,changedStriker:boolean,finished:boolean,format:Format='T20'){
 const off=id%2===0; const zone=off?'Cover':'Midwicket'; const destination:Position=off?'DeepCover':'DeepMidwicket';
 const boundary=outcome===4||outcome===6; const extra=outcome==='WD'||outcome==='NB';
 const shot=extra?'No shot':outcome==='W'?'Missed defensive shot':boundary?(off?'Cover drive':'Pull shot'):outcome===0?'Defensive block':off?'Push through cover':'Clip to midwicket';
 const line=extra?(outcome==='WD'?'Wide outside off':'On stump line'):off?'Outside off':'Middle and leg';
 const length=outcome==='W'?'Full':off?'Full':'Short of a length';
 let after=[...field]; let reason='Retain the field while assessing the next delivery.'; let tradeoff='Keeping the setup avoids unnecessary changes, but the batter may adapt.'; let plan='Maintain a controlled line and length.';
 if(finished){reason='The chase has ended; no next-ball field is required.';plan='No next delivery.';tradeoff='Not applicable.';}
 else if(boundary){const index=after.indexOf(zone);if(index>=0&&!after.includes(destination)){const candidate=after.map((p,i)=>i===index?destination:p);if(validField(candidate,nextBalls,format)){after=candidate;reason=`Move ${zone} to ${destination} to protect the scoring region.`;tradeoff='More room for singles inside the circle.';}else{reason='The boundary is exposed, but adding another deep fielder would exceed the fielding limit. Adjust the bowling line instead.';tradeoff='Boundary protection remains limited.';}}else{reason='The scoring region already has deep protection or no corresponding close fielder. Review bowling execution before moving another player.';}plan=off?'Consider a tighter line that limits the cover drive.':'Consider a fuller length outside the hitting arc.';}
 else if(outcome==='W'){reason='A new batter may be vulnerable early. Retain or introduce a slip if conditions support catching chances.';if(!after.includes('Slip')){const candidate=after.map(p=>p==='DeepCover'?'Slip':p);if(validField(candidate,nextBalls,format))after=candidate;}plan='Consider a controlled attacking line near off stump.';tradeoff='Attacking fields can expose scoring gaps.';}
 else if(extra){reason='An extra suggests reviewing bowling control before changing the field.';plan=outcome==='NB'?format==='Test'?'Correct the no-ball.':'Prepare for a free hit and prioritize boundary prevention.':'Correct the line to avoid another wide.';}
 else if(outcome===0){reason='The last delivery conceded no runs. Retaining the field is a reasonable option, although one dot does not prove the plan worked.';}
 else {reason='Consider whether conceding singles is acceptable in this match situation.';}
 if(changedStriker&&!finished)reason+=' The striker changes; reassess the plan for the incoming batter.';
 return {batter,bowler,handedness:['Ishan Kishan','Tilak Varma','Nehal Wadhera'].includes(batter)?'Left':'Right',line,length,shot,zone:extra||outcome==='W'||outcome===0?'None':zone,before:[...field],after,reason,tradeoff,plan,phase:phase(format,balls)};
}
export type TacticalDelivery=ReturnType<typeof annotate>;
