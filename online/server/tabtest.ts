// The page's own connection code (src/net.ts), run as several phones and tabs at once: two tabs that
// share a seat, a phone that slept, an answer lost on the way, a page nobody is looking at.
import net from "node:net";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { build } from "esbuild";
import type { View } from "../shared/protocol";
process.env.PORT = "3987";
await import("./main.ts");

let fails = 0;
const check = (label: string, cond: boolean, got?: unknown) => { console.log(`${cond ? "OK  " : "FAIL"} ${label}${got === undefined ? "" : ` → ${got}`}`); if (!cond) fails++; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (what: string, ok: () => unknown, ms = 6000) => { const t = Date.now(); while (!ok()) { if (Date.now() - t > ms) { console.error(`timeout: ${what}`); process.exit(1); } await wait(15); } return Date.now() - t; };

/** A tab's line to the server. It can drop, stay down, or go silent without the server noticing. */
class Line {
  up = true; silent = false; ends = new Set<net.Socket>(); srv: net.Server;
  constructor(to: number) {
    this.srv = net.createServer((phone) => {
      phone.on("error", () => {});
      if (!this.up) return void phone.destroy();
      const server = net.connect(to, "localhost"); this.ends.add(phone);
      phone.on("data", (d) => server.write(d)); server.on("data", (d) => { if (!this.silent && !phone.destroyed) phone.write(d); });
      phone.on("close", () => { this.ends.delete(phone); if (!this.silent) server.destroy(); });
      server.on("error", () => {}).on("close", () => phone.destroy());
    }).listen(0);
  }
  drop() { for (const e of this.ends) e.destroy(); }
}
class Memory { private m = new Map<string, string>(); getItem(k: string) { return this.m.get(k) ?? null; } setItem(k: string, v: string) { this.m.set(k, v); } removeItem(k: string) { this.m.delete(k); } }

const code = (await build({ entryPoints: ["src/net.ts"], bundle: true, write: false, format: "cjs", platform: "node", logLevel: "error", define: { "import.meta.env.VITE_SERVER": "SERVER", "import.meta.env.DEV": "false", __BUILD__: '"test"' } })).outputFiles[0].text;
const run = new Function("module", "require", "SERVER", "window", "document", "location", "history", "sessionStorage", "localStorage", "fetch", "Date", code);
class Tab {
  net!: typeof import("../src/net"); line!: Line; visible = true; ahead = 0; // how far the phone's clock moved while the page slept
  private heard: Record<string, () => void> = {};
  /** phone = what all of a phone's tabs remember together */
  static async open(phone = new Memory(), { visible = true, to = 3987 } = {}) {
    const t = new Tab(), m = { exports: {} }, line = (t.line = new Line(to)); t.visible = visible;
    if (!line.srv.listening) await once(line.srv, "listening");
    const on = { addEventListener: (e: string, f: () => void) => { t.heard[e] = f; } };
    const clock = Object.assign(function () {}, { now: () => Date.now() + t.ahead });
    run(m, createRequire(import.meta.url), `http://localhost:${(line.srv.address() as net.AddressInfo).port}`, { ...on, matchMedia: () => ({ matches: true }) }, { ...on, get visibilityState() { return t.visible ? "visible" : "hidden"; } },
      { origin: "http://page.test", href: "http://page.test/", pathname: "/", search: "" }, { replaceState() {} }, new Memory(), phone, async () => ({ json: async () => ({ build: "test" }) }), clock);
    t.net = m.exports as Tab["net"];
    if (visible) await until("connected", () => t.on);
    return t;
  }
  get view(): View | null { return this.net.now().view; }
  get on() { return this.net.now().connected; }
  get state() { return this.net.now().entry.state; }
  look() { this.visible = true; this.heard.visibilitychange(); }
  hide() { this.visible = false; this.heard.visibilitychange(); }
  click() { this.heard.focus(); }
}
/** Does this tab hear what happens in the room? */
const hears = async (t: Tab) => { const was = t.view; host.net.emit("host:setAgents", { count: host.view!.agentCount === 1 ? 2 : 1 }); await wait(120); return t.view !== was; };
const saad = () => host.view!.players.find((p) => p.name === "سعد");

const host = await Tab.open(); host.net.createRoom("راشد"); await until("room", () => host.view); const room = host.view!.code;
const phone = new Memory(), a = await Tab.open(phone); a.net.joinRoom(room, "سعد"); await until("in", () => a.view);

// these two need nothing from the room above, so they run alongside
const others = (async () => {
  // ---- a phone that slept on the first screen still thinks it is connected ----
  const rooms = async () => ((await (await fetch("http://localhost:3987/status")).json()) as { rooms: number }).rooms;
  const before = await rooms(), sleepy = await Tab.open(); sleepy.ahead = 60_000; sleepy.net.createRoom("ريم"); await until("room", () => sleepy.view); await wait(300);
  const mine = sleepy.view!.code; sleepy.hide(); sleepy.look(); await wait(300);
  check("صحى الجوال وأنشأ غرفة: غرفة وحدة، وهي نفسها بعد ما يرجع من الواتساب", (await rooms()) === before + 1 && sleepy.view?.code === mine);

  // ---- nobody is looking, nobody is seated: let the free server sleep ----
  const idle = await Tab.open(); idle.hide(); await wait(1200);
  check("صفحة مفتوحة ومنسية تترك السيرفر ينام", !idle.on); idle.look(); await until("back", () => idle.on);
  const unseen = await Tab.open(new Memory(), { visible: false }); await wait(300); unseen.net.createRoom("بدر"); await until("room anyway", () => unseen.view);
  check("ولما يرجع لها أو يضغط تشتغل", true);
  const short = spawn(process.execPath, ["--import", "tsx", "server/main.ts"], { env: { ...process.env, PORT: "3986", ROOM_TTL_MS: "1500" }, stdio: "ignore" });
  for (let i = 0; i < 80 && !(await fetch("http://localhost:3986/healthz").then((r) => r.ok, () => false)); i++) await wait(100);
  const forgotten = await Tab.open(new Memory(), { to: 3986 }); forgotten.net.createRoom("سلمان"); await until("room", () => forgotten.view); forgotten.hide(); await wait(300);
  const stayed = forgotten.on; await until("told it's over", () => !forgotten.view); await wait(300);
  check("غرفة انتهت من زمان: الجوال ينقال له، ويترك السيرفر", stayed && !forgotten.on && forgotten.net.takeNotice().includes("الغرفة انتهت")); short.kill();
})();

// ---- 1) the invite tapped twice: one phone, two tabs, one seat ----
a.hide(); const b = await Tab.open(phone); await until("second tab in", () => b.view);
check("نفس الدعوة بصفحة ثانية: يكمل فيها بدون سؤال", (await hears(b)) && !(await hears(a)) && host.view!.players.length === 2);
/** The Wi-Fi drops for both; `last` is the one that comes back last. */
const blink = async (first: Tab, last: Tab) => { last.line.up = false; first.line.drop(); last.line.drop(); await until("both dropped", () => !first.on && !last.on); await until("first back", () => first.on); last.line.up = true; await until("last back", () => last.on); await wait(150); };
await blink(b, a);
check("انقطع النت والصفحة المخفية رجعت بعدها: اللي بيده تكمّل", await hears(b));
await blink(a, b);
check("وإذا المخفية رجعت قبلها نفس الشي", await hears(b));
b.hide(); a.look(); await wait(100);
check("رجع للصفحة الأولى: تصير هي", (await hears(a)) && !(await hears(b)));
b.look(); await wait(100); a.click(); await wait(100); await blink(a, b);
check("صفحتين مفتوحات جنب بعض: اللي ضغط عليها آخر شي", await hears(a));

// ---- 2) the answer to «ادخل» got lost: the phone asks again, and it's still one seat ----
const nora = await Tab.open(); nora.line.silent = true; nora.net.joinRoom(room, "نورة"); await until("seated", () => host.view!.players.length === 3);
let asked = 0; const watch = setInterval(() => { if (host.view?.claims) asked++; }, 5);
nora.line.drop(); nora.line.silent = false; const took = await until("in after all", () => nora.view);
check("ضاع الرد وهو يدخل: يدخل بدون «الاسم مأخوذ» ولا سؤال للمضيف", took < 3000 && !asked && host.view!.players.length === 3, `${took}ms`);

// ---- 3) mid-round: leaving in one tab, and a new phone let in while it slept ----
b.hide(); const rest = await Promise.all([0, 1].map(() => Tab.open())); rest.forEach((t, i) => t.net.joinRoom(room, ["فهد", "هيا"][i])); await until("five", () => host.view!.players.length === 5);
host.net.emit("host:start"); await until("dealt", () => a.view!.myTeam); const team = a.view!.myTeam;
a.net.leave(); await until("saad left", () => !saad()!.connected); b.line.drop(); await until("hidden tab dropped", () => !b.on); await wait(1200);
check("طلع من صفحة: الصفحة المخفية ما ترجّعه", !saad()!.connected && !b.net.now().seated);
const other = await Tab.open(); other.net.joinRoom(room, "سعد"); await until("host asked", () => host.view!.claims); await until("told to wait", () => other.state === "asking");
other.line.silent = true; host.net.emit("host:answer", { seat: saad()!.seat, yes: true }); await until("answered", () => saad()!.connected); asked = 0;
other.line.drop(); other.line.silent = false; await until("in", () => other.view);
check("المضيف وافق وجوال صاحبنا مقفل: يفتحه ويلقى نفسه داخل", other.view!.you.name === "سعد" && other.view!.myTeam === team && !asked); clearInterval(watch);

await others;
console.log(fails ? `\n❌ ${fails} failure(s)` : "\n✅ tabs, sleeping phones and lost answers");
process.exit(fails ? 1 : 0);
