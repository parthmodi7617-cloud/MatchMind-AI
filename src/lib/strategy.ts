import type {Format} from './formats';
import {positions,validField,type Field,type Position} from './tactics';
export const choices=Object.keys(positions) as Position[];
export const label=(p:string)=>p.replace(/([a-z])([A-Z])/g,'$1 $2');
export const plans=['Attack off stump','Protect leg side','Change pace','Maintain current plan'] as const;
export function legal(f:Field,b:number,format:Format='T20',cap=120){return Array.isArray(f)&&f.every(p=>choices.includes(p))&&Number.isInteger(b)&&b>=0&&b<cap&&validField(f,b,format);}
export function scenario(target:number,runs:number,balls:number,wickets:number,delta:number,cap=120){const remaining=Math.max(0,target-runs-delta),left=cap-1-balls;return {remaining,left,rate:left>0?(remaining*6/left).toFixed(2):'—',result:remaining===0?'Chase won':left===0||wickets===10?'Chase ended':'Chase continues'};}
export function compare(field:Field,reference:Field,plan:string,zone:string){const deep=zone==='Cover'?'DeepCover':zone==='Midwicket'?'DeepMidwicket':null;return {coverage:deep?(field.includes(deep as Position)?`Your field protects ${label(deep)}; singles may be easier.`:`Your field lacks ${label(deep)}; a repeat boundary may be harder to stop.`):'No scoring direction is established by this delivery.',difference:field.filter(p=>!reference.includes(p)).map(label).join(', ')||'Same occupied positions as engine proposal.',plan:`Your plan: ${plan}. Its effectiveness depends on execution and the next striker.`};}
