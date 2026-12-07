/* The live sign-in check (Oct 19 — the owner: "you have checked all the log in stuff backward and forward so now the passes member and guest
   will work? and you are sure?" → "yes do that and run it").

   Real browsers against the real sites (mycfbbigboard.com and mycbbbigboard.com), each "device" its own browser with nothing saved:
     member link, iPhone  → set a password → football board → team colors from the link are on → basketball through the one-sign-in hop
     same member, Windows computer → password on the football sign-in page → board (2nd of 2 devices)
     same member, Android phone → the device limit: the sign-in page lists the devices → "Sign out" the computer → this phone is in,
                                  and the computer is signed out
     the iPhone signs in again after its sign-in is cleared (same browser) → no device-limit stop
     the iPhone's basketball sign-in page used directly (not the hop) → no device-limit stop
     guest link, iPhone → football board → the basketball site shows "coming soon" without using up the guest's one device
     guest link with "Basketball too", Android → football board → basketball board through the hop, with the link's colors → football
                                  still signed in (one device for both)
     the guest link opened a second time on another device → "already used"
     a guest made a member → next visit asks for a sign-in name and password → saved → signs in with them on a computer
     real-world member: the link opened in Instagram's browser → the same iPhone's Safari → its home-screen icon (one device) → a
                                  Windows computer gets in (2 of 2) → the list shows 2 devices → the computer comes back later, saved sign-in
   Then it reports what real people hit in the last 24 hours (device-limit stops, slow or stuck loads, other errors) as "realcheck".
   Not covered here: Wi-Fi vs cell data (every test browser shares one network; the unit tests cover it); weeks away (sign-ins retire after 30 days unused).
   The passes are throwaway ("auth-check", made and removed with the job token, never listed in the control room).
   Run: JOB_TOKEN=… node job/authcheck.mjs   (the "Sign-in check" workflow: on every change to the sign-in code, daily, and by hand) */
import { chromium, webkit } from "playwright";

