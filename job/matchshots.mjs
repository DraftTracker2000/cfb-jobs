/* Full matchup pictures (Dec 6 — the owner, 10:14 am: "the general matchup drop downs on the scores pages will be the things i want to look at
   next. they have grown far too long and we need to explore other ways/places to show it. the scout report is a good catch all … maybe things
   in our drop down that are specific near the bottom are already in the scout report"). Read-only, signed in as the site's probe (?ro=1).
   For each league's Scores page (college football, NFL; basketball when it loads): the first game with a Full matchup, opened the way a
   person would, given time to fill in; then every block in it, in order, with its height and its first words; a picture of the whole open
   card at computer and phone width; then that game's Scout report, every tab, with its headings. Posts nothing to the site.
   Run: JOB_TOKEN=… node job/matchshots.mjs → mshots/ (pictures + matchups.json) */
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
const F = (process.env.FOOTBALL_URL || "https://mycfbbigboard.com").replace(/\/+$/, ""), JOB = process.env.JOB_TOKEN;
const RUNS = (process.env.RUNS || "/:col,/:pro,/cbb/:col,/cbb/:pro").split(",").map(x => x.split(":"));
mkdirSync("mshots", { recursive: true });
const ss = await (await fetch(F + "/api/job/session", { method: "POST", headers: { Authorization: "Bearer " + JOB, "Content-Type": "application/json" }, body: JSON.stringify({ who: "probe" }) })).json();
const browser = await chromium.launch(); const OUT = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
for (const [dev, opts] of [["computer", { viewport: { width: 1280, height: 900 } }], ["phone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]]) {
  const ctx = await browser.newContext({ ...opts, extraHTTPHeaders: { "x-site-check": "1" } });
  await ctx.addCookies([{ name: "cfbs", value: ss.token, url: F }]);
  await ctx.addInitScript(t => { try { localStorage.setItem("cfbTok", t) } catch (e) { } const g = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return /^cfbTour|^cfbPT_|^cfbH2hHint/.test(k) ? "1" : g.call(this, k) } }, ss.token);
  for (const [path, lg] of RUNS) {
    const tag = `${dev}-${path === "/" ? "fb" : "bb"}-${lg}`, R = { tag, errs: [] };
    const p = await ctx.newPage(); p.on("pageerror", e => R.errs.push(e.message.slice(0, 200)));
    try {
      await p.goto(F + path + "?ro=1", { waitUntil: "domcontentloaded", timeout: 90000 });
      for (let i = 0; i < 120; i++) { if (await p.evaluate(() => typeof navGo === "function" && typeof NAV !== "undefined").catch(() => false)) break; await wait(1000) }
      await wait(4000);
      await p.evaluate(lg => navGo(lg, "H2H", "games"), lg);
      for (let i = 0; i < 60; i++) { if (await p.evaluate(() => !!document.querySelector(".h2hlist>.h2hg .h2hmore")).catch(() => false)) break; await wait(1000) }
      /* the first game not yet played that has a Full matchup; else the first one */
      let pick = await p.evaluate(() => { const C = [...document.querySelectorAll(".h2hlist>.h2hg")].filter(c => c.querySelector(".h2hmore")); const c = C.find(c => !/Final/i.test(c.textContent)) || C[0]; if (!c) return null; c.id = c.id || "mshot-card"; c.querySelector(".h2hmore").click(); return { id: c.id, head: c.innerText.split("\n").slice(0, 6).join(" · ").slice(0, 160) } });
      for (let back = 1; !pick && back <= 3; back++) {   /* Dec 6: no college football game had one this week — go back a week at a time */
        const went = await p.evaluate(back => { const w = document.getElementById("h2hwk"); if (!w) return false; const i = w.selectedIndex - back; if (i < 0) return false; w.selectedIndex = i; w.dispatchEvent(new Event("change", { bubbles: true })); return w.value }, back);
        if (!went) break; R.week = went;
        for (let i = 0; i < 40; i++) { await wait(1000); if (await p.evaluate(() => !!document.querySelector(".h2hlist>.h2hg .h2hmore")).catch(() => false)) break }
        pick = await p.evaluate(() => { const C = [...document.querySelectorAll(".h2hlist>.h2hg")].filter(c => c.querySelector(".h2hmore")); const c = C[0]; if (!c) return null; c.id = c.id || "mshot-card"; c.querySelector(".h2hmore").click(); return { id: c.id, head: c.innerText.split("\n").slice(0, 6).join(" · ").slice(0, 160) } }) }
      if (!pick) { R.note = "no game with a Full matchup"; OUT.push(R); await p.close(); continue }
      R.game = pick.head; await wait(15000);   /* the blocks fill in after the frame */
      const card = await p.evaluate(() => { const c = document.querySelector(".h2hlist>.h2hg.open") || document.getElementById("mshot-card"); if (!c) return null;
        c.id = "mshot-open"; const b = c.getBoundingClientRect(), blocks = [];
        const head = e => { const h = e.querySelector(".sect,.hmh,.h2hsec,h2,h3,h4,.k,summary,b"); return ((h && h.innerText) || e.innerText || "").trim().replace(/\s+/g, " ").slice(0, 70) };
        /* a block taller than 700 px is opened one level, so a wrapper doesn't hide what's in it */
        const walk = (P, d) => { for (const e of P.children) { const r = e.getBoundingClientRect(); if (!r.height || !e.offsetParent) continue;
          if (r.height > 700 && d < 2 && e.children.length > 1) { walk(e, d + 1); continue }
          blocks.push({ d, cls: (e.className || e.tagName).toString().slice(0, 40), data: [...e.attributes].filter(a => a.name.startsWith("data-")).map(a => a.name).join(" "), h: Math.round(r.height), what: head(e) }) } };
        walk(c, 0);
        return { height: Math.round(b.height), blocks } });
      R.card = card;
      await p.evaluate(() => { for (const e of document.querySelectorAll("body *")) { const c = getComputedStyle(e).position; if ((c === "fixed" || c === "sticky") && !e.closest("#mshot-open")) e.style.visibility = "hidden" } });
      if (card) await p.locator("#mshot-open").screenshot({ path: `mshots/${tag}-full.png` }).catch(e => R.errs.push("shot: " + e.message.slice(0, 100)));
      /* MOCK (Dec 6, 12:30 pm — the owner: "i want the things that are surface level and the keys to the game to stay but the in-depth stuff for the
         most part can go to the scout report … mocks of all the sports side by side"): the same open card with the in-depth blocks taken out in
         this browser only, and one line of links to where they'd be in the Scout report */
      if (card && process.env.MOCK) {
        R.mock = await p.evaluate(() => { const c = document.getElementById("mshot-open"); /* (1:48 pm — the owner: "and then nba was the only one you put coach info on") the coaches stay on every sport */
          const MOVE = /^(rest & travel|officials|common opponents|style matchup|efficiency matchup)\b/i, moved = [];
          for (const h of [...c.querySelectorAll(".sect,.hmh,.h2hsec")]) { const t = h.innerText.trim().replace(/\s+/g, " ").replace(/^[^A-Za-z]+/, ""); const m = t.match(MOVE); if (!m) continue;
            const blk = h.closest("section.psec,[data-nref],[data-crest],[data-ccom],[data-csty],[data-h2ser],[data-cav]") || h.parentElement; if (!blk || !c.contains(blk) || blk === c || blk.style.display === "none") continue;
            blk.style.display = "none"; moved.push(m[1].toLowerCase().replace(/^./, x => x.toUpperCase())) }
          /* the NBA's numbers block: the season record and head to head stay; "How they play" (ratings, shooting, pace) and the list of past
             meetings go to the report's "The numbers" */
          /* (1:10 pm — the owner: "current coaching stats are better than the last season stats, but the how they play for sure goes to the scout
             report") the NBA keeps Head coaches; Last season and How they play go */
          { const lab = [...c.querySelectorAll("*")].find(e => e.children.length === 0 && /^Last season$/i.test((e.innerText || "").trim()));
            if (lab) { let row = lab.closest("tr,div"); const hide = []; for (let x = row; x; x = x.nextElementSibling) { if (x !== row && /^Head to head/i.test((x.innerText || "").trim())) break; hide.push(x) }
              /* (1:47 pm — "the records should still be with the records") the record row stays in the box; the rest of last season and How they play go */
              /* the box is a grid of cells: the Record label and the numbers on each side of it stay */
              const ri = hide.findIndex(x => /^Record$/i.test((x.innerText || "").trim())), single = ri < 0 ? hide.findIndex(x => /(^|\n)\s*Record\s*(\n|$)/.test(x.innerText || "") && !/Points|rating/i.test(x.innerText || "")) : -1;
              const keepI = new Set([0, ...(ri >= 0 ? [ri - 1, ri, ri + 1] : single >= 0 ? [single] : [])]);
              const h2 = hide.filter((x, k) => !keepI.has(k)); if (h2.length) { h2.forEach(x => x.style.display = "none"); moved.push("How they play") } }
            for (const e of c.querySelectorAll("div,p")) if (!e.children.length || e.querySelectorAll("*").length < 3) { const t = (e.innerText || "").trim(); if (/^[A-Z][a-z]{2} \d{1,2}, \d{2}: /.test(t) && e.offsetHeight) { e.style.display = "none"; moved.push("Past meetings") } } }
          /* (1:49 pm — the owner: "maybe just the highlights for the coaches for them and the extensive one ends up in the scout report?" · "there has to
             be a happy medium") head coaches vs the spread: the first two rows and this game's role stay; the rest go to the report */
          for (const box of c.querySelectorAll("section.crw")) { const rows = [...box.querySelectorAll(".crr")]; let role = false, cut = 0;
            const lab = r => ((r.querySelector(".crl") || {}).innerText || ""), hasRole = rows.some(r => /this game's role/i.test(lab(r)));
            rows.forEach((r, k) => { const isRole = hasRole ? /this game's role/i.test(lab(r)) : /spread/i.test(lab(r)); if (k < 2 || (isRole && !role)) { if (isRole) role = true; return } r.style.display = "none"; cut++ });
            if (cut) moved.push("Coaches, every split") }
          for (const e of c.querySelectorAll("[data-cfg]")) if (e.offsetHeight) { e.style.display = "none"; moved.push("Defense tags") }
          /* (1:10 pm) "the availability can go below the records box" · "every books line should just be across from the Lines label" */
          { const ah = [...c.querySelectorAll(".sect,.hmh")].find(h => /availability/i.test(h.innerText || "")), av = ah && (ah.closest("[data-cav]") || ah.parentElement);
            const rec = c.querySelector(".h2hgrid.h2hats,.h2hgrid") || ([...c.querySelectorAll("*")].find(e => e.children.length === 0 && /^Head to head$/i.test((e.innerText || "").trim())) || {}).parentElement;
            let rb = rec; while (rb && rb.parentElement && !rb.parentElement.contains(av)) rb = rb.parentElement;   /* the records box at the level where the two sit side by side */
            if (av && rb && av !== c && !av.contains(rb)) { let ab = av; while (ab.parentElement && ab.parentElement !== rb.parentElement) ab = ab.parentElement; if (ab.parentElement === rb.parentElement && ab !== rb) { rb.after(ab); window.__mavb = ab } } }
          { const L = c.querySelector(".lnwrap .sect, .lnwrap .hmh") || [...c.querySelectorAll(".sect,.hmh")].find(h => /^lines\b/i.test((h.innerText || "").trim())), b = c.querySelector(".lnlink"); if (L && b) { L.style.display = "flex"; L.style.alignItems = "center"; b.style.cssText += ";margin:0 0 0 auto;text-transform:none;letter-spacing:0;font-size:12.5px;padding:0;width:auto;background:none;border:0"; L.appendChild(b) } }
          const close = c.querySelector(".h2hmore.on");
          if (moved.length && close) { const d = document.createElement("div"); d.style.cssText = "margin:12px 0 4px;padding:10px 12px;border:1px solid var(--line2);border-radius:10px;background:var(--card2)";
            d.innerHTML = `<div class="sub" style="margin-bottom:6px">More on this game in the Scout report</div><div style="display:flex;flex-wrap:wrap;gap:6px 16px">${[...new Set(moved)].map(x => `<span style="color:var(--accL);font-weight:800;font-size:13px">${x} ›</span>`).join("")}</div>`;
            close.parentNode.insertBefore(d, close);
            /* (1:47 pm) "the availability at the bottom of the bball": on basketball it sits last, just above the links */
            if (/^\/cbb/.test(location.pathname) && window.__mavb) d.before(window.__mavb) }
          return { moved: [...new Set(moved)], height: Math.round(c.getBoundingClientRect().height) } });
        await wait(500); await p.locator("#mshot-open").screenshot({ path: `mshots/${tag}-mock.png` }).catch(e => R.errs.push("mock shot: " + e.message.slice(0, 100)));
        await p.evaluate(() => { for (const e of document.querySelectorAll("#mshot-open [style*='display: none']")) e.style.display = ""; const x = [...document.querySelectorAll("#mshot-open div")].find(d => /^More on this game in the Scout report/.test(d.innerText || "")); if (x) x.remove() });
      }
      await p.evaluate(() => { for (const e of document.querySelectorAll("body *")) if (e.style.visibility === "hidden") e.style.visibility = "" });   /* the report is a fixed overlay: show the fixed bars again */
      /* that game's Scout report */
      const opened = process.env.NOSCOUT ? false : await p.evaluate(() => { const c = document.getElementById("mshot-open"); const b = c && (c.querySelector(".srj") || c.querySelector("[data-srg],[data-nsrg],.srcta button,.srcta")); if (!b) return false; window.__srjT = b.dataset.srj || ""; b.click(); return true });
      if (opened) { try { await p.waitForSelector("#md .sv3tabs", { timeout: 60000, state: "attached" }); await wait(9000);
          /* Dec 6: the links box opens the report at its section — where that heading sits on screen now */
          R.jump = await p.evaluate(() => { const nz = x => String(x || "").toLowerCase().replace(/[^a-z]+/g, " ").trim(), k = nz(window.__srjT); const h = k && [...document.querySelectorAll("#md .sect,#md .sv3h,#md .hmh")].find(e => e.offsetParent && nz(e.textContent).startsWith(k)); return { target: window.__srjT, found: !!h, top: h ? Math.round(h.getBoundingClientRect().top) : null } });
          if (dev === "phone") await p.screenshot({ path: `mshots/${tag}-jump.png` }).catch(() => { });
          const tabs = await p.$$eval("#md .sv3tabs [data-tab]", b => b.map(x => [x.dataset.tab, x.textContent.trim()])); R.scout = [];
          for (const [tab, name] of tabs) { await p.evaluate(t => document.querySelector(`#md .sv3tabs [data-tab="${t}"]`).click(), tab); await wait(1800);
            R.scout.push(await p.evaluate(name => { const pan = [...document.querySelectorAll("#md .sv3pan")].find(x => !x.hidden); if (!pan) return { tab: name };
              const H = [...pan.querySelectorAll(".sect,.sv3h,h3,h4,.hmh,summary")].filter(e => e.offsetParent).map(e => e.innerText.trim().replace(/\s+/g, " ").slice(0, 70)).filter(Boolean);
              return { tab: name, height: Math.round(pan.getBoundingClientRect().height), headings: [...new Set(H)].slice(0, 40) } }, name)) }
          if (dev === "computer") await p.screenshot({ path: `mshots/${tag}-scout.png`, fullPage: false }).catch(() => { });
        } catch (e) { R.scoutErr = String(e.message || e).slice(0, 200) } } else R.scoutErr = "no Scout report button in the card";
    } catch (e) { R.err = String(e.message || e).slice(0, 300) }
    OUT.push(R); console.log(`${tag}: ${R.game || R.note || R.err || ""} · ${R.card ? R.card.height + " px, " + R.card.blocks.length + " blocks" : "no card"} · scout tabs ${R.scout ? R.scout.length : R.scoutErr}`);
    await p.close();
  }
  await ctx.close();
}
writeFileSync("mshots/matchups.json", JSON.stringify(OUT, null, 1));
await browser.close();
