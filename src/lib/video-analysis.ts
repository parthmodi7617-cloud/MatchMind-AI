export type MatchEvent={timestamp:number;type:string;title:string;description:string;evidence:string;interpretation:string;confidence:Confidence};
export type CricketTechnique={observations:string[];evidence:string[]};
export type TacticalIntelligence={strategies:string[];effectiveness:string[];alternatives:string[]};
export type StrategicRecommendations={batting:string[];bowling:string[];fielding:string[]};
export type Confidence='High'|'Medium'|'Low';
export type VerifiedObservation={category:string;observation:string;evidence:string;timestamp:number|null;confidence:Confidence};
export type BowlingHandedness=VerifiedObservation&{value:'Left-arm'|'Right-arm'|'Cannot reliably determine'};
export type BattingHandedness=VerifiedObservation&{value:'Left-handed'|'Right-handed'|'Unknown'};
export type Verification={bowlingHandedness:BowlingHandedness;battingHandedness:BattingHandedness;observations:VerifiedObservation[];conflicts:string[]};
export type VideoAnalysisResult={videoSummary:string;events:MatchEvent[];batting:CricketTechnique;bowling:CricketTechnique;fielding:CricketTechnique;scoringGaps:string[];tactics:TacticalIntelligence;keyMoments:MatchEvent[];beginnerExplanation:string;recommendations:StrategicRecommendations;limitations:string[];verification:Verification};

const NOT_ESTABLISHED='Not established from the video.';
const record=(value:unknown):Record<string,unknown>=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};
const strings=(value:unknown,max=12):string[]=>Array.isArray(value)?value.filter((item):item is string=>typeof item==='string').slice(0,max).map(item=>item.slice(0,800)):[];
const text=(value:unknown)=>typeof value==='string'&&value.trim()?value.trim().slice(0,2500):NOT_ESTABLISHED;
const confidence=(value:unknown):Confidence=>value==='High'||value==='Medium'||value==='Low'?value:'Low';

function verifiedObservation(value:unknown,duration:number,categoryFallback='Observation'):VerifiedObservation{
 const item=record(value);
 const rawTimestamp=item.timestamp;
 const timestamp=typeof rawTimestamp==='number'&&Number.isFinite(rawTimestamp)&&rawTimestamp>=0&&rawTimestamp<=duration?rawTimestamp:null;
 const evidence=text(item.evidence);
 const observation=text(item.observation);
 return {category:typeof item.category==='string'?item.category.slice(0,80):categoryFallback,observation,evidence,timestamp,confidence:evidence!==NOT_ESTABLISHED?confidence(item.confidence):'Low'};
}

function handedness(value:unknown,duration:number,kind:'bowling'|'batting'):BowlingHandedness|BattingHandedness{
 const item=record(value);
 const isBowling=kind==='bowling';
 const defaultValue=isBowling?'Cannot reliably determine':'Unknown';
 const allowed=isBowling?['Left-arm','Right-arm','Cannot reliably determine']:['Left-handed','Right-handed','Unknown'];
 let result=typeof item.value==='string'&&allowed.includes(item.value)?item.value:defaultValue;
 const timestamp=typeof item.timestamp==='number'&&Number.isFinite(item.timestamp)&&item.timestamp>=0&&item.timestamp<=duration?item.timestamp:null;
 let evidence=text(item.evidence);
 let confidenceValue=confidence(item.confidence);
 // A low-confidence arm guess must never be displayed as a verified left/right classification.
 if(isBowling&&confidenceValue==='Low')result='Cannot reliably determine';
 if(isBowling&&result!=='Cannot reliably determine'&&(timestamp===null||evidence===NOT_ESTABLISHED)){
  result='Cannot reliably determine';
  evidence='No timestamped visual evidence establishes which anatomical arm delivers the ball.';
  confidenceValue='Low';
 }else if(!isBowling&&result!=='Unknown'&&(timestamp===null||evidence===NOT_ESTABLISHED)){
  result='Unknown';
  evidence='No timestamped visual evidence establishes the batter’s handedness.';
  confidenceValue='Low';
 }
 const uncertain=isBowling?result==='Cannot reliably determine':result==='Unknown';
 const observation=uncertain?(isBowling?'The anatomical bowling arm cannot be reliably determined from the visible action.':'The batter’s handedness cannot be reliably determined from the visible stance and shots.'):typeof item.observation==='string'?item.observation.slice(0,800):`Verified classification: ${result}.`;
 const base={category:isBowling?'Bowling handedness':'Batting handedness',observation,evidence:uncertain?neutralizeBowlingArm(evidence):evidence,timestamp,confidence:timestamp!==null&&evidence!==NOT_ESTABLISHED?confidenceValue:'Low'};
 return isBowling?{...base,value:result as BowlingHandedness['value']}:{...base,value:result as BattingHandedness['value']};
}

