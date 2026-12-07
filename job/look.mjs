/* The look check (Oct 9 — the owner: "are you saying you could run a test that you havent run yet but you could but you havent?").
   What the restyles were checked with by hand, run by the data job after each game-day build: the page opened at a phone width (375) and a
   desktop width (1280) in look-only mode (?ro=1 saves and sends nothing), every main tab and sub-view clicked through, and on each one
   - anything that runs off the right edge of the screen (outside a box that scrolls sideways on purpose),
   - any script error.
   Tours are kept out of the way. Returns { ok, views, problems[] }; the caller reports it as its own run ("look"), so the after-run health
   check posts it when something broke. */
const VIEWS = [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [1, 3], [1, 4], [2, 0], [2, 1], [2, 2], [2, 3], [2, 4], [3, 0], [3, 1], [4, 0], [4, 1]];
export async function lookCheck({ browser, site, token, page = "/", log = console.log }) {
  const problems = []; let views = 0, firstRows = null, fullLoad = null;
  for (const W of [375, 1280]) {
    const ctx = await browser.newContext({ viewport: { width: W, height: W < 800 ? 812 : 900 }, isMobile: W < 800, hasTouch: W < 800, extraHTTPHeaders: { "x-site-check": "1" } });
    const p = await ctx.newPage(); const errs = [];
    /* the phone pass runs on a typical 4G connection (9 Mbit/s down, 150 ms round trip), so the first-visit times mean something */
    if (W < 800) { try { const cdp = await ctx.newCDPSession(p); await cdp.send("Network.enable"); await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8 }) } catch (e) { } }
    /* Dec 6 (the owner, 10:14 am: "i keep getting look failed alerts" — "insertAdjacentHTML … has no parent" with nothing saying where): each script
       error now carries the view it happened on and where in the code */
    let cur = "first load";
    /* (Dec 7 — the owner: college pages sat on "Loading" for 50 s while every look said all clear) time every data call the visit makes, and
       say which one took over 10 s, on which page, and whether it came from a shared copy (hit / global / stale) or straight from the source (miss) */
    const slowCalls = [];
    p.on("requestfinished", rq => { try { const u = rq.url(); if (!/\/(\.netlify\/functions\/cfbd|api\/)/.test(u)) return; const t = rq.timing(), ms = t.responseEnd > 0 ? t.responseEnd : 0;
      if (ms > 10000) rq.response().then(r => { const q = new URL(u), path = decodeURIComponent(q.searchParams.get("path") || q.pathname); slowCalls.push(`${path.slice(0, 90)} ${(ms / 1000).toFixed(1)} s (${(r && r.headers()["x-live-cache"]) || "no copy"}) on ${cur}`) }).catch(() => {}) } catch (e) {} });
    p.on("pageerror", e => errs.push(`${e.message} [on ${cur}] at ${String(e.stack || "").split("\n").slice(1, 3).map(x => x.trim()).join(" ← ").slice(0, 240)}`));
    /* the page cookie the sign-in page would trade the token for, so the first visit lands on the page asked for (Oct 11) */
    await ctx.addCookies([{ name: "cfbs", value: token, url: site }]);
    await ctx.addInitScript(t => {
      try { localStorage.setItem("cfbTok", t) } catch (e) { }
      const g = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return /^cfbTour|^cfbPT_|^cfbH2hHint/.test(k) ? "1" : g.call(this, k) };
    }, token);
    try {
      const t0 = Date.now(), url = `${site}${page}${page.includes("?") ? "&" : "?"}ro=1`, path = page.split("?")[0];   /* page may carry a query: "/lab/?nav2" (Nov 10) */
      await p.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
      /* Oct 11: a first visit lands on the sign-in page, which sets the cookie and goes to the front page — so a look at /lab/ was
         really looking at the live page. Go again until we're on the page asked for. */
      for (let k = 0; k < 3 && new URL(p.url()).pathname !== path; k++) { await p.waitForTimeout(2500); await p.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 }) }
      if (new URL(p.url()).pathname !== path) throw new Error(`asked for ${page}, landed on ${p.url()}`);
      /* Oct 11: every look since Oct 9 timed out here with nothing saying why — say what the page was showing */
      try { await p.waitForFunction(() => [...document.querySelectorAll(".tabs button, #n2nav button, #n2bb button")].some(b => b.offsetParent), null, { timeout: 60000 }) }   /* Oct 19: on a phone the first tab button can be hidden, so "the first one visible" never came */ catch (e) {
        const seen = await p.evaluate(() => { const tb = document.querySelector(".tabs"), L = document.getElementById("load"), cs = e => e ? getComputedStyle(e) : null;
          return { url: location.href, title: document.title, tabs: document.querySelectorAll(".tabs button").length, body: (document.body ? document.body.innerText : "").replace(/\s+/g, " ").slice(0, 200),
            /* Oct 19: the phone pass reported tab buttons but an empty page — say why */
            why: `tabs ${tb ? cs(tb).display + "/" + cs(tb).visibility + " " + Math.round(tb.getBoundingClientRect().height) + "px" : "none"} · body ${cs(document.body).display}/${cs(document.body).visibility}/${cs(document.body).opacity} · load ${L ? cs(L).display + " '" + (L.textContent || "").trim().slice(0, 60) + "'" : "none"} · rows ${typeof D !== "undefined" && D.pool ? Object.keys(D.pool).length : "?"} · html ${document.body ? document.body.innerHTML.length : 0}` } }).catch(e => ({ why: "unreadable: " + e.message }));
        throw new Error(`no tabs after 60 s · ${seen ? `${seen.url} · "${seen.title}" · ${seen.tabs} tab buttons · ${seen.why} · page says: ${seen.body}` : "page unreadable"}${errs.length ? ` · script errors: ${errs.slice(0, 2).join(" | ")}` : ""}`) }
      /* a first visit on a phone (a fresh browser has nothing saved): how long until the board shows players, and until the
         history files (past rosters, recruiting classes) have also landed */
      if (W < 800) { try { /* players on screen: the board loaded, or (the new engine, Nov 10) Home drawn from the board's summary without loading the board */
        await p.waitForFunction(() => (typeof D !== "undefined" && D.pool && Object.keys(D.pool).length > 100) || (typeof BSUM !== "undefined" && BSUM && BSUM.rows && BSUM.rows.length > 100), null, { timeout: 90000 }); firstRows = +((Date.now() - t0) / 1000).toFixed(1);
        await p.waitForFunction(() => typeof SNAP_HIST === "undefined" || !SNAP_HIST, null, { timeout: 120000 }); fullLoad = +((Date.now() - t0) / 1000).toFixed(1) } catch (e) { problems.push(`375px: the board took over 90 s to show players on a first visit`) } }
      await p.waitForTimeout(4000);
      await p.evaluate(() => { [...document.querySelectorAll("button")].find(b => b.textContent.trim() === "Got it")?.click(); document.querySelectorAll(".tourx").forEach(x => x.remove()) });
      /* the new header (Nov 10 — the switchover): no tab buttons; its own page list (NAV) and navigation (navGo), Home and every page on both sides */
      const n2 = await p.evaluate(() => typeof NAV !== "undefined" && typeof navGo === "function" && !!document.getElementById("n2nav"));
      const steps = n2 ? await p.evaluate(() => { const o = []; for (const lg of ["col", "pro"]) { o.push([lg, "HOME", "", (lg === "pro" ? "Pros" : "College") + " · Home"]); for (const sec in NAV[lg] || {}) for (const [c, l] of NAV[lg][sec]) o.push([lg, sec, c, (lg === "pro" ? "Pros" : "College") + " · " + String(l).replace(/<[^>]+>/g, "").replace(/&amp;/g, "&")]) } return o }) : VIEWS;
      for (const st of steps) {
        cur = n2 ? st[3] : `tab ${st[0]} view ${st[1]}`;
        const r = await p.evaluate(async ([t, s, n2]) => {
          const w = ms => new Promise(r => setTimeout(r, ms));
          let tb, seg = [];
          if (n2) { try { navGo(t[0], t[1], t[2]) } catch (e) { return { name: t[3], out: ["couldn't open: " + String(e.message || e).slice(0, 100)] } } await w(2500); tb = { textContent: t[3] }
            /* (Dec 7) a page still on its loading line: give it 20 s more, then say so */
            const ld = () => { const E = document.getElementById("empty"), L = document.getElementById("load"), v = e => e && e.offsetParent !== null && e.style.display !== "none";
              return (v(L) && /loading/i.test(L.innerText || "")) || (v(E) && /^\s*loading/i.test(E.innerText || "") && (E.innerText || "").length < 200) };
            if (ld()) { const t1 = Date.now(); while (ld() && Date.now() - t1 < 20000) await w(500); if (ld()) return { name: t[3], out: [`still loading after ${((Date.now() - t1) / 1000 + 2.5).toFixed(0)} s`] } } }
          else { tb = document.querySelectorAll(".tabs button")[t]; if (!tb) return null; tb.click(); await w(900);
            seg = [...document.querySelectorAll("#vseg button")].filter(b => b.offsetParent); if (seg.length && s < seg.length) { seg[s].click(); await w(2500) } else if (s) return null }
          document.querySelectorAll(".tourx").forEach(x => x.remove());
          const Wd = document.documentElement.clientWidth, all = [...document.body.querySelectorAll("*")].filter(e => !e.closest("tbody tr:nth-child(n+15)"));
          const sc = all.filter(e => /auto|scroll/.test(getComputedStyle(e).overflowX)), inS = e => sc.some(x => x !== e && x.contains(e));
          const out = [];
          for (const e of all) { if (!e.offsetParent) continue; const r = e.getBoundingClientRect(); if (!r.width) continue; const c = getComputedStyle(e);
            if (r.right > Wd + 1 && c.position !== "fixed" && !inS(e)) { out.push(`${e.tagName.toLowerCase()}.${String(e.className).split(" ")[0]} ends at ${Math.round(r.right)} of ${Wd} ("${(e.textContent || "").trim().slice(0, 30)}")`); if (out.length >= 3) break } }
          /* two i buttons side by side (Oct 9: Drafted and Portal each had a pair) */
          for (const b of document.querySelectorAll(".ib")) { const n = b.nextElementSibling; if (b.offsetParent && n && n.classList.contains("ib") && n.offsetParent) { out.push(`two i buttons side by side ("${b.dataset.i}", "${n.dataset.i}")`); break } }
          return { name: (tb.textContent || "").trim() + (seg[s] ? " → " + seg[s].textContent.trim() : ""), out };
        }, n2 ? [st, 0, true] : [st[0], st[1], false]);
        if (!r) continue; views++;
        for (const o of r.out) problems.push(`${W}px · ${r.name}: ${o}`);
      }
    } catch (e) { problems.push(`${W}px: couldn't finish (${e.message.slice(0, 600)})`) }
    for (const e of [...new Set(errs)].slice(0, 5)) problems.push(`${W}px · script error: ${e.slice(0, 480)}`);
    for (const c of [...new Set(slowCalls)].slice(0, 5)) problems.push(`${W}px · slow data call: ${c}`);
    await ctx.close();
  }
  log(`look check: ${views} views, ${problems.length} problem${problems.length === 1 ? "" : "s"}`);
  return { ok: !problems.length, views, problems, firstRows, fullLoad };
}
export const lookMsg = L => (L.ok ? `look check · ${L.views} views at phone and desktop width · all clear` : `look check · ${L.problems.length} problem(s): ${L.problems.slice(0, 6).join(" | ")}`).slice(0, 1100)
  + (L.firstRows != null ? ` · phone first visit on 4G: players in ${L.firstRows} s${L.fullLoad != null ? `, everything in ${L.fullLoad} s` : ""}` : "");