const F = (process.env.FOOTBALL_URL || "https://mycfbbigboard.com").replace(/\/+$/, "");
const H = (process.env.HOOPS_URL || "https://mycbbbigboard.com").replace(/\/+$/, "");
const JOB = process.env.JOB_TOKEN || "";
const DEV = {
  iphone: { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1", viewport: { width: 414, height: 719 }, isMobile: true, hasTouch: true },
  windows: { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36", viewport: { width: 1280, height: 900 } },
  /* the browser inside an Instagram link: no "Safari" in its name (Oct 19 — such sign-ins showed as "iPhone · Browser") */
  insta: { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0 (iPhone14,5; iOS 18_0; en_US)", viewport: { width: 414, height: 719 }, isMobile: true, hasTouch: true },
  android: { userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Mobile Safari/537.36", viewport: { width: 412, height: 780 }, isMobile: true, hasTouch: true }
};
const results = []; let failed = 0, ENG = "";
const ok = (cond, what, extra) => { results.push((cond ? "✓ " : "✗ ") + ENG + what + (cond || extra == null ? "" : ` — ${String(extra).slice(0, 200)}`)); if (!cond) failed++; console.log(results[results.length - 1]) };
async function job(path, body) {
  const r = await fetch(F + path, { method: "POST", headers: { Authorization: "Bearer " + JOB, "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`${path} → ${r.status} ${j.message || ""}`); return j;
}
const onBoard = p => p.waitForFunction(() => !document.getElementById("box") && !!document.querySelector("h1#brand, body[data-lab]"), null, { timeout: 45000 }).then(() => true, () => false);
const onSignIn = p => p.waitForSelector("#box", { timeout: 30000 }).then(() => true, () => false);
const me = p => p.evaluate(async () => { const t = localStorage.getItem("cfbTok") || sessionStorage.getItem("cfbTok"); if (!t) return { status: 0 }; const r = await fetch("/api/me", { headers: { Authorization: "Bearer " + t }, cache: "no-store" }); return { status: r.status, tok: t.slice(0, 8) } });
/* opening a page retries once on a network drop (Oct 19: two runs stopped on "connection reset" / a 30 s timeout on the test
   machine's side), and says so in the results, so a flaky network doesn't read as a sign-in failure — but is still visible */
const retried = [];
async function go(p, url) {
  try { return await p.goto(url, { waitUntil: "domcontentloaded" }) }
  catch (e) { retried.push(ENG + url.replace(/#join=.*/, "#join=…") + " — " + String(e.message).split("\n")[0].slice(0, 80)); await p.waitForTimeout(3000); return p.goto(url, { waitUntil: "domcontentloaded" }) }
}
const pageText = p => p.evaluate(() => (document.body ? document.body.innerText : "").replace(/\s+/g, " ").slice(0, 300)).catch(() => "");

/* every step runs twice: in Chrome's engine and in Safari's (WebKit) — most of the people on the board use iPhone Safari (Oct 19) */
async function main() {
  if (!JOB) throw new Error("JOB_TOKEN missing");
  for (const [eng, label] of [[chromium, "[Chrome] "], [webkit, "[Safari] "]]) { ENG = label; await run(eng) }
  ENG = "";
  const msg = `sign-in check · ${results.length - failed}/${results.length} passed (Chrome and Safari engines)${failed ? " · " + results.filter(r => r.startsWith("✗")).join(" | ") : ""}${retried.length ? ` · ${retried.length} page open${retried.length === 1 ? "" : "s"} retried after a network drop` : ""}`;
  await job("/api/job/report", { kind: "authcheck", ok: !failed, message: msg.slice(0, 1200), detail: { results, retried } }).catch(e => console.log("report: " + e.message));
  /* what real people hit in the last 24 hours, beside the test results (Oct 19 — the owner: proof comes from real members) */
  try {
    const r = await fetch(F + "/api/job/realcheck", { headers: { Authorization: "Bearer " + JOB } }); const j = await r.json();
    if (!r.ok) throw new Error(r.status + " " + (j.err || j.message || ""));
    const nm = x => x.who || "unknown";   /* (Refine 2, audit 2 D2-04) an account with no name on file printed as "null" */
    const who = L => [...new Set(L.map(nm))].slice(0, 8).join(", ");
    /* (Dec 7 — the owner: the alert said "failed" over scrapers, and the layout notes read as errors) members and signed-out visitors counted
       apart; cloud networks and bots left out (counted on their own); the phone layout notes aren't errors */
    const LD = (j.loads || []).filter(x => !x.cloud), CLD = (j.loads || []).find(x => x.cloud), P = LD.filter(x => x.problem), MEM = LD.filter(x => x.who !== "signed out"), VIS = LD.filter(x => x.who === "signed out");
    const cnt = L => [L.reduce((a, x) => a + x.sent, 0), L.reduce((a, x) => a + Math.min(x.ready, x.sent), 0)], [ms, mf] = cnt(MEM), [vs, vf] = cnt(VIS), pc = (f, n) => n ? ` (${Math.round(100 * f / n)}%)` : "";
    const NOTE = /^(bottom bar off the bottom|phone top edge)/, ERR = j.other.filter(e => !NOTE.test(e.message || "")), notes = j.other.length - ERR.length;
    j.other = ERR;
    const bad = j.deviceLimit.length + j.load.length + P.length;
    const rm = `real people, last 24 h · ${j.deviceLimit.length} device-limit stop${j.deviceLimit.length === 1 ? "" : "s"}${j.deviceLimit.length ? " (" + who(j.deviceLimit) + ")" : ""} · ${j.load.length} slow/stuck load${j.load.length === 1 ? "" : "s"}${j.load.length ? " (" + who(j.load) + ")" : ""} · ${j.other.length} other error${j.other.length === 1 ? "" : "s"} · ${j.flags.length} other warning${j.flags.length === 1 ? "" : "s"} · members: boards opened ${ms}, finished loading ${mf}${pc(mf, ms)} · visitors signed out: ${vs} pages, ${vf} shown${pc(vf, vs)}${CLD ? ` · left out: ${CLD.sent} pages from cloud networks and bots (${CLD.device})` : ""}${notes ? ` · ${notes} phone layout note${notes === 1 ? "" : "s"}` : ""}${P.length ? " · trouble: " + P.slice(0, 6).map(x => `${nm(x)} ${x.device} ${x.site} ${x.ready}/${x.sent} finished${x.loops ? `, ${x.loops} loop${x.loops > 1 ? "s" : ""}` : ""}${x.slow ? `, ${x.slow} slow` : ""}`).join("; ") : ""}`;
    /* (Nov 3 — the owner: "find out who") the signed-out visitors by network, in this log only (private repo), not in the report */
    for (const o of (j.outside || []).slice(0, 10)) console.log(`outside: ${o.who} (AS${o.asn}) · ${o.rows} rows: ${o.sent} sign-in pages sent, ${o.ready} showed, ${o.hops} hops · ${o.browsers} browser key(s) · ${new Date(o.first).toISOString().slice(5, 16)}–${new Date(o.last).toISOString().slice(5, 16)} UTC · asked: ${o.ask.map(([a, n]) => a + " ×" + n).join(", ")} · calls itself: ${o.ua.map(([u]) => u).join(" | ")}`
      + ` · ${o.ipCount} address(es): ${o.ips.map(([a, n]) => a + " ×" + n).join(", ")} · from: ${o.place.map(([a]) => a).join("; ") || "?"} · verified bot: ${o.bot.map(([a]) => a).join(", ") || "no"}`
      + ` · came from: ${o.from.map(([a]) => a).join(", ") || "nothing (typed or a bot)"} · language: ${o.lang.map(([a]) => a).join(", ") || "none sent"}`);
    await job("/api/job/report", { kind: "realcheck", ok: !bad, message: rm.slice(0, 1200), detail: j });
    console.log(`::${bad ? "warning" : "notice"} title=real people::${rm}`);
  } catch (e) { console.log("realcheck: " + e.message) }
  console.log(`::${failed ? "error" : "notice"} title=sign-in check::${msg.replace(/[\r\n]+/g, " ")}`);
  if (failed) process.exitCode = 1;
}
async function run(engine) {
  await job("/api/job/test-cleanup");   // anything left over from a run that stopped part-way
  const browser = await engine.launch();
  const ctx = {}; const open = async name => { const c = ctx[name] = await browser.newContext({ ...DEV[name.replace(/\d+$/, "")], extraHTTPHeaders: { "x-site-check": "1" } }); c.setDefaultNavigationTimeout(60000); return c };
  try {
    /* ── member ── */
    const M = await job("/api/job/test-pass", { kind: "member", devices: 2, colors: { cfb: { p: "NYG", c: "Ohio State|stk" } } }), PW = "check-" + Math.random().toString(36).slice(2, 12);
    const a = await (await open("iphone")).newPage();
    await go(a, `${F}/#join=${M.code}`);
    await a.waitForSelector("#j1", { timeout: 30000 }); await a.fill("#j1", PW); await a.fill("#j2", PW); await a.click("#jgo");
    ok(await onBoard(a), "member link on an iPhone: password set, football board opens", await pageText(a));
    ok((await me(a)).status === 200, "member is signed in (iPhone)");
    ok(await a.evaluate(() => localStorage.getItem("cfbTm")) === "NYG", "team colors from the link are on the iPhone (Giants)", await a.evaluate(() => localStorage.getItem("cfbTm")));
    await go(a, `${H}/`);
    ok(await onBoard(a) && new URL(a.url()).hostname === new URL(H).hostname, "member opens the basketball site: signed in by the hop, no password", a.url() + " · " + await pageText(a));

    const b = await (await open("windows")).newPage();
    await go(b, `${F}/`); await onSignIn(b);
    await b.fill("#u", M.username); await b.fill("#p", PW); await b.click("#go");
    ok(await onBoard(b), "same member on a Windows computer: password sign-in works (device 2 of 2)", await pageText(b));

    const c = await (await open("android")).newPage();
    await go(c, `${F}/`); await onSignIn(c);
    await c.fill("#u", M.username); await c.fill("#p", PW); await c.click("#go");
    const chooser = await c.waitForSelector("#err .dvx", { timeout: 20000 }).then(() => true, () => false);
    ok(chooser, "third device (Android): the device limit lists the signed-in devices to pick from", await pageText(c));
    if (chooser) {
      const btns = await c.$$eval("#err .dvx", L => L.map(x => x.textContent));
      ok(btns.some(t => /Windows/.test(t)) && btns.some(t => /iPhone/.test(t)), "the list names the iPhone and the Windows computer", btns.join(" | "));
      await c.click("#err .dvx:has-text('Windows')");
      ok(await onBoard(c), "tapping 'Sign out Windows · Chrome' lets the Android phone in", await pageText(c));
      const ma = await me(a);
      await go(b, `${F}/`);
      ok(await onSignIn(b), "…and the Windows computer is signed out (reloading it shows the sign-in page)", await pageText(b));
      ok(ma.status === 200, "…while the iPhone stays signed in", `iPhone ${ma.status}`);
    }

    /* a home-screen app that lost its saved data but kept its cookie (Oct 19 — the owner's basketball app looped on the loading screen) */
    await go(a, `${H}/`); await onBoard(a);
    await a.evaluate(() => { localStorage.removeItem("cfbTok"); sessionStorage.clear() });
    await go(a, `${H}/`);
    ok(await onBoard(a) && await a.waitForFunction(() => !!localStorage.getItem("cfbTok"), null, { timeout: 15000 }).then(() => true, () => false) && (await me(a)).status === 200,
      "basketball app that lost its saved sign-in (cookie kept) opens the board — no loading-screen loop", a.url() + " · " + await pageText(a));
    await go(a, `${F}/`); await a.evaluate(() => { localStorage.removeItem("cfbTok"); sessionStorage.clear() }); await go(a, `${F}/`);
    ok(await onBoard(a) && (await me(a)).status === 200, "…and the same on football", await pageText(a));

    /* the iPhone signs in again on the same browser (its sign-in cleared, its device key kept) */
    await go(a, `${F}/`);
    await ctx.iphone.clearCookies(); await a.evaluate(() => { localStorage.removeItem("cfbTok"); sessionStorage.clear() });
    await go(a, `${F}/`); await onSignIn(a);
    await a.fill("#u", M.username); await a.fill("#p", PW); await a.click("#go");
    ok(await onBoard(a), "the iPhone signing in again on the same browser isn't stopped by the device limit", await pageText(a));

    /* the same iPhone on the basketball sign-in page itself (a text-message link or home-screen app has no football sign-in to hop with) */
    const d = await (await open("iphone2")).newPage();
    await go(d, `${H}/?sso=0`); await onSignIn(d);
    await d.fill("#u", M.username); await d.fill("#p", PW); await d.click("#go");
    ok(await onBoard(d), "same iPhone on the basketball sign-in page: counts as the same phone, not a third device", await pageText(d));

    /* ── real-world member phone (Oct 19 — the owner: "add real-world scenarios"): the link opened inside Instagram, then the board in
       Safari, then the home-screen icon — three separate storages on one iPhone, on one network — must be ONE device, so a Windows
       computer after them still gets in without the device-limit stop (2 devices). Then the computer comes back later with its
       saved sign-in and goes straight to the board. */
    const R = await job("/api/job/test-pass", { kind: "member", devices: 2 }), PW2 = "check-" + Math.random().toString(36).slice(2, 12);
    const ri = await (await open("insta")).newPage();
    await go(ri, `${F}/#join=${R.code}`);
    await ri.waitForSelector("#j1", { timeout: 30000 }); await ri.fill("#j1", PW2); await ri.fill("#j2", PW2); await ri.click("#jgo");
    ok(await onBoard(ri), "real-world: member link opened inside Instagram's browser: password set, board opens", await pageText(ri));
    for (const [nm, what] of [["iphone5", "the same iPhone's Safari"], ["iphone6", "the same iPhone's home-screen icon"]]) {
      const q = await (await open(nm)).newPage();
      await go(q, `${F}/`); await onSignIn(q);
      await q.fill("#u", R.username); await q.fill("#p", PW2); await q.click("#go");
      ok(await onBoard(q) && !(await q.$("#err .dvx")), `real-world: ${what} signs in — no device-limit stop`, await pageText(q));
    }
    const rw = await (await open("windows3")).newPage();
    await go(rw, `${F}/`); await onSignIn(rw);
    await rw.fill("#u", R.username); await rw.fill("#p", PW2); await rw.click("#go");
    ok(await onBoard(rw) && !(await rw.$("#err .dvx")), "real-world: then a Windows computer gets in — the iPhone's three browsers counted as one device", await pageText(rw));
    const devs = await rw.evaluate(async () => { const t = localStorage.getItem("cfbTok"); const j = await (await fetch("/api/account/sessions", { headers: { Authorization: "Bearer " + t } })).json(); return (j.sessions || []).map(x => x.label + "×" + x.n) });
    ok(devs.length === 2 && devs.some(x => /^iPhone.*×3$/.test(x)), "real-world: the member's device list shows 2 devices (the iPhone with its 3 browsers, and Windows)", devs.join(" | "));
    const saved = await ctx.windows3.storageState(); await ctx.windows3.close();
    const back = await (await browser.newContext({ ...DEV.windows, storageState: saved, extraHTTPHeaders: { "x-site-check": "1" } })).newPage();
    await go(back, `${F}/`);
    ok(await onBoard(back) && (await me(back)).status === 200, "real-world: the computer coming back later (browser reopened, saved sign-in) goes straight to the board", await pageText(back));

    /* ── guest ── */
    const G = await job("/api/job/test-pass", { kind: "guest" });
    const g = await (await open("iphone3")).newPage();
    await go(g, `${F}/#join=${G.code}`);
    await g.waitForSelector("#jgo", { timeout: 30000 }); await g.click("#jgo");
    ok(await onBoard(g), "guest link on an iPhone: football board opens", await pageText(g));
    await go(g, `${H}/`); await g.waitForTimeout(3000);
    const gt = await pageText(g);
    ok(/coming soon/i.test(gt) && !(await g.$("#box")), "guest on the basketball site: 'coming soon', no sign-in page", g.url() + " · " + gt);
    await go(g, `${F}/`);
    ok(await onBoard(g) && (await me(g)).status === 200, "guest is still signed in on football after trying basketball", await pageText(g));
    const g2 = await (await open("windows2")).newPage();
    await go(g2, `${F}/#join=${G.code}`); await g2.waitForTimeout(4000);
    ok(/already been used/i.test(await pageText(g2)), "the guest link opened again on another device: 'already used'", await pageText(g2));

    /* the guest moves his pass into the home-screen app (its own storage on an iPhone) with a code from the board (Oct 19) */
    await go(g, `${F}/`); await onBoard(g); await g.waitForTimeout(2500);
    await g.evaluate(() => document.getElementById("appc").click());
    const code = await g.waitForFunction(() => { const m = (document.body.innerText || "").match(/\b(\d{6})\b\s*Your pass moves/); return m && m[1] }, null, { timeout: 20000 }).then(h => h.jsonValue(), () => null);
    ok(!!code, "guest's account menu → 'Open in the home-screen app' gives a 6-digit code", await pageText(g));
    if (code) {
      const app = await (await open("iphone4")).newPage();
      await go(app, `${F}/`); await onSignIn(app);
      await app.click("#hc"); await app.fill("#hcc", code); await app.click("#hcgo");
      ok(await onBoard(app), "the home-screen app (separate storage) gets in with the code — no password needed", await pageText(app));
      await go(g, `${F}/`);
      ok(await onSignIn(g), "…and the guest's Safari tab is signed out (the pass moved, it didn't spread)", await pageText(g));
    }

    /* ── a guest made a member (Oct 19 — the owner: no link to send; they pick a sign-in name and password on their next visit) ── */
    const GM = await job("/api/job/test-pass", { kind: "guest" });
    const gm = await (await open("iphone7")).newPage();
    await go(gm, `${F}/#join=${GM.code}`); await gm.waitForSelector("#jgo", { timeout: 30000 }); await gm.click("#jgo");
    ok(await onBoard(gm), "guest-to-member: guest link opens the board", await pageText(gm));
    await job("/api/job/test-make-member", { id: GM.id });
    await go(gm, `${F}/`);
    const form = await gm.waitForSelector("#slw #slu", { timeout: 30000 }).then(() => true, () => false);
    ok(form, "…made a member: on the next visit the board asks for a sign-in name and password", await pageText(gm));
    if (form) {
      const nm = "zzcheck" + Math.random().toString(36).slice(2, 8), pw = "check-" + Math.random().toString(36).slice(2, 12);
      await gm.fill("#slu", nm); await gm.fill("#slp", pw); await gm.fill("#slp2", pw); await gm.click("#slgo");
      ok(await gm.waitForSelector("#slok", { timeout: 20000 }).then(() => true, () => false), "…saves them", await pageText(gm));
      await gm.click("#slok").catch(() => { });
      await go(gm, `${F}/`); await onBoard(gm); await gm.waitForTimeout(1500);
      ok(!(await gm.$("#slw")) && (await me(gm)).status === 200, "…that device stays signed in and isn't asked again", await pageText(gm));
      const gw = await (await open("windows4")).newPage();
      await go(gw, `${F}/`); await onSignIn(gw); await gw.fill("#u", nm); await gw.fill("#p", pw); await gw.click("#go");
      ok(await onBoard(gw), "…and the new member signs in with that name and password on a computer", await pageText(gw));
    }

    /* ── guest with "Basketball too" (Oct 19) ── */
    const GH = await job("/api/job/test-pass", { kind: "guest", hoops: true, colors: { cbb: { c: "Kentucky|dn" } } });
    const h = await (await open("android2")).newPage();
    await go(h, `${F}/#join=${GH.code}`);
    await h.waitForSelector("#jgo", { timeout: 30000 }); await h.click("#jgo");
    ok(await onBoard(h), "guest link with Basketball too (Android): football board opens", await pageText(h));
    await go(h, `${H}/`);
    ok(await onBoard(h) && new URL(h.url()).hostname === new URL(H).hostname && !/coming soon/i.test(await pageText(h)), "…the basketball board opens through the hop, no password", h.url() + " · " + await pageText(h));
    ok(/Kentucky/.test(await h.evaluate(() => localStorage.getItem("cbbTmC") || "")), "…with the basketball colors picked on the link (Kentucky)", await h.evaluate(() => localStorage.getItem("cbbTmC")));
    await go(h, `${F}/`);
    ok(await onBoard(h) && (await me(h)).status === 200, "…and the football board still works on that one device (one device for both sites)", await pageText(h));
  } finally {
    await browser.close();
    try { const r = await job("/api/job/test-cleanup"); console.log(`cleanup: ${r.removed} test passes removed`) } catch (e) { ok(false, "cleanup", e.message) }
  }
}
/* a crash part-way still reports, so it shows under Needs you instead of only in GitHub (Oct 19: a 30 s page timeout stopped a run silently) */
main().catch(async e => { console.log(`::error title=sign-in check::${e.message}`); try { await job("/api/job/test-cleanup") } catch { }
  try { await job("/api/job/report", { kind: "authcheck", ok: false, message: `sign-in check stopped part-way${ENG ? " (" + ENG.trim() + ")" : ""}: ${String(e.message).slice(0, 300)} · ${results.length - failed}/${results.length} steps had passed`.slice(0, 1200), detail: { results } }) } catch { }
  process.exitCode = 1 });