function collectText(value:unknown,output:string[]=[]):string[]{
 if(typeof value==='string')output.push(value);
 else if(Array.isArray(value))for(const item of value)collectText(item,output);
 else if(value&&typeof value==='object')for(const item of Object.values(value))collectText(item,output);
 return output;
}

function bowlerArmClaims(value:string):string[]{
 const patterns=[/\b(left|right)[ -]arm(?:ed)?\s+bowler\b/gi,/\b(left|right)[ -]handed\s+bowler\b/gi,/\bbowler\b.{0,50}\b(left|right)[ -](?:arm(?:ed)?|handed)\b/gi];
 return patterns.flatMap(pattern=>[...value.matchAll(pattern)].map(match=>(match[1]||match[2]).toLowerCase()));
}

function contradictoryBowlingClaims(result:Record<string,unknown>,handednessValue:BowlingHandedness['value']):boolean{
 const claims=collectText(result).flatMap(bowlerArmClaims);
 if(handednessValue==='Cannot reliably determine')return claims.length>0;
 const expected=handednessValue==='Left-arm'?'left':'right';
 return claims.some(claim=>claim!==expected);
}

function neutralizeBowlingArm(value:string):string{
 return value.replace(/\b(?:left|right)[ -]arm(?:ed)?\s+bowler\b/gi,'bowler of undetermined arm').replace(/\b(?:left|right)[ -]handed\s+bowler\b/gi,'bowler of undetermined arm').replace(/\bbowler\b(.{0,50}?)\b(?:left|right)[ -](?:arm(?:ed)?|handed)\b/gi,'bowler$1arm not established');
}

function normalizeVerification(value:unknown,duration:number,result:Record<string,unknown>):Verification{
 const source=record(value);
 let bowlingHandedness=handedness(source.bowlingHandedness,duration,'bowling') as BowlingHandedness;
 const battingHandedness=handedness(source.battingHandedness,duration,'batting') as BattingHandedness;
 const conflicts=strings(source.conflicts,12);
 if(contradictoryBowlingClaims(result,bowlingHandedness.value)){
  bowlingHandedness={...bowlingHandedness,value:'Cannot reliably determine',observation:'Conflicting bowling-arm claims appear in the generated report.',evidence:'The report contains inconsistent left-arm and right-arm descriptions; no single arm classification is safe to present.',timestamp:null,confidence:'Low'};
  conflicts.push('Bowling handedness conflicts with descriptions elsewhere in the report and is marked uncertain.');
 }
 // Do not manufacture a checklist of "Not established" rows.
 // Show only claims accompanied by meaningful, timestamped visual evidence.
 const observations=(Array.isArray(source.observations)?source.observations.slice(0,40).map(item=>verifiedObservation(item,duration)):[])
  .filter(item=>item.timestamp!==null&&item.evidence!==NOT_ESTABLISHED&&item.observation!==NOT_ESTABLISHED)
  // Tactical understanding matters more than trivial clothing/background descriptions.
  .filter(item=>!/(stripe|uniform|shirt color|hat color|shorts|pad color|shirt|socks)/i.test(item.category+' '+item.observation))
  .sort((a,b)=>a.timestamp!-b.timestamp!);
 return {bowlingHandedness,battingHandedness,observations,conflicts:[...new Set(conflicts)].slice(0,12)};
}

function normalizeEvent(value:unknown,duration:number):MatchEvent|null{
 const item=record(value);
 const timestamp=typeof item.timestamp==='number'?item.timestamp:Number(item.timestamp);
 if(!Number.isFinite(timestamp)||timestamp<0||timestamp>duration||typeof item.title!=='string'||typeof item.description!=='string')return null;
 const evidence=typeof item.evidence==='string'&&item.evidence.trim()?item.evidence.trim().slice(0,800):NOT_ESTABLISHED;
 return {timestamp,title:item.title.slice(0,100),type:typeof item.type==='string'?item.type.slice(0,60):'Cricket event',description:item.description.slice(0,800),evidence,interpretation:typeof item.interpretation==='string'?item.interpretation.slice(0,800):NOT_ESTABLISHED,confidence:evidence===NOT_ESTABLISHED?'Low':confidence(item.confidence)};
}

