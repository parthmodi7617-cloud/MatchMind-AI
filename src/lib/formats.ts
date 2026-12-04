export type Format='T20'|'ODI'|'Test'|'T10';
export const limit=(f:Format,b:number)=>f==='Test'?9:f==='ODI'?(b<60?2:b<240?4:5):b<(f==='T10'?18:36)?2:5;
export const phase=(f:Format,b:number)=>f==='Test'?'Test session':b<(f==='ODI'?60:f==='T10'?18:36)?'Powerplay':b<(f==='ODI'?240:f==='T10'?42:90)?'Middle overs':'Death overs';
export const demos=[{id:'ipl',format:'T20',a:'MI',b:'CSK',competition:'IPL',target:193,cap:120},{id:'odi',format:'ODI',a:'India',b:'Australia',competition:'International ODI',target:281,cap:300},{id:'test',format:'Test',a:'England',b:'New Zealand',competition:'Test fourth-innings session demo',target:245,cap:180},{id:'t20i',format:'T20',a:'South Africa',b:'Pakistan',competition:'International T20',target:175,cap:120},{id:'women',format:'ODI',a:'India Women',b:'England Women',competition:'Women’s ODI',target:251,cap:300},{id:'t10',format:'T10',a:'Team A',b:'Team B',competition:'T10 exhibition',target:105,cap:60}] as const;
export type Demo=typeof demos[number];
