/* The NFL win chance, the game page's own curve (wpZ and NWP_W in public/index.html, word for word; tests/run.mjs holds the two together), for the season's win probability added.
   The curve's own numbers aren't here: this file is public. The run asks the site for them (GET /api/job/nflwp, data/nfl-wp-weights.json) and hands them in; without them it keeps last time's column. "Keep them private" (Dec 23)
   docs/research/win-chance-dec23/ (the curve) and wpa-dec23/ (the season totals, before and after) */
function wpZ(W,m,secLeft,spread,ytg,down,dist,home,x){let lo=0,hi=1;for(let q=0;q<10;q++){lo=Math.max(lo,wpZ1(W,m-q,secLeft,spread,ytg,down,dist,home,x));hi=Math.min(hi,wpZ1(W,m+q,secLeft,spread,ytg,down,dist,home,x))}return (lo+hi)/2}   /* a point more is never worth less: halfway between the best of the margins up to 9 below and the worst of those up to 9 above */
function wpZ1(W,m,secLeft,spread,ytg,down,dist,home,x){x=x||{};const s=Math.max(0,secLeft),t=s/3600,R=Math.sqrt(t+0.02),sq=(100-ytg)/100,l=Math.max(0,360-s)/360,dn=Math.min(4,Math.max(1,+down||1)),h1=s>=1800,k=h1?x.k||0:0,tp=x.tp==null?1.5:x.tp,td=x.td==null?1.5:x.td,
  c=m>=9?0:m>=4?1:m>=1?2:m===0?3:m>-4?4:m>-9?5:6,f=[1,m/7,m/7/R,spread/7*t,sq,dn>=3?1:0,Math.min(dist||10,20)/10,home?1:0,t,k,k/R,sq/R,l*m/7];
 let z=0;f.forEach((v,j)=>{z+=W[j]*v});z+=l*(W[13+3*c]+W[14+3*c]*sq+W[15+3*c]*(dn-1));
 if(c>2&&c<6){const u=Math.max(0,30-s)/30;z+=u*(W[28+2*c]+W[29+2*c]*(c===3?Math.max(0,60-ytg)/60-sq:sq))}
 if(W.length>40){z+=(tp-td)*W[h1?40:41];   /* ahead by 1 to 8 with the ball: the clock left once it has run what it can, 40 s a down beyond the other side's timeouts and 6 s a play. Tied or behind: the timeouts, fading out over the last minute */
  if(c===1||c===2){const e=Math.max(0,s-40*Math.max(0,4-dn-td)-6*(4-dn));z+=l*(e<=0?W[42]:W[43]*Math.min(e/120,1.5))}else if(c>2){const j=c===3?44:46,g=Math.min(1,s/60);z+=l*g*(W[j]*(tp-1.5)+W[j+1]*(td-1.5))}}
 return 1/(1+Math.exp(-z))}
/* each snap's chance for the team with the ball. x: { m, sec, sp, ytg, dn, ds, home, q, k, tp, td } — k: 1 when it gets the 2nd-half kickoff, -1 when the other side does; tp, td: timeouts left, its own and theirs. Overtime as the page has it: 10 minutes left, 3 to 97% */
export const wpNfl = (W, x) => { const w = wpZ(W, x.m, x.q > 4 ? 600 : x.sec, x.sp, x.ytg, x.dn, x.ds, x.home, x); return x.q > 4 ? Math.min(.97, Math.max(.03, w)) : w };
/* the curve as the site hands it over: 48 numbers, or nothing */
export const wpCurve = r => r && Array.isArray(r.w) && r.w.length === 48 && r.w.every(Number.isFinite) ? r.w : null;
/* no curve this run: every man keeps the win probability added he had in the last saved file */
export const wpKeep = (B, O) => { let n = 0; for (const M of ["pass", "rush", "rec", "df"]) for (const id in (B && B[M]) || {}) { const o = O && O[M] && O[M][id]; if (o && o.wpa) { B[M][id].wpa = o.wpa; n++ } } return n };
