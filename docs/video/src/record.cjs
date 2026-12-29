// Records the host cockpit introduction video from the recording-only server (server.mjs, made-up data).
//
//   APP_URL=http://localhost:3222 OUT=/path/to/out node record.cjs
//
// Playwright drives the real cockpit page inside shell.html (pointer, highlight ring, subtitles, title and end
// card) and captures 1920x1080 at 30 fps (a 1536x864 page at 1.25x, so the text is large enough to read in a video) (CDP screencast into ffmpeg). Nothing leaves this machine.
// UNTIL=<cue id> stops after that cue (test runs).
const { chromium } = require("playwright");
const { spawn, execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const cues = require("./script.cjs");

const APP_URL = process.env.APP_URL || "http://localhost:3222";
const OUT = process.env.OUT || path.join(__dirname, "out");
const UNTIL = process.env.UNTIL || "";
const VIDEO = path.join(__dirname, "..");
const CODENAME = "Falcon";
const NOTE = "Lock 3 is fixed. The spare walkie is charging behind the desk. Have a good shift!";
const FEEDBACK = "Could the reset checklist be on this page too?";
fs.mkdirSync(OUT, { recursive: true });

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const cueById = Object.fromEntries(cues.map((c) => [c.id, c]));
const setState = (body) => fetch(APP_URL + "/__video/state", { method: "POST", body: JSON.stringify(body) }).then((r) => r.json());

function audioSeconds(id) {
  const f = path.join(VIDEO, "audio", id + ".mp3");
  if (!fs.existsSync(f)) return null;
  return parseFloat(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString());
}
const speechSeconds = (c) => audioSeconds(c.id) ?? Math.max(1.5, c.text.length / 15 + 0.4);

/** Split a cue into subtitle chunks of at most ~84 characters, on sentence and clause borders. */
function chunksOf(text, seconds) {
  const parts = text.match(/[^.?!]+[.?!]+/g)?.map((s) => s.trim()) ?? [text];
  const out = [];
  for (const p of parts) {
    if (p.length <= 84) { out.push(p); continue; }
    const words = p.split(" "); let line = "";
    for (const w of words) {
      const cut = line.length > 48 && /[,:;]$/.test(line);
      if ((line + " " + w).trim().length > 84 || cut) { out.push(line.trim()); line = w; } else line += " " + w;
    }
    if (line.trim()) out.push(line.trim());
  }
  const merged = [];
  for (const p of out) {
    const last = merged[merged.length - 1];
    if (last && (last + " " + p).length <= 84) merged[merged.length - 1] = last + " " + p; else merged.push(p);
  }
  const total = merged.reduce((n, s) => n + s.length, 0);
  let at = 0;
  return merged.map((s) => { const c = { text: s, at: Math.round(at) }; at += (s.length / total) * seconds * 1000; return c; });
}

(async () => {
  await setState({ day: 1, ringing: false, bootDelay: 4300, incoming: null, outgoing: null });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1536, height: 864 }, deviceScaleFactor: 1.25, locale: "en-GB", timezoneId: "Europe/Amsterdam" });
  // Links to Quinbook and Trello are never followed: nothing in the video leaves the recording server.
  await ctx.route(/^https:\/\/(quinbook\.com|trello\.com)\//, (r) => r.abort());
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror", String(e).slice(0, 200)));
  ctx.on("page", (p) => { if (p !== page) p.close().catch(() => {}); });
  await page.goto(APP_URL + "/__shell");
  await page.evaluate(() => document.fonts.ready);
  const app = page.frameLocator("#app");
  const frame = () => page.frames().find((f) => f.parentFrame() === page.mainFrame());
  const V = (fn, ...args) => page.evaluate(([fn, args]) => window.V[fn](...args), [fn, args]);
  const open = (room) => page.evaluate((u) => (document.querySelector("#app").src = u), `${APP_URL}/${room}`);
  const $ = (sel) => app.locator(sel).first();
  const main = (sel) => $(`.room-full.is-main ${sel}`);

  // ---- helpers ----
  const box = async (loc) => { await loc.waitFor({ state: "visible", timeout: 8000 }); return loc.boundingBox(); };
  const centre = async (loc) => { const b = await box(loc); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  async function point(loc, { move = 520 } = {}) { const c = await centre(loc); await V("finger", c.x, c.y, move); await wait(move + 40); }
  /** Move the pointer to the target, press, click. */
  async function tap(loc, { after = 450, move = 520 } = {}) {
    if (typeof loc === "string") loc = $(loc);
    await point(loc, { move });
    await V("press"); await wait(110);
    await loc.click();
    await wait(after);
  }
  async function hl(loc, tag) {
    if (!loc) return V("hl", null);
    await V("fingerAway"); // a ring points by itself
    if (typeof loc === "string") loc = $(loc);
    const b = await box(loc);
    await V("hl", { x: b.x, y: b.y, w: b.width, h: b.height }, tag || "");
  }
  const type = async (loc, text, delay = 42) => { await loc.click(); await loc.pressSequentially(text, { delay }); };
  const scrollTo = async (sel) => { await frame().evaluate((s) => { if (s) document.querySelector(s).scrollIntoView({ behavior: "smooth", block: "center" }); else window.scrollTo({ top: 0, behavior: "smooth" }); }, sel); await wait(750); };

  // ---- capture: CDP screencast -> ffmpeg at a constant 30 fps ----
  const cdp = await ctx.newCDPSession(page);
  let last = null, t0 = 0, written = 0, capturing = false;
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", "30", "-i", "-",
    "-vf", "scale=1920:1080:flags=lanczos", "-c:v", "libx264", "-preset", "veryfast", "-crf", "15", "-pix_fmt", "yuv420p", path.join(OUT, "raw.mp4")], { stdio: ["pipe", "inherit", "inherit"] });
  cdp.on("Page.screencastFrame", (f) => { last = Buffer.from(f.data, "base64"); cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {}); });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 94, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
  const pump = setInterval(() => { if (!capturing || !last) return; const want = Math.floor(((Date.now() - t0) * 30) / 1000); while (written < want) { ff.stdin.write(last); written++; } }, 15);
  const now = () => Date.now() - t0;
  const timeline = [];
  class Stop extends Error {}
  /** One cue: its subtitles on screen, `fn` runs meanwhile, and the picture holds until the speech is over. */
  async function say(id, fn) {
    const cue = cueById[id]; if (!cue) throw new Error("no cue " + id);
    const seconds = speechSeconds(cue), chunks = chunksOf(cue.text, seconds), start = now();
    await V("chapter", cue.chapter);
    await V("subs", chunks);
    if (fn) await fn();
    const left = seconds * 1000 + 250 - (now() - start);
    if (left > 0) await wait(left);
    await V("subsOff");
    timeline.push({ id, start, speech: seconds, end: now(), chunks });
    console.log(id.padEnd(12), (start / 1000).toFixed(1).padStart(6), "->", (now() / 1000).toFixed(1));
    await wait(300);
    if (UNTIL === id) throw new Stop();
  }

  await V("hook", [["A busy afternoon. Your team is still in the room."], ["The next group needs its start message."], ["The desk phone rings. Who is it?", "ring"], ["And lock 3 is stuck."], ["What if all of that was on one screen?", "gold"]]);
  await wait(600);
  t0 = Date.now(); capturing = true;
  try {
    // ---- 0 · cold open: the moment every host knows, then the title ----
    await wait(500);
    await say("c0-a", () => V("hookShow", 0));
    await say("c0-b", () => V("hookShow", 1));
    await say("c0-c", () => V("hookShow", 2));
    await say("c0-d", () => V("hookShow", 3));
    await say("c0-e", () => V("hookShow", 4));
    await V("card", "titlecard", true); await wait(350); await V("hook", null);
    await say("c0-title");

    // ---- 1 · one page ----
    await say("c1-open", async () => {
      await open("vault"); await wait(250);
      await V("card", "titlecard", false); // the staged loading texts, then the page
      await main(".game.lead").waitFor({ timeout: 15000 });
      await wait(900);
    });
    await say("c1-hub");
    await say("c1-book", () => hl(main(".games"), "Quinbook"));
    await say("c1-roster", () => hl("#top-host", "Roster"));
    await say("c1-phone", () => hl("#missed-calls", "Host desk phone"));
    await say("c1-team", () => hl("#notices", "Team messages"));
    await hl(null);

    // ---- 2 · the room at a glance ----
    await say("c2-now", async () => { await wait(1300); await hl(main(".game.lead")); });
    await say("c2-next", async () => { await hl(main(".reset-row")); await wait(1700); await hl(main(".game.small")); });
    await hl(null);
    await say("c2-rooms", async () => {
      await tap('[data-card="alchemist"]', { after: 2000 });
      await tap('[data-card="architect"]', { after: 1500 });
      await tap('[data-card="vault"]', { after: 300 });
    });
    await say("c2-qb", async () => { const b = main(".game.small .g-qb"); await hl(b); await point(b); });
    await hl(null);

    // ---- 3 · the Vault start messages ----
    await say("c3-click", async () => { await hl(main(".game.small")); await wait(1900); await hl(null); await tap(main(".game.small .g-name"), { after: 600 }); await $("#tel-qrcode svg").waitFor(); });
    await say("c3-steps", async () => { await wait(300); await hl("#gm-head"); });
    await say("c3-time", () => hl("#tel-text"));
    await say("c3-qr", async () => {
      await hl("#tel-qrcode", "Scan with the host desk phone"); await wait(700);
      const data = await frame().evaluate(() => ({ qr: document.querySelector("#tel-qrcode").innerHTML, number: document.querySelector("#tel-num").textContent.trim(), text: document.querySelector("#tel-text").value, clock: document.querySelector("#clock").textContent.trim() }));
      await V("phone", data); await wait(1900);
    });
    await hl(null);
    await say("c3-tap", async () => {
      await V("phoneStep", "chip"); await wait(650);
      const b = await page.locator("#ph-chip").boundingBox();
      await V("finger", b.x + b.width / 2, b.y + b.height / 2, 480); await wait(520);
      await V("press"); await V("phoneStep", "press"); await wait(260);
      await V("phoneStep", "sms"); await wait(500); await V("fingerAway");
      await wait(700); await V("phoneStep", "num"); await wait(2300); await V("phoneStep", "time");
    });
    await say("c3-safe", async () => { await wait(1800); await V("phoneStep", "plain"); await wait(6900); await V("phoneStep", "num"); await wait(1300); await V("phoneStep", "time"); });
    await V("phone", null); await wait(450);
    await say("c3-walkie", async () => { await tap('#tel [data-gm="3"]', { after: 400 }); await point($("#gm-name")); await V("press"); await type($("#gm-name"), CODENAME, 120); await wait(300); await hl("#tel-text"); });
    await say("c3-why", async () => { await wait(900); await hl(null); await tap('#tel [data-gm="0"]'); });
    await say("c3-control", async () => { await wait(1800); await tap("#tel-close"); });
    await say("c3-alch", async () => {
      await tap('[data-card="alchemist"]', { after: 500 });
      await tap('.room-full[data-room="alchemist"] .game .g-name', { after: 600 });
      await $("#tel-qrcode svg").waitFor(); await wait(900);
      await tap("#tel-close", { after: 300 });
      await tap('[data-card="vault"]', { after: 200 });
    });

    // ---- 4 · the host desk phone ----
    await setState({ ringing: true }); // the page polls every 3 s
    await say("c4-ring", async () => { await V("fingerAway"); await $("#live-call:not([hidden])").waitFor({ timeout: 8000 }); await wait(700); await hl("#mc-live"); await wait(2300); await hl("#live-call"); });
    await setState({ ringing: false });
    await hl(null);
    await say("c4-list", async () => { await $("#live-call").waitFor({ state: "hidden", timeout: 8000 }).catch(() => {}); await hl("#missed-calls .mc-list"); await wait(2300); await hl("#missed-calls .mc-row.voicemail"); });
    await hl(null);
    await say("c4-person", async () => { await tap("#missed-calls .mc-row.voicemail .mc-vm", { after: 1300 }); await hl("#tel-pane-hist"); await wait(1500); await hl("#tel-person"); await wait(1400); await hl(null); await tap("#tel-tab-call", { after: 900 }); });
    await tap("#tel-close", { after: 300 });

    // ---- 5 · messages for the team ----
    await say("c5-bar", async () => { await hl("#notices"); await wait(2400); await hl(null); await $("#notices .notice.fault.on").waitFor({ timeout: 10000 }); await tap("#notices .notice.fault.on", { after: 2200 }); });
    await tap('#ntc-dlg button[type="submit"]', { after: 300 });
    await say("c5-env", async () => { await scrollTo(".room-full.is-main .ho-btn"); await hl(main(".later-block .label")); await wait(2200); await hl(null); await tap(main(".ho-btn"), { after: 400 }); });
    await say("c5-write", async () => { await type($("#ho-text"), NOTE, 14); await wait(300); await tap("#ho-save", { after: 1300 }); });
    const outgoing = (await setState({})).outgoing;
    await tap('#ho-dlg button[type="submit"]', { after: 200 });
    // the next morning: the same note arrives for the next host
    await V("fingerAway"); await V("chapter", ""); await V("fade", "The next morning"); await wait(500);
    await setState({ day: 2, bootDelay: 250, incoming: { ...outgoing, readAt: null }, outgoing: null });
    await open("vault");
    await $("#ho-env:not([hidden])").waitFor({ timeout: 15000 });
    await wait(600);
    await V("fade", null);
    await say("c5-next", async () => { await wait(1500); await tap("#ho-card", { after: 1400 }); await $("#ntc-dlg[open]").waitFor(); await wait(1400); });
    await tap('#ntc-dlg button[type="submit"]', { after: 400 });

    // ---- 6 · who to contact ----
    await say("c6-who", async () => { await hl("#contacts"); await wait(3000); await hl(".ct-trello"); });
    await hl(null);

    // ---- 7 · your turn ----
    await V("osShow", -1); await V("card", "oscard", true); await wait(500);
    await say("c7-os", async () => { await wait(2700); await V("osShow", 0); });
    await V("card", "oscard", false); await wait(400);
    await say("c7-more");
    await say("c7-ask", async () => { await wait(1200); await tap("#fb-tab", { after: 500 }); await V("ask", ["What do you <b>repeat</b> every shift?", "What goes <b>wrong</b> easily?", "What would make your work more <b>fun</b>?"]); });
    await say("c7-q1", () => V("askShow", 0));
    await say("c7-q2", () => V("askShow", 1));
    await say("c7-q3", () => V("askShow", 2));
    await wait(500); await V("ask", null);
    await say("c7-send", async () => {
      await type($("#fb-form textarea"), FEEDBACK, 14);
      await type($('#fb-form input[name="name"]'), "Jesse", 40);
      await wait(300);
      await tap('#fb-form button[type="submit"]', { after: 1500 });
    });
    await V("fingerAway");

    // ---- 8 · end card ----
    await V("card", "endcard", true); await wait(600);
    await say("c8-end");
    await wait(1600);
  } catch (e) {
    if (!(e instanceof Stop)) { console.log("FAILED at", (now() / 1000).toFixed(1), "s:", String(e).split("\n").slice(0, 4).join(" | ")); await page.screenshot({ path: path.join(OUT, "fail.png") }); process.exitCode = 1; }
  }
  await wait(400);
  capturing = false; clearInterval(pump);
  await cdp.send("Page.stopScreencast").catch(() => {});
  ff.stdin.end(); await new Promise((r) => ff.on("close", r));
  fs.writeFileSync(path.join(OUT, "timeline.json"), JSON.stringify(timeline, null, 1));
  // subtitles from the timeline
  const ts = (ms) => { const d = new Date(Math.max(0, Math.round(ms))); return d.toISOString().slice(11, 23).replace(".", ","); };
  let n = 1, srt = "";
  for (const c of timeline) c.chunks.forEach((k, i) => { const a = c.start + k.at, b = i + 1 < c.chunks.length ? c.start + c.chunks[i + 1].at : c.start + c.speech * 1000; srt += `${n++}\n${ts(a)} --> ${ts(b)}\n${k.text}\n\n`; });
  fs.writeFileSync(path.join(OUT, "subtitles.srt"), srt);
  // voice-over: lay each cue's audio at the moment its subtitles start
  const voiced = timeline.filter((c) => fs.existsSync(path.join(VIDEO, "audio", c.id + ".mp3")));
  if (voiced.length && process.exitCode !== 1) {
    const args = ["-y", "-loglevel", "error", "-i", path.join(OUT, "raw.mp4")];
    voiced.forEach((c) => args.push("-i", path.join(VIDEO, "audio", c.id + ".mp3")));
    const delays = voiced.map((c, i) => `[${i + 1}:a]adelay=${Math.round(c.start + 150)}:all=1[a${i}]`).join(";");
    const mix = voiced.map((_, i) => `[a${i}]`).join("") + `amix=inputs=${voiced.length}:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11,apad[a]`;
    args.push("-filter_complex", delays + ";" + mix, "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-shortest", path.join(OUT, "final.mp4"));
    execFileSync("ffmpeg", args, { stdio: "inherit" });
    console.log("voice-over cues", voiced.length, "->", path.join(OUT, "final.mp4"));
  }
  console.log("frames", written, "seconds", (written / 30).toFixed(1));
  await browser.close();
})();
