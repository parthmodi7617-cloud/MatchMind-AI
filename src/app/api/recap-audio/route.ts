export const runtime = 'nodejs';
export const maxDuration = 60;
export async function POST(request: Request) {
 try {
  const raw = await request.text();
  if (raw.length > 10000) return Response.json({error:'Request too large'},{status:413});
  const {text,language} = JSON.parse(raw);
  if(typeof text !== 'string' || !text.trim() || text.length > 1800 || !['English','Hindi','Hinglish'].includes(language)) return Response.json({error:'Invalid recap'},{status:400});
  const key = process.env.GEMINI_API_KEY;
  if(!key) return Response.json({error:'Audio provider not configured'},{status:503});
  const model = process.env.GEMINI_TTS_MODEL || 'gemini-2.5-flash-preview-tts';
  const upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key},signal:AbortSignal.timeout(45000),body:JSON.stringify({contents:[{parts:[{text:`Read the following cricket recap naturally in ${language}, without adding or changing words.\n${text}`}]}],generationConfig:{responseModalities:['AUDIO'],speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName:'Kore'}}}}})});
  if(!upstream.ok) return Response.json({error:'Audio provider unavailable'},{status:503});
  const data = await upstream.json();
  const audio = data.candidates?.[0]?.content?.parts?.find((p:{inlineData?:{data?:string}})=>p.inlineData?.data)?.inlineData;
  if(!audio?.data) return Response.json({error:'No audio returned'},{status:502});
  const pcm = Buffer.from(audio.data,'base64');
  if(!pcm.length || pcm.length%2 || pcm.length>12000000) return Response.json({error:'Invalid audio'},{status:502});
  const rate = Number(/rate=(\d+)/i.exec(audio.mimeType || '')?.[1] || 24000);
  const wav = Buffer.alloc(44+pcm.length);
  wav.write('RIFF',0); wav.writeUInt32LE(36+pcm.length,4); wav.write('WAVEfmt ',8); wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22); wav.writeUInt32LE(rate,24); wav.writeUInt32LE(rate*2,28); wav.writeUInt16LE(2,32); wav.writeUInt16LE(16,34); wav.write('data',36); wav.writeUInt32LE(pcm.length,40); pcm.copy(wav,44);
  return new Response(new Uint8Array(wav),{headers:{'Content-Type':'audio/wav','Cache-Control':'no-store'}});
 } catch {return Response.json({error:'Unable to generate audio'},{status:503});}
}
