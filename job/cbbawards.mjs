/* College basketball national awards and consensus All-America teams (Oct 26 — the owner: "yes" to "I can add All-American teams and the
   national awards"). Read from each award's Wikipedia page and each season's "NCAA Men's Basketball All-Americans" page — but only a page
   — a winner whose own table line cites Sports Reference is left out and logged (the owner's rule; per line since Oct 28, per page before).
   Seasons from 2008–09 on (where our college data starts). Read once a week.

   Pack p2000_cbb-awards { v, t, src: { key: page title }, skipped: [title], rows: [[season, key, name, school]] } — season is the year the
   season ends (2019 = 2018–19). */

const WUA = { headers: { "User-Agent": "mycbbbigboard.com data job (college basketball stats site; contact via the site)" } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SRX = /sports-reference|basketball-reference/i;
export const AWARDS = [["wooden", "John R. Wooden Award"], ["naismith", "Naismith College Player of the Year"], ["appoy", "Associated Press College Basketball Player of the Year"],
  ["oscar", "Oscar Robertson Trophy"], ["nabcpoy", "NABC Player of the Year"], ["nabcdpoy", "NABC Defensive Player of the Year"], ["naisdpoy", "Naismith Defensive Player of the Year"],
  ["frosh", "USBWA National Freshman of the Year"], ["cousy", "Bob Cousy Award"], ["west", "Jerry West Award"], ["erving", "Julius Erving Award"], ["malone", "Karl Malone Award"], ["kareem", "Kareem Abdul-Jabbar Award"]];

async function wiki(title) { for (let a = 0; a < 5; a++) { try { const r = await fetch("https://en.wikipedia.org/w/api.php?action=parse&prop=wikitext&format=json&formatversion=2&redirects=1&page=" + encodeURIComponent(title), WUA); const x = await r.text();
      if (x[0] === "{") { const j = JSON.parse(x); return j.parse ? j.parse.wikitext : null } } catch { } await sleep(6000 * (a + 1)) } return null }

/* the text with every <ref …>…</ref> and <ref … /> taken out */
export function noRefs(s) { let o = "", k = 0; for (;;) { const a = s.indexOf("<ref", k); if (a < 0) { o += s.slice(k); break } o += s.slice(k, a);
    const c = s.indexOf("/>", a), e = s.indexOf("</ref>", a), self = c >= 0 && (e < 0 || c < e) && s.slice(a, c).indexOf(">") < 0; k = self ? c + 2 : e >= 0 ? e + 6 : s.length } return o }

/* one table cell → its plain text: attributes dropped, {{sortname|A|B}} → "A B", [[x|y]] → y, [[x]] → x */
export function cellText(c) { let s = String(c);
  { let d = 0, cut = -1; for (let i = 0; i < s.length; i++) { const t = s.slice(i, i + 2); if (t === "[[" || t === "{{") { d++; i++ } else if (t === "]]" || t === "}}") { d--; i++ } else if (s[i] === "|" && d === 0) cut = i } if (cut >= 0 && /=/.test(s.slice(0, cut))) s = s.slice(cut + 1) }
  s = s.replace(/\{\{\s*sortname\s*\|([^|}]*)\|([^|}]*)(\|[^}]*)?\}\}/gi, "$1 $2").replace(/\{\{\s*(?:sort|sortname)\s*\|[^|}]*\|([^}]*)\}\}/gi, "$1")
    .replace(/\{\{\s*(?:center|nowrap|small|nobold|ubl)\s*\|([^}]*)\}\}/gi, "$1").replace(/\{\{[^}]*\}\}/g, "")
    .replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, "$2").replace(/\[\[([^\]]*)\]\]/g, (m, x) => x.replace(/\s*\((?:basketball|basketball player)[^)]*\)/i, ""))
    .replace(/'''?|<br\s*\/?>|<[^>]+>/g, " ").replace(/[*†‡§#^]+/g, "").replace(/\s+/g, " ").trim().replace(/^\|\s*/, "");   /* Dec 15 (data audit #32): a cell written "||name" left its bar on three Naismith winners ("|Jevon Carter") */
  return s }
/* a cell's link target, for telling a school (…basketball…) from a person */
const linkOf = c => (String(c).match(/\[\[([^\]|]*)/) || [])[1] || "";

/* every table on the page: { caption, heads: [..], rows: [[cell, …], …] } (rowspan'd cells carried down) */
export function tables(w) { const out = []; let i = 0;
  while ((i = w.indexOf("{|", i)) >= 0) { const e = w.indexOf("\n|}", i); if (e < 0) break; const body = w.slice(i, e); i = e + 3;
    const cap = cellText((body.match(/\n\|\+([^\n]*)/) || [])[1] || ""); const parts = body.split(/\n\|-[^\n]*/); const heads = []; const rows = []; let carry = [];
    for (const p of parts) { const lines = p.split("\n").filter(l => /^[|!]/.test(l) && !/^\{\||^\|\+|^\|\}/.test(l)); if (!lines.length) continue;
      const cells = []; for (const l of lines) { const isH = l[0] === "!"; for (const c of l.slice(1).split(isH ? /!!|\|\|/ : /\|\|/)) cells.push({ h: isH, raw: c, span: +((c.match(/rowspan\s*=\s*"?(\d+)/) || [])[1] || 1) }) }
      if (cells.every(c => c.h)) { if (!heads.length) heads.push(...cells.map(c => cellText(c.raw).toLowerCase())); continue }
      /* rowspan: cells still spanning from rows above go in front */
      const row = []; const live = carry.filter(c => c.left > 0); let k = 0; const total = heads.length || cells.length;
      for (let col = 0; col < Math.max(total, cells.length + live.length); col++) { const sp = live.find(c => c.col === col); if (sp) { row.push(sp.raw); sp.left--; continue } const c = cells[k++]; if (!c) break; row.push(c.raw); if (c.span > 1) carry.push({ col, raw: c.raw, left: c.span - 1 }) }
      carry = carry.filter(c => c.left > 0); rows.push(row) }
    const hs = w.slice(0, i - body.length).match(/^==+[^=\n]+==+/gm) || []; out.push({ caption: cap, heads, rows, heading: cellText((hs[hs.length - 1] || "").replace(/=/g, "")) }) }
  return out }

const seasonOf = t => { const m = String(t).match(/(\d{4})\s*[–-]\s*(\d{2,4})/); if (m) return +m[1] + 1; const y = String(t).match(/^\s*(\d{4})\b/); return y ? +y[1] : null };

export async function buildAwards({ getPack, putPack, log = console.log, force = false, nowY }) {
  const old = await getPack("p2000_cbb-awards").catch(() => null);
  /* six days, not seven (Dec 15): the weekly run lands a few minutes either side of the last one, so a full week could skip every other Monday.
     A saved name with a stray bar is read again right away (data audit #32) */
  if (!force && old && old.v === 2 && Date.now() - (old.t || 0) < 6 * 864e5 && !(old.rows || []).some(r => /^\||\{\{/.test(String(r[2])))) return old;
  const rows = [], src = {}, skipped = []; const Y1 = nowY || new Date().getUTCFullYear();
  for (const [key, title] of AWARDS) { const w0 = await wiki(title); await sleep(2500); if (!w0) { skipped.push(title + " (not read)"); continue }
    /* Oct 28 (the owner: "yes" to the per-line check — probe awline: +36 winners, 0 dropped): a page that cites Sports Reference somewhere is
       still read; only a winner whose own table row cites it is left out (and logged) */
    src[key] = title; let n = 0, cut = 0;
    /* the men's Division I table only — these pages also list women's winners and other divisions */
    for (const T of tables(w0)) { let H = T.heads.map(h => cellText(noRefs(h)).toLowerCase()); if (/women|division (ii|iii|2|3)\b|naia|junior|njcaa|two-year|small college|high school|coach|key/i.test(cellText(noRefs(T.heading + " " + T.caption)))) continue;
      /* a table whose header row didn't parse (a caption on the same line): season, player, school, in that order, when the first cell is a season */
      if (!H.length) { if (!T.rows.some(r => seasonOf(cellText(noRefs(r[0] || ""))))) continue; H = ["season", "player", "school"] } const iS = H.findIndex(h => /season|year/.test(h)), iP = H.findIndex(h => /player|winner|recipient|name/.test(h)), iT = H.findIndex(h => /^(school|team|college)/.test(h)); if (iS < 0 || iP < 0) continue;
      for (const r of T.rows) { const y = seasonOf(cellText(noRefs(r[iS] || ""))); if (!y || y < 2009 || y > Y1 + 1) continue; const nm = cellText(noRefs(r[iP] || "")).replace(/\s*\(\d+\)$/, ""); if (!nm || /vacated|not awarded/i.test(nm)) continue;
        if (SRX.test(r.join(" "))) { cut++; skipped.push(`${title}: ${y} ${nm} (that line cites Sports Reference)`); continue }
        const sc = iT >= 0 ? cellText(noRefs(r[iT] || "")) : ""; rows.push([y, key, nm, sc]); n++ } }
    log(`awards: ${title} — ${n} winners since 2008–09${cut ? `, ${cut} left out (their line cites Sports Reference)` : ""}`) }
  /* consensus All-America teams, one page a season */
  for (let y = 2009; y <= Y1; y++) { const title = `${y} NCAA Men's Basketball All-Americans`; const w0 = await wiki(title); await sleep(2500); if (!w0) continue;
    let n = 0;
    for (const T of tables(w0)) { const cap = cellText(noRefs(T.caption)), key = /consensus first team/i.test(cap) ? "aa1" : /consensus second team/i.test(cap) ? "aa2" : null; if (!key) continue;
      const H = T.heads.map(h => cellText(noRefs(h)).toLowerCase()), iP = Math.max(0, H.findIndex(h => /player/.test(h))), iT = H.findIndex(h => /team|school/.test(h));
      for (const r of T.rows) { const nm = cellText(noRefs(r[iP] || "")); if (!nm) continue; if (SRX.test(r.join(" "))) { skipped.push(`${title}: ${nm} (that line cites Sports Reference)`); continue }
        rows.push([y, key, nm, cellText(noRefs(r[iT >= 0 ? iT : r.length - 1] || ""))]); n++ } }
    if (n) src["aa" + y] = title; log(`awards: ${y} consensus All-Americans — ${n}`) }
  if (skipped.length) log(`awards: skipped ${skipped.join("; ")}`);
  const P = { v: 2, t: Date.now(), src, skipped, rows };
  if (rows.length >= 50 || !old) await putPack("p2000_cbb-awards", P); else log(`awards: only ${rows.length} rows — kept the old pack`);
  return P }
