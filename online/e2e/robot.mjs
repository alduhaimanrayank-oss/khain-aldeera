// Five robot phones play a real round in a real browser, with the page and the game server on
// different addresses, as they are online. On the way the server restarts, a phone dies and its
// owner comes back on another one, and somebody's screen locks during the ending.
//   npm test --prefix e2e        BROWSER=chromium|webkit (Safari's engine) · CHANNEL=chrome uses the installed one
//   LIVE=https://khain.onrender.com plays on the published site instead (and leaves its server alone)
import { chromium, webkit, devices } from "playwright";
import { spawn, execSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import express from "express";

const ONLINE = fileURLToPath(new URL("..", import.meta.url));
const { BROWSER = "chromium", CHANNEL, SHOTS, LIVE } = process.env;
const PAGE = LIVE ?? "http://localhost:4100", GAME = "http://localhost:4101";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (label, ok, got) => { console.log(`${ok ? "OK  " : "FAIL"} ${label}${got === undefined ? "" : ` → ${got}`}`); if (!ok) fails++; };

// ---- the two addresses ----
if (!LIVE) {
  execSync("npm run build:server", { cwd: ONLINE, stdio: ["ignore", "ignore", "inherit"] });
  execSync("npx vite build --outDir e2e/page --emptyOutDir --logLevel warn", { cwd: ONLINE, stdio: "inherit", env: { ...process.env, VITE_SERVER: GAME, SITE_URL: PAGE } });
  express().use(express.static(fileURLToPath(new URL("page", import.meta.url)))).listen(4100);
}
let server;
const startServer = async () => {
  server = spawn(process.execPath, ["dist-server/main.js"], { cwd: ONLINE, stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, PORT: "4101", PAGE_URL: PAGE, ROOM_KEY: "robot", SETTLE_MS: "3000" } });
  while (!(await fetch(`${GAME}/healthz`).then((r) => r.ok, () => false))) await wait(50);
};
const killServer = () => new Promise((r) => { server.once("exit", r); server.kill("SIGKILL"); });

// ---- the phones ----
const browser = await { chromium, webkit }[BROWSER].launch({ channel: CHANNEL });
const errors = [];
let down = false; // while the server is down, failed connections are expected
mkdirSync(new URL("shots", import.meta.url), { recursive: true });
class Phone {
  constructor(name) { this.name = name; }
  async open(path = "/") {
    this.context = await browser.newContext({ ...devices[BROWSER === "webkit" ? "iPhone 14" : "Pixel 7"], locale: "ar-SA" });
    this.page = await this.context.newPage();
    this.page.setDefaultTimeout(15_000);
    this.page.on("pageerror", (e) => { if (!e.message.includes("boom")) errors.push(`${this.name}: ${e.message}`); });
    this.page.on("console", (m) => { if (m.type() === "error" && !(down && /WebSocket|Failed to load|ERR_|access control|could not connect/i.test(m.text()))) errors.push(`${this.name}: ${m.text()}`); });
    await this.page.goto(PAGE + path);
    return this;
  }
  sees(text) { return this.page.getByText(text).first().waitFor(); }
  shows(text) { return this.page.getByText(text).first().isVisible(); }
  tap(label, exact = false) { return this.page.getByRole("button", { name: label, exact }).first().click(); }
  shot(n) { return SHOTS && this.page.screenshot({ path: fileURLToPath(new URL(`shots/${BROWSER}-${n}.png`, import.meta.url)) }); }
  /** What «اعرض فريقي» in the menu says. */
  async team() {
    await this.page.getByRole("button", { name: "القائمة" }).click(); await this.tap("العمليات");
    const t = await this.page.locator(".overlay .team-title").textContent();
    await this.tap("سكّر", true); return t;
  }
  /** Tap whatever the screen offers, until the council opens. */
  async playTurns() {
    for (const end = Date.now() + 60_000; !(await this.shows("مجلس مفتوح")); ) {
      if (Date.now() > end) throw new Error(`${this.name}: the operations never finished`);
      const label = await this.page.evaluate(() => {
        const free = [...document.querySelectorAll(".screen button")].filter((b) => !b.disabled);
        return (free.find((b) => b.matches(".grid .choice")) ?? free.find((b) => /^(افتح|خلّصت|سكّرت|اعتمدت)/.test(b.textContent.trim())))?.textContent.trim();
      });
      if (label) await this.page.getByRole("button", { name: label, exact: true }).first().click({ timeout: 2500 }).catch(() => {}); // the turn moved on meanwhile
      await wait(60);
    }
  }
}

