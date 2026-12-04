import type {Format} from './formats';
import {positions,validField,type Field} from './tactics';
import type {Match} from './cricket-engine';
export type Context={format:Format;cap:number;target:number;latest:Match['events'][number];recent:Match['events'];ballsRemaining:number;wicketsRemaining:number;finished:boolean};
export type Cards={reason:string;bowling:string;counter:string;risk:string};
export function fieldCheck(c:Context){const t=c.latest.tactical;const known=(f:Field)=>Array.isArray(f)&&f.every(p=>Object.prototype.hasOwnProperty.call(positions,p));return known(t.before)&&known(t.after)&&validField(t.after,c.latest.balls,c.format);}
export function moves(c:Context){return c.finished||!fieldCheck(c)?[]:c.latest.tactical.before.flatMap((p,i)=>p===c.latest.tactical.after[i]?[]:[{from:p,to:c.latest.tactical.after[i]}]);}
export function parseCards(raw:string):Cards|null{try{const d=JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''));const keys=['reason','bowling','counter','risk'] as const;if(!keys.every(k=>typeof d[k]==='string'&&d[k].trim().length>0&&d[k].length<=320))return null;return Object.fromEntries(keys.map(k=>[k,d[k].replace(/\*\*/g,'').trim()])) as Cards;}catch{return null;}}
export function localCards(c:Context):Cards{const t=c.latest.tactical;return {reason:t.reason,bowling:c.finished?'No next delivery.':t.plan,counter:c.finished?'Not applicable.':moves(c).length?'Look for singles in the space vacated by the moved fielder.':'Look for gaps or rotate strike if available.',risk:t.tradeoff};}
