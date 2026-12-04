import {parseCards,localCards,fieldCheck,moves,type Context} from '../../../lib/tactical-cards';
type GeminiModel = {name?:string; supportedGenerationMethods?:string[]};
type GeminiPart={text?:string;thought?:boolean};
type GeminiResponse={candidates?:{content?:{parts?:GeminiPart[]} }[]};
const base = 'https://generativelanguage.googleapis.com/v1beta';
let cached: {key:string; names:string[]; expires:number} | undefined;
async function models(key:string):Promise<string[]> {
 if(cached?.key===key && cached.expires>Date.now()) return cached.names;
 const names:string[]=[]; let page='';
 do {
  const r=await fetch(`${base}/models?pageSize=100${page?'&pageToken='+encodeURIComponent(page):''}`,{headers:{'x-goog-api-key':key},cache:'no-store',signal:AbortSignal.timeout(15000)});
  if(!r.ok) throw new Error(`Gemini model discovery failed (${r.status}). Check API key and project access.`);
    const d=await r.json() as {models?:GeminiModel[];nextPageToken?:string};
    names.push(...(d.models||[]).filter(m=>typeof m.name==='string'&&m.supportedGenerationMethods?.includes('generateContent')).map(m=>m.name!.replace(/^models\//,'')));
  page=d.nextPageToken||'';
 }while(page);
 const usable=names.filter(n=>/^gemini-/.test(n)&&!/image|audio|tts|embedding|live|robotics|computer-use|deep-research|experimental/i.test(n));
 usable.sort((a,b)=>rank(b)-rank(a)||b.localeCompare(a,undefined,{numeric:true}));
 cached={key,names:usable,expires:Date.now()+300000}; return usable;
}
function rank(n:string){return (/flash/i.test(n)?100:0)-(/preview|exp/i.test(n)?30:0)-(/lite/i.test(n)?5:0);}
type Result={analysis:string;model:string;source:string;notice?:string};
const results=new Map<string,{value:Result;until:number}>();
let geminiBlocked=0,groqBlocked=0;
function fallback(c:Context):Result {return {source:'rules',model:'Local tactical engine',notice:'Cloud AI unavailable or invalid response. Showing rule-based analysis.',analysis:JSON.stringify(localCards(c))};}
export async function POST(req:Request){
 let c:Context;try{const raw=await req.text();if(raw.length>30000)return Response.json({error:'Context too large'},{status:413});const parsed:unknown=JSON.parse(raw);c=parsed as Context;}catch{return Response.json({error:'Invalid JSON'},{status:400});}
 if(!c?.latest?.tactical||!Array.isArray(c.recent)||!Array.isArray(c.latest.tactical.before)||!Array.isArray(c.latest.tactical.after)||!Number.isInteger(c.latest.balls)||c.latest.balls<0||c.latest.balls>300)return Response.json({error:'Invalid match context'},{status:400});
 const id=JSON.stringify(c);const old=results.get(id);if(old&&old.until>Date.now())return Response.json(old.value);
 function done(value:Result){if(results.size>=100)results.delete(results.keys().next().value!);results.set(id,{value,until:Date.now()+(value.source==='rules'?30000:3600000)});return Response.json(value);}
 const prompt=`You are a cricket analyst. Return ONLY JSON with four string keys: reason, bowling, counter, risk. Each maximum 35 words and 320 characters. Explain hypothetical reasoning based only on simulated evidence. Never claim actual captain instructions or invented player tendencies. Do not recommend any field movement beyond the supplied validated proposal; if none, explain retaining the field. Bowling advice must be conditional on next striker and field. If finished, no next-ball advice. Context: ${id}. Validated proposal: ${JSON.stringify(moves(c))}. Simplified field check: ${fieldCheck(c)}.`;
 const key=process.env.GEMINI_API_KEY?.trim();
 if(key&&Date.now()>=geminiBlocked){try{
 const available=await models(key);const preferred=(process.env.GEMINI_MODEL||'auto').replace(/^models\//,'').trim();
 const candidates=[...new Set([...(available.includes(preferred)?[preferred]:[]),...available])].slice(0,3);
 for(const model of candidates){const r=await fetch(`${base}/models/${encodeURIComponent(model)}:generateContent`,{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key},body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{temperature:0.3,maxOutputTokens:2048}}),signal:AbortSignal.timeout(12000),cache:'no-store'});
 if(r.status===404)continue;if(!r.ok){geminiBlocked=Date.now()+60000;break;}const d=await r.json() as GeminiResponse;const analysis=d.candidates?.[0]?.content?.parts?.filter(part=>!part.thought).map(part=>part.text||'').join('\n').trim();if(analysis&&parseCards(analysis))return done({analysis:JSON.stringify(parseCards(analysis)),model,source:'gemini'});}
 }catch{geminiBlocked=Date.now()+60000;}}
 const groq=process.env.GROQ_API_KEY?.trim();if(groq&&Date.now()>=groqBlocked){try{const model=process.env.GROQ_MODEL||'openai/gpt-oss-120b';const r=await fetch('https://api.groq.com/openai/v1/chat/completions',{method:'POST',headers:{Authorization:`Bearer ${groq}`,'Content-Type':'application/json'},body:JSON.stringify({model,messages:[{role:'user',content:prompt}],temperature:0.3,max_tokens:1800}),signal:AbortSignal.timeout(12000),cache:'no-store'});if(r.ok){const d=await r.json();const analysis=d.choices?.[0]?.message?.content?.trim();if(analysis&&parseCards(analysis))return done({analysis:JSON.stringify(parseCards(analysis)),model,source:'groq'});}groqBlocked=Date.now()+60000;}catch{groqBlocked=Date.now()+60000;}}
 return done(fallback(c));
}