try {
  // the page opens while the game server is still asleep, and a tap waits for it
  down = true;
  const host = await new Phone("راشد").open();
  await host.tap("تخطّي", true); // the tutorial
  await host.page.getByPlaceholder("اسمك").fill("راشد");
  if (!LIVE) { await host.tap("أنشئ غرفة"); await host.sees("نجهّز"); await host.sees("نصحّي اللعبة"); await wait(500); await host.shot("1-waking"); }
  await host.page.reload(); await host.tap("تخطّي", true).catch(() => {});
  check("الاسم المكتوب يبقى بعد تحديث الصفحة", (await host.page.getByPlaceholder("اسمك").inputValue()) === "راشد");
  await host.tap("أنشئ غرفة"); if (!LIVE) await startServer(); await host.page.getByText("كود الغرفة").waitFor({ timeout: 90_000 });
  if (!LIVE) check("الصفحة تفتح والسيرفر نايم، والضغطة ما تضيع", true);
  down = false;
  const code = (await host.page.locator(".code-big").textContent()).trim();

  // four friends scan the code
  const guests = await Promise.all(["نورة", "سعد", "فهد", "هيا"].map(async (name) => {
    const p = await new Phone(name).open(`/?code=${code}`);
    await p.page.getByPlaceholder("اسمك").fill(name); await p.tap("ادخل الغرفة"); await p.tap("تخطّي", true); return p;
  }));
  let all = [host, ...guests]; const [noura, saad, , haya] = guests;
  await host.sees("ابدأ اللعبة بـ 5 لاعبين"); await host.shot("2-lobby"); await host.tap("ابدأ اللعبة");
  await Promise.all(all.map(async (p) => { await p.tap("اعرض فريقي"); await p.tap("متابعة"); }));
  await host.sees("مرحلة العمليات");
  const teams = await Promise.all(all.map((p) => p.team()));
  check("كل واحد شاف فريقه: عميلين وثلاثة جماعة", teams.filter((t) => t === "العملاء").length === 2, teams.join("، "));

  // operations, with the server dying in the middle
  await host.tap("ابدأ العمليات"); const turns = Promise.all(all.map((p) => p.playTurns()));
  await wait(1200); const during = await host.shows("مرحلة العمليات") || await host.shows("مجلس مفتوح");
  if (!LIVE) {
    down = true; await killServer(); await host.sees("انقطع الاتصال"); await wait(400); await host.shot("3-reconnecting"); await startServer();
    await Promise.all(all.map((p) => p.page.locator(".reconnect-banner").waitFor({ state: "detached" }))); down = false;
  }
  await turns;
  check(LIVE ? "العمليات كملت للمجلس" : "السيرفر انطفى بنص العمليات ورجع، والجولة كملت للمجلس", !during);
  check("وكل واحد بفريقه", (await Promise.all(all.map((p) => p.team()))).join() === teams.join());
  await host.shot("4-council");

  // Haya's battery dies; she comes back on another phone and the host lets her in
  await haya.context.close();
  const haya2 = await new Phone("هيا").open(`/?code=${code}`);
  await host.page.waitForFunction(() => document.querySelectorAll(".prow").length === 5);
  for (let i = 0; i < 40; i++) { await haya2.page.getByPlaceholder("اسمك").fill("هيا"); await haya2.tap("ادخل الغرفة"); if (await Promise.race([haya2.sees("سألنا المضيف").then(() => true), haya2.sees("الاسم مأخوذ").then(() => false)])) break; await wait(300); }
  await haya2.shot("5-asking"); await host.sees("جوال ثاني يبي يدخل"); await host.shot("6-claim");
  check("جوال ثاني باسم لاعب: المضيف يُسأل، وما يشوف شي قبل موافقته", !(await noura.shows("جوال ثاني يبي يدخل")) && !(await haya2.shows("مجلس مفتوح")));
  await host.tap("دخّله"); await haya2.sees("مجلس مفتوح"); if (await haya2.page.locator(".onboarding").isVisible()) await haya2.tap("تخطّي", true);
  check("وبعد الموافقة ترجع بفريقها", (await haya2.team()) === teams[4]); all = [...all.slice(0, 4), haya2];

  // the vote and the ending; Saad's screen locks while the coin spins
  await host.tap("ابدأوا التصويت");
  await Promise.all(all.map(async (p) => { await p.sees("مين ينسجن؟"); await p.page.getByRole("button", { name: "نورة" }).click(); await p.sees("صوتك تسجّل"); }));
  const watching = all.filter((p) => p !== saad);
  await Promise.all(watching.map((p) => p.page.evaluate(() => { window.stamps = 0; new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { if (n.matches?.(".stamp") || n.querySelector?.(".stamp")) window.stamps++; }))).observe(document.body, { childList: true, subtree: true }); })));
  await host.tap("اكشف النتيجة"); await host.sees("تم القبض"); await wait(1500);
  await saad.page.goto("about:blank"); await wait(1500); await host.shot("7-coin"); await saad.page.goBack();
  await host.sees("الفايزين"); await wait(600); await host.shot("8-results");
  const stamps = await Promise.all(watching.map((p) => p.page.evaluate(() => window.stamps)));
  check("النهاية تنعرض مرة وحدة حتى لو جوال أحد انقفل", stamps.every((n) => n === 1), stamps.join());
  await saad.sees("تم القبض"); check("واللي رجع يشوف النتيجة", true);

  // another round: nobody's new team shows before they ask for it
  await host.tap("جولة جديدة"); await Promise.all(all.map((p) => p.sees("انطلقت الجولة")));
  check("جولة جديدة: الفرق مخفية لين كل واحد يفتحها", (await Promise.all(all.map((p) => p.page.locator(".team-title").count()))).every((n) => n === 0));
  // …and only the host is offered a restart
  await noura.page.getByRole("button", { name: "القائمة" }).click(); await noura.tap("الإعدادات");
  check("غير المضيف ما يشوف زر الإعادة", !(await noura.shows("إعادة اللعبة")));

  // the page breaks on somebody's phone: we hear about it, without anyone's name
  if (!LIVE) {
    await host.page.route("**/boom.js", (r) => r.fulfill({ contentType: "text/javascript", body: `setTimeout(() => { throw new Error("boom راشد"); })` }));
    await host.page.addScriptTag({ url: `${PAGE}/boom.js` }); await wait(500);
    const status = await fetch(`${GAME}/status`).then((r) => r.json());
    check("خطأ في جوال يوصلنا بدون أسماء", status.playing === 1 && status.players === 5 && status.recent.length === 1 && status.recent[0].text.includes("boom •"), JSON.stringify(status.recent));
  }
} catch (e) {
  fails++; console.log("FAIL", e.message.split("\n").slice(0, 6).join("\n     "));
  let i = 0; for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: fileURLToPath(new URL(`shots/fail-${BROWSER}-${++i}.png`, import.meta.url)) }).catch(() => {});
}
check("ما فيه أي خطأ في المتصفح", errors.length === 0, errors.length ? "\n     " + [...new Set(errors)].join("\n     ") : undefined);
await browser.close(); server?.kill("SIGKILL");
console.log(fails ? `\n❌ ${fails} failure(s) in ${BROWSER}` : `\n✅ a full round in ${BROWSER}`);
process.exit(fails ? 1 : 0);
