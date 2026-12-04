export const levels=['Beginner','Intermediate','Expert'] as const;
export type Level=typeof levels[number];
export const lessons=[
 {title:'Powerplay',question:'Why can only two fielders stay outside the circle during the powerplay?',answer:'In a standard uninterrupted T20, only two fielders may be outside the circle in the first six overs. This encourages attacking batting. After that, up to five may be outside, subject to other playing conditions.'},
 {title:'Deep cover',question:'Why move cover to deep cover?',answer:'Deep cover protects the off-side boundary against drives. Moving cover deeper can concede easy singles, so the captain must balance boundary protection and pressure.'},
 {title:'Slip',question:'Why does a captain keep a slip?',answer:'Slip stands behind the batter on the off side to catch edges. It is an attacking position that leaves less protection elsewhere.'},
 {title:'Free hit',question:'What is a free hit?',answer:'In standard T20 playing conditions, a no-ball is followed by a free hit. The batter cannot be dismissed by most usual methods, but run out and certain other dismissals remain possible.'},
 {title:'Run rate',question:'What is required run rate?',answer:'Required run rate is runs still needed divided by remaining legal balls, multiplied by six. It measures the scoring pace needed to reach the target.'},
 {title:'Yorker',question:'Why bowl a yorker at the death?',answer:'A yorker lands near the batter’s feet or base of the stumps, making a full swing difficult. Missing the length can produce a hittable full toss or half-volley.'}
];
export const suggestions=['Why might the captain change the field now?','What should the bowler try next?','Explain the last ball in simple terms.'];