function events(value:unknown,duration:number,max:number,uncertainArm:boolean):MatchEvent[]{
 return Array.isArray(value)?value.slice(0,max).map(item=>normalizeEvent(item,duration)).filter((item):item is MatchEvent=>item!==null).map(item=>uncertainArm?{...item,type:neutralizeBowlingArm(item.type),title:neutralizeBowlingArm(item.title),description:neutralizeBowlingArm(item.description),evidence:neutralizeBowlingArm(item.evidence),interpretation:neutralizeBowlingArm(item.interpretation)}:item):[];
}

function reportText(value:unknown,uncertainArm:boolean):string{
 const output=text(value);
 return uncertainArm?neutralizeBowlingArm(output):output;
}

function reportStrings(value:unknown,uncertainArm:boolean):string[]{
 return strings(value).map(item=>uncertainArm?neutralizeBowlingArm(item):item);
}

function technique(value:unknown,uncertainArm:boolean):CricketTechnique{
 const section=record(value);
 return {observations:reportStrings(section.observations,uncertainArm),evidence:reportStrings(section.evidence,uncertainArm)};
}

export function normalize(value:unknown,duration:number):VideoAnalysisResult{
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid AI response');
 const result=record(value);
 const tactical=record(result.tactics);
 const recommendations=record(result.recommendations);
 const verification=normalizeVerification(result.verification,duration,result);
 const uncertainArm=verification.bowlingHandedness.value==='Cannot reliably determine';
 return {
  videoSummary:reportText(result.videoSummary,uncertainArm),
  events:events(result.events,duration,40,uncertainArm),
  batting:technique(result.batting,uncertainArm),
  bowling:technique(result.bowling,uncertainArm),
  fielding:technique(result.fielding,uncertainArm),
  scoringGaps:reportStrings(result.scoringGaps,uncertainArm),
  tactics:{strategies:reportStrings(tactical.strategies,uncertainArm),effectiveness:reportStrings(tactical.effectiveness,uncertainArm),alternatives:reportStrings(tactical.alternatives,uncertainArm)},
  keyMoments:events(result.keyMoments,duration,20,uncertainArm),
  beginnerExplanation:reportText(result.beginnerExplanation,uncertainArm),
  recommendations:{batting:reportStrings(recommendations.batting,uncertainArm),bowling:reportStrings(recommendations.bowling,uncertainArm),fielding:reportStrings(recommendations.fielding,uncertainArm)},
  limitations:reportStrings(result.limitations,uncertainArm),
  verification
 };
}

/** Require relevant, temporally distributed events before accepting a whole-clip report.
 * This cannot prove AI visual correctness, but it prevents a report about only the
 * first second of a nine-second delivery from being shown as completed analysis.
 */
export function hasUsefulVideoEvidence(report:VideoAnalysisResult,duration:number):boolean{
 const unknown=(v:string)=>['not established','unknown','cannot reliably determine','not visible','unable to determine','unclear','n/a'].some(prefix=>v.trim().toLowerCase().startsWith(prefix));
 const allEvents=[...report.events,...report.keyMoments];
 const genuine=allEvents.filter(e=>e.confidence!=='Low'&&e.evidence.length>=12&&!unknown(e.evidence));
 const observations=report.verification.observations.filter(o=>o.timestamp!==null&&o.confidence!=='Low'&&o.evidence.length>=12);
 const timestamps=[...genuine.map(e=>e.timestamp),...observations.map(o=>o.timestamp!)];
 const hasEarly=timestamps.some(t=>t<=duration*0.38);
 const hasLater=timestamps.some(t=>t>=duration*0.55);
 const actionText=[...genuine.flatMap(e=>[e.title,e.description,e.evidence]),...observations.flatMap(o=>[o.category,o.observation])].join(' ').toLowerCase();
 const words=actionText.split(/[^a-z]+/).filter(Boolean);
 const hasBatting=words.some(w=>['bat','batter','batsman','stroke','shot','defend','defence','defense','contact','drive','pull','cut','hook','leave','block','batting'].includes(w));
 const hasBowling=words.some(w=>['bowl','bowler','bowling','release','delivery','delivers','run','ball'].includes(w));
 const usefulSummary=report.videoSummary.length>=70&&!unknown(report.videoSummary);
 // Short clips need at least two meaningful moments. Longer clips also
 // need actual visual evidence from after the midpoint.
 return usefulSummary&&genuine.length+observations.length>=2&&hasBatting&&hasBowling&&
  (duration<=4||(hasEarly&&hasLater));
}
