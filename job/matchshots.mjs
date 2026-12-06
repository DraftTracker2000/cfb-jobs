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
      const pick = await p.evaluate(() => { const C = [...document.querySelectorAll(".h2hlist>.h2hg")].filter(c => c.querySelector(".h2hmore")); const c = C.find(c => !/Final/i.test(c.textContent)) || C[0]; if (!c) return null; c.id = c.id || "mshot-card"; c.querySelector(".h2hmore").click(); return { id: c.id, head: c.innerText.split("\n").slice(0, 6).join(" · ").slice(0, 160) } });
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
      if (card) await p.locator("#mshot-open").screenshot({ path: `mshots/${tag}-full.png` }).catch(e => R.errs.push("shot: " + e.message.slice(0, 100)));
      /* that game's Scout report */
      const opened = await p.evaluate(() => { const c = document.getElementById("mshot-open"); const b = c && c.querySelector("[data-srg],[data-nsrg],.srcta button,.srcta"); if (!b) return false; b.click(); return true });
      if (opened) { try { await p.waitForSelector("#md .sv3tabs", { timeout: 60000 }); await wait(9000);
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
