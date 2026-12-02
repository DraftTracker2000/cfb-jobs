/* The full site map (Dec 2 — the owner, 12:21 pm: "a site table of contents/category book of everything we have displayed, every single data
   point and where it is"; 3:56 pm, on the first pass that listed section titles only: "was that what i asked for? be honest"). This reads INSIDE
   every box: for every menu page and sub-view on both boards, and for several examples of every profile kind with every tab opened, each
   section's title, its tiles, every table's column headers and row labels (first 60 rows), card titles, toggles and the short lines under it.
   Look-only (?ro=1 · signed in as the data job, the way the weekly crawl is). Examples are picked from the links the pages themselves show
   (first, a third of the way and two thirds of the way down each kind's list), so stars, middle names and backups all get opened.
   Output: printed into the run log in parts ("[sitemap] part i/N {json}") — tools/sitemap/pull.mjs puts them back together. MODE=sitemap. */
import { crawlOpen } from "./crawl.mjs";

/* runs inside the page: settle, read every section, open profiles tab by tab */
const MAPPER = async (SPORT) => {
  const w = ms => new Promise(r => setTimeout(r, ms)), T = s => String(s || "").replace(/\s+/g, " ").replace(/\s*\bi$/, "").trim(), vis = e => e && e.getClientRects().length > 0;
  const settle = async (root, max = 16000) => { const t0 = Date.now(); let last = -1, same = 0; await w(1200);
    while (Date.now() - t0 < max) { const r = root(); const busy = r ? [...r.querySelectorAll(".load")].some(vis) || /Loading/.test((r.innerText || "").slice(0, 4000)) : true; const len = r ? r.innerHTML.length : 0;
      if (!busy && len === last) { if (++same >= 2) break } else same = 0; last = len; await w(700) } };
  const pick = el => { const o = {}; const h = el.querySelector(".sect,h2,h3,.cath,.lgh,.secth"); o.h = h ? T(h.innerText).slice(0, 90) : "";
    o.tiles = [...el.querySelectorAll(".ptile,.dtile,.pcard,.tile")].filter(vis).map(t => { const s = t.querySelector("span,.k"); return T(s ? s.innerText : t.innerText).slice(0, 60) }).filter(Boolean);
    o.tables = [...el.querySelectorAll("table")].filter(vis).map(tb => { const th = [...tb.querySelectorAll("thead th")].map(x => T(x.innerText).slice(0, 40)).filter(Boolean), rows = [...tb.querySelectorAll("tbody tr")];
      return { th, n: rows.length, rows: rows.slice(0, 60).map(r => { const c = r.querySelector("td,th"); return c ? T(c.innerText).slice(0, 60) : "" }).filter(Boolean) } });
    o.cards = [...el.querySelectorAll(".wkc>b:first-child,.angh,.cath,.lgh,h3,h4,.crl,.dtl")].filter(vis).map(x => T(x.innerText).slice(0, 80)).filter(Boolean);
    o.btns = [...el.querySelectorAll(".seg button,.tog button,.vz button,button.chip,select")].filter(vis).map(b => b.tagName === "SELECT" ? "▾ " + [...b.options].slice(0, 12).map(x => T(x.text)).join(" / ") : T(b.innerText).slice(0, 30)).filter(Boolean);
    o.lines = [...el.querySelectorAll(".sub,.note,p")].filter(vis).map(x => T(x.innerText).slice(0, 160)).filter(Boolean).slice(0, 15);
    return o };
  const ex = root => { if (!root) return []; let S = [...root.querySelectorAll(".psec")].filter(vis).filter(s => !(s.parentElement && s.parentElement.closest(".psec")));
    if (!S.length) S = [root]; return S.map(pick) };
  /* menu pages (second pass, Dec 2): most have no .psec boxes, so the page is cut at its headings — every tile, table, card and toggle belongs to
     the heading before it in page order; the feedback box is left out */
  const HSEL = ".sect,h2,h3,.lgh,.cath,.secth", ISEL = ".ptile,.dtile,.pcard,.tile,table,.wkc>b:first-child,.angh,h4,.crl,.dtl,.seg button,.tog button,.vz button,button.chip,select";
  /* menu pages, third pass (Dec 2): read every visible piece of text on the page in order — a short bold or capitalized line starts a new
     section, everything under it (labels, column names, numbers' labels) belongs to it. Catches what lives outside boxes and tables. */
  const exText = () => { const root = document.body, out = []; let cur = { h: "(top of page)", tiles: [], tables: [], cards: [], btns: [], lines: [], txt: [] }, seen = new Set();
    const skipEl = e => !!e.closest("script,style,noscript,template,nav,#n2nav,#n2bb,#vseg,header,#md,#ov,#fb,#fbBox,.fbw,.toast,#qdrop,#sdrop");
    const isHead = e => { if (!e || !e.getClientRects().length) return false; const t = T(e.innerText); if (!t || t.length > 60 || e.children.length > 3) return false;
      const cs = getComputedStyle(e); return (+cs.fontWeight >= 600 && (cs.textTransform === "uppercase" || parseFloat(cs.fontSize) >= 15)) || /^H[1-4]$/.test(e.tagName) };
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n, lastHead = null;
    while ((n = w.nextNode())) { const e = n.parentElement; if (!e || skipEl(e) || !e.getClientRects().length) continue; const t = T(n.textContent); if (!t || t.length > 70) continue;
      const hEl = e.closest("h1,h2,h3,h4,.sect,.lgh,.cath,.secth,.awhd,.angh,b,strong,div,span"); if (hEl !== lastHead && isHead(hEl) && T(hEl.innerText) === t) { lastHead = hEl; if (cur.txt.length || cur.h !== "(top of page)") out.push(cur); cur = { h: t, tiles: [], tables: [], cards: [], btns: [], lines: [], txt: [] }; seen = new Set(); continue }
      if (/^[\d.,:%+−–\-#$()/ ]+$/.test(t) || seen.has(t)) continue; seen.add(t); if (cur.txt.length < 120) cur.txt.push(t) }
    out.push(cur); return out.filter(x => x.txt.length || x.h !== "(top of page)").slice(0, 80) };
  const exPage = root => { if (!root) return []; const skip = e => !!(e.closest("#fb,#fbBox,.fbw,.fbbox,[data-fb],#vseg,#n2nav,#n2bb,nav") || /^send feedback$/i.test(T(e.innerText)));
    const H = [...root.querySelectorAll(HSEL)].filter(e => vis(e) && !skip(e) && T(e.innerText)), I = [...root.querySelectorAll(ISEL)].filter(e => vis(e) && !skip(e));
    const all = [...H.map(e => [e, 1]), ...I.map(e => [e, 0])].sort((a, b) => a[0] === b[0] ? 0 : a[0].compareDocumentPosition(b[0]) & 4 ? -1 : 1);
    const out = []; let cur = { h: "(top of page)", tiles: [], tables: [], cards: [], btns: [], lines: [] };
    for (const [e, isH] of all) { if (isH) { if (cur.tiles.length || cur.tables.length || cur.cards.length || cur.btns.length || cur.h !== "(top of page)") out.push(cur); cur = { h: T(e.innerText).slice(0, 90), tiles: [], tables: [], cards: [], btns: [], lines: [] }; continue }
      if (e.closest("table") && e.tagName !== "TABLE") continue;
      if (e.matches(".ptile,.dtile,.pcard,.tile")) { const sp = e.querySelector("span,.k"); const t = T(sp ? sp.innerText : e.innerText).slice(0, 60); if (t) cur.tiles.push(t) }
      else if (e.tagName === "TABLE") { const th = [...e.querySelectorAll("thead th")].map(x => T(x.innerText).slice(0, 40)).filter(Boolean), rows = [...e.querySelectorAll("tbody tr")];
        cur.tables.push({ th, n: rows.length, rows: rows.slice(0, 60).map(r => { const c = r.querySelector("td,th"); return c ? T(c.innerText).slice(0, 60) : "" }).filter(Boolean) }) }
      else if (e.tagName === "SELECT") cur.btns.push("▾ " + [...e.options].slice(0, 12).map(x => T(x.text)).join(" / "));
      else if (e.tagName === "BUTTON") { const t = T(e.innerText).slice(0, 30); if (t) cur.btns.push(t) }
      else { const t = T(e.innerText).slice(0, 80); if (t) cur.cards.push(t) } }
    out.push(cur); return out.filter(x => x.tiles.length || x.tables.length || x.cards.length || x.btns.length || x.h !== "(top of page)") };
  const out = [], links = {};
  const harvest = () => { for (const [k, sel, f] of [["colP", "[data-p]", e => e.dataset.p], ["colD", "[data-dfn]", e => (e.dataset.dfi || "") + "|" + e.dataset.dfn], ["colCo", "[data-co]", e => e.dataset.co],
      ["nflO", "[data-ngs]", e => e.dataset.ngs], ["nflD", "[data-ndf]", e => e.dataset.ndf], ["nflCo", "[data-nco]", e => e.dataset.nco]]) for (const e of document.querySelectorAll(sel)) { const v = f(e); if (v) (links[k] = links[k] || new Set()).add(v) } };
  const panel = () => document.getElementById("panel") || document.querySelector("main") || document.body, md = () => { const m = document.getElementById("md"); return vis(m) ? m : null };
  /* menu pages: NAV + each page's sub-view row */
  const clean = t => String(t || "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").trim();
  for (const lg of ["col", "pro"]) { const L = (typeof NAV !== "undefined" && NAV[lg]) || {};
    for (const sec of ["HOME", ...Object.keys(L)]) for (const [c, lab] of sec === "HOME" ? [[null, "Home"]] : (L[sec] || [])) {
      const nm = `${lg === "pro" ? "Pros" : "College"} · ${sec[0] + sec.slice(1).toLowerCase()} → ${clean(lab)}`;
      try { if (window.closeP) closeP() } catch (e) { } try { sec === "HOME" ? navGo(lg, "HOME") : navGo(lg, sec, c) } catch (e) { out.push({ kind: "page", name: nm, err: String(e.message || e).slice(0, 120) }); continue }
      await settle(panel); harvest(); await w(1500); out.push({ kind: "page", name: nm, secs: exPage(panel()), text: exText() });
      const subEls = () => [...document.querySelectorAll("#vseg button")].filter(vis), subs = subEls().map(b => T(b.textContent)).filter(t => t && !/run again|↻|🔍|🔔|👤|🧰/i.test(t)).slice(0, 16);
      const sib = new Set((L[sec] || []).map(x => T(clean(x[1])))); for (const sn of subs.slice(1).filter(x => !sib.has(x))) {   /* (second pass) a row of the section's own pages is not a sub-view */
         const B = subEls().find(b => T(b.textContent) === sn); if (!B) continue; B.click(); await settle(panel); harvest(); await w(1500); out.push({ kind: "page", name: `${nm} → ${sn}`, secs: exPage(panel()), text: exText() }) } } }
  /* profiles: every tab */
  const prof = async (name, open) => { try { if (window.closeP) closeP() } catch (e) { } try { await open() } catch (e) { out.push({ kind: "profile", name, err: String(e.message || e).slice(0, 120) }); return }
    await settle(md, 20000); const m = md(); if (!m) { out.push({ kind: "profile", name, err: "didn't open" }); return }
    const tabs = [...m.querySelectorAll(".ptabs button,#ptabs button")].filter(vis).map(b => T(b.innerText)), head = T((m.querySelector("h2") || {}).innerText || "").slice(0, 80);
    const hero = [...m.querySelectorAll(".phero .ptile,.phero-tiles .ptile,.phero-sub")].filter(vis).map(x => T(x.innerText).slice(0, 80));
    if (!tabs.length) { out.push({ kind: "profile", name, head, hero, tab: "", secs: ex(m) }); return }
    for (const tn of tabs) { const B = [...m.querySelectorAll(".ptabs button,#ptabs button")].find(b => T(b.innerText) === tn); if (!B) continue; B.click(); await settle(md, 14000); out.push({ kind: "profile", name, head, hero, tab: tn, secs: ex(md()) }) } };
  const sample = (set, n = 3) => { const a = [...(set || [])]; if (!a.length) return []; const idx = [...new Set([0, Math.floor(a.length / 3), Math.floor(2 * a.length / 3), a.length - 1].slice(0, n + 1))]; return idx.map(i => a[i]) };
  if (SPORT === "football") {
    for (const id of sample(links.colP, 4)) await prof("College player " + id, () => profile(id));
    for (const v of sample(links.colD)) { const [dfi, n, t] = v.split("|"); await prof("College defender " + n, () => defProfile(dfi || null, { n, t: t || null })) }
    for (const k of sample(links.colCo)) await prof("College coach " + k, () => coachProfile(k));
    for (const t of ["Georgia", "Texas", "Boise State", "Kennesaw State"]) await prof("College team " + t, () => teamProfile(t));
    for (const id of sample(links.nflO, 4)) await prof("NFL player " + id, () => nflProfile(id));
    for (const id of sample(links.nflD)) await prof("NFL defender " + id, () => nflDefProfile(id));
    for (const n of sample(links.nflCo)) await prof("NFL coach " + n, () => nflCoachProfile(n));
    for (const t of ["DET", "NYG", "KC"]) await prof("NFL team " + t, () => nflTeamProfile(t));
  } else {
    const CP = (typeof CORE !== "undefined" && CORE.players) || [], ps = CP.filter(p => p.s).sort((a, b) => (b.s.pts || 0) - (a.s.pts || 0));
    for (const p of [ps[0], ps[Math.floor(ps.length / 3)], ps[Math.floor(2 * ps.length / 3)]].filter(Boolean)) await prof("College player " + (p.nm || p.id), () => openP(p.id));
    const TT = (typeof TEAMS !== "undefined" && Object.values(TEAMS.teams)) || [];
    for (const nm of ["Duke", "Louisville", "Gonzaga", "Northern Kentucky"]) { const t = TT.find(x => x.nm === nm || x.name === nm || x.school === nm); if (t) await prof("College team " + nm, () => openT(t.id)) }
    try { const CO = await loadCoaches(), ks = Object.keys(CO.coaches || {}); for (const k of [ks[0], ks[Math.floor(ks.length / 2)]].filter(Boolean)) await prof("College coach " + k, () => openCoach(k)) } catch (e) { }
    try { const N = await loadNba(), ks = Object.keys(N.players || {}); for (const k of [ks[0], ks[Math.floor(ks.length / 3)], ks[Math.floor(2 * ks.length / 3)]].filter(Boolean)) await prof("NBA player " + k, () => openPro(k)) } catch (e) { }
    for (const ab of ["DET", "WAS", "BOS"]) await prof("NBA team " + ab, () => openNbaT(ab));
  }
  try { if (window.closeP) closeP() } catch (e) { }
  return out };

export async function siteMapFull({ browser, site, token, log = console.log }) {
  const all = [];
  for (const [page, sport] of [["/", "football"], ["/cbb/", "basketball"]]) { let s;
    try { s = await crawlOpen(browser, site, token, page, 1280); const r = await s.p.evaluate(`(${MAPPER})(${JSON.stringify(sport)})`); for (const x of r) all.push({ sport, ...x }); log(`  ${sport}: ${r.length} views read`) }
    catch (e) { all.push({ sport, kind: "error", err: String(e.message || e).slice(0, 300) }); log(`  ${sport}: couldn't finish (${String(e.message || e).slice(0, 200)})`) }
    if (s) await s.ctx.close() }
  const J = JSON.stringify({ at: Date.now(), views: all }), N = Math.ceil(J.length / 3500);
  log(`[sitemap] meta ${JSON.stringify({ views: all.length, bytes: J.length, parts: N })}`);
  for (let i = 0; i < N; i++) log(`[sitemap] part ${i + 1}/${N} ${J.slice(i * 3500, (i + 1) * 3500)}`);
  return { views: all.length, bytes: J.length };
}
