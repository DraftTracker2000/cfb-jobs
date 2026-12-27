/* BB-9: one play of the game files in plain words (Dec 26; the Baseball Checker's seven faults mended). say({ raw, bat, pit, on }) → words. bat, pit: last names; on: [_, on first, second, third] last names or null.
   What isn't written down isn't said: before 1989 the files mostly don't say grounder or fly, and then neither do we ("Smith out, short to first" is what's there). */
const AT = { 1: "the mound", 2: "the plate", 3: "first", 4: "second", 5: "third", 6: "short", 7: "left", 8: "center", 9: "right" }, WHO = { 1: "the pitcher", 2: "the catcher", 3: "first", 4: "second", 5: "third", 6: "short", 7: "left", 8: "center", 9: "right" }, BASE = { 1: "first", 2: "second", 3: "third", H: "home", B: "first" };
const to = d => d ? " to " + AT[d] : "", OUTF = d => d >= 7;
export function parts(raw) { const ev = String(raw).replace(/[#!?]/g, ""), dot = ev.indexOf("."), basic = dot < 0 ? ev : ev.slice(0, dot), adv = dot < 0 ? [] : ev.slice(dot + 1).split(";"), [b, ...m] = basic.split("/"); return { b, m, adv } }
/* the runners' part of a play: SB2, CS3(26), PO1(13), POCS2(134), WP, PB, BK, DI, OA */
function run(b, on) { const L = []; for (const p of b.split(";")) { let q; const nm = i => on[i] || "The runner", wh = t => BASE[t];
    if (q = /^SB([23H])/.exec(p)) L.push(`${nm(q[1] === "H" ? 3 : +q[1] - 1)} steals ${wh(q[1])}`); else if (q = /^(PO)?CS([23H])(.*)/.exec(p)) { const w = nm(q[2] === "H" ? 3 : +q[2] - 1); L.push(/E\d/.test(q[3]) ? `${w} safe at ${wh(q[2])} on an error` : q[1] ? `${w} picked off and caught at ${wh(q[2])}` : `${w} caught stealing ${wh(q[2])}`) }
    else if (q = /^PO([123])(.*)/.exec(p)) L.push(/E\d/.test(q[2]) ? `Error on a throw to ${wh(q[1])}` : `${nm(+q[1])} picked off ${wh(q[1])}`); else if (/^WP/.test(p)) L.push("Wild pitch"); else if (/^PB/.test(p)) L.push("Passed ball"); else if (/^BK/.test(p)) L.push("Balk"); else if (/^DI/.test(p)) L.push(on[1] || on[2] ? `${on[1] || on[2]} takes a base, nobody covering` : "A runner takes a base"); else if (/^OA/.test(p)) L.push("Runner goes"); else if (/^E\d/.test(p)) L.push("Error") }
  return L.join(", ") }
/* 99 in the files: nobody knows who made the play, so no field is named (17,801 plays, nearly all before 1950) */
const gone = adv => { const a = adv.find(a => /^BX/.test(a)); return a && !/\(\d*E\d/.test(a) ? `, then out at ${BASE[a[2]]}` : "" };
const other = (adv, on, had) => { const a = adv.find(a => /^[123]X/.test(a) && !/\(\d*E\d/.test(a)); return a && !had ? `; ${on[+a[0]] || "a runner"} out at ${BASE[a[2]]}` : "" };
/* three outs always say so, whatever else the play was */
export const say = q => { const t = words(q); return t && !/triple play/.test(t) && /\/TP\b/.test(q.raw) ? t + ", triple play" : t };
function words({ raw, bat, on = [], runs = 0 }) { const { b, m, adv } = parts(raw), N = bat, has = r => m.some(x => r.test(x)), batAdv = adv.find(a => /^B[-X]/.test(a)) || "", safeB = /^B-/.test(batAdv) || /^BX.*\(\d*E\d/.test(batAdv); let q;
  if (/^K/.test(b)) { const x = b.includes("+") ? run(b.slice(b.indexOf("+") + 1), on) : ""; const why = /\+WP/.test(b) ? "a wild pitch" : /\+PB/.test(b) ? "a passed ball" : has(/^E\d|TH/) || /E\d/.test(batAdv) ? "an error" : "the third strike"; if (safeB) return `${N} strikes out, safe on ${why}`; return `${N} strikes out${x ? "; " + (/^(Wild|Passed|Balk|Error)/.test(x) ? x.toLowerCase() : x) : ""}${other(adv, on)}` }
  if (/^IW?(\+|$)/.test(b) || /^W(\+|$)/.test(b)) { const x = b.includes("+") ? run(b.slice(b.indexOf("+") + 1), on) : ""; return `${N} ${b[0] === "I" ? "walked on purpose" : "walks"}${x ? "; " + (/^(Wild|Passed|Balk|Error)/.test(x) ? x.toLowerCase() : x) : ""}${gone(adv)}` }
  if (/^HP/.test(b)) return `${N} hit by a pitch`; if (/^C$|^C\/|^C(?!S)/.test(b)) return `${N} to first, interference`; if (/^FLE/.test(b)) return `${N}'s foul ball dropped, still up`; if (/^(SB|CS|PO|WP|PB|BK|DI|OA)/.test(b)) return run(b, on) + other(adv, on);
  if (/^(HR|H)(\d|$)/.test(b)) { const kind = runs === 4 ? "grand slam" : runs === 3 ? "3-run homer" : runs === 2 ? "2-run homer" : ""; return has(/IPHR|^IP/) ? `${N}, ${kind ? kind.replace("homer", "inside-the-park homer") : "inside-the-park homer"}` : kind ? `${N}, ${kind}` : `${N} homers` }
  if (/^DGR/.test(b)) return `${N}, ground-rule double${gone(adv)}`;
  if (q = /^([SDT])(\d*)/.exec(b)) { const f = q[2] ? +[...q[2]].at(-1) : 0, d = q[1] === "S" ? f : OUTF(f) ? f : 0; return `${N} ${{ S: "singles", D: "doubles", T: "triples" }[q[1]]}${d ? to(d) : ""}${gone(adv)}` }
  if (q = /^FC(\d)?/.exec(b)) return `${N} safe, a fielder's choice${gone(adv)}${other(adv, on)}`; if (/^E(\d)/.test(b)) return `${N} safe on an error by ${WHO[b[1]]}${gone(adv)}`;
  if (/^\d/.test(b)) { if (/^\d*E\d/.test(b) && !/\(/.test(b)) return `${N} safe on an error by ${WHO[/E(\d)/.exec(b)[1]]}${gone(adv)}`;
    const kind = (() => { for (const x of m) { const z = /^(BG|BP|BL|G|F|L|P)(\d|[+-]|$)/.exec(x); if (z) return z[1] } return "" })(), bunt = kind[0] === "B" || has(/^SH/), k = kind.at(-1) || "", outs = [...b.matchAll(/\(([B123])\)/g)].map(x => x[1]), tail = !/\)$/.test(b), first = /^99/.test(b) ? 0 : +b[0], field = b.replace(/\(.*?\)/g, ""), fly = /^[FLP]$/.test(k) || has(/^(SF|FDP|LDP|LTP|FL|IF)/) || OUTF(first) && !has(/^G[DT]P/), tp = has(/TP$/) || outs.length + (tail && !safeB ? 1 : 0) >= 3, dp = !has(/^NDP$/) && has(/DP$/) || outs.length + (tail && !safeB ? 1 : 0) >= 2;
    const flyW = k === "L" || has(/^L[DT]P/) ? "lines out" : k === "P" || kind === "BP" ? "pops up" : has(/^FL/) ? "fouls out" : k === "F" || OUTF(first) && !has(/^G[DT]P/) || has(/^(SF|FDP)/) ? "flies out" : "";
    if (tp) return `${N} ${flyW ? flyW + " into" : k === "G" || !k ? "into" : "into"} a triple play`;
    if (dp) return `${N} ${flyW ? `${flyW}${to(first)}, double play` : k === "G" ? "grounds into a double play" : "into a double play"}`;
    if (has(/^SF/)) return `${N}, sacrifice fly${to(first)}${other(adv, on)}`; if (has(/^SH/) && !outs.length) return `${N}, sacrifice bunt`;
    if (outs.length && !outs.includes("B") && /\)$/.test(b)) { const o = outs[0], at = { 1: "second", 2: "third", 3: "home" }[o]; return `${N} safe at first, ${on[+o] || "the runner"} forced at ${at}${gone(adv)}${other(adv, on)}` }
    if (bunt) return `${N} bunts, ${k === "P" || flyW === "pops up" ? "popped up" : flyW ? "caught" : "out at first"}`;
    if (safeB && !/^BX/.test(batAdv)) return `${N} safe at first`;
    if (flyW) return `${N} ${flyW === "fouls out" || !has(/^FL/) ? flyW : flyW === "lines out" ? "lines out foul" : flyW === "pops up" ? "pops up foul" : "flies out foul"}${first === 2 && flyW !== "lines out" ? " to the catcher" : to(first)}${other(adv, on)}`;
    if (k === "G" || first && field.length > 1) return `${N} grounds out${to(first)}${other(adv, on)}`;
    return (!first ? `${N} out` : first === 3 ? `${N} out at first` : first === 2 ? `${N} out in front of the plate` : `${N} out to ${AT[first]}`) + other(adv, on) }
  return "" }
