// Regression: phones. A locked screen or a hop to WhatsApp drops the socket, so
// "disconnected" must not cost anyone the room, their seat, or the host role.
process.env.PORT = "3994";
process.env.EMPTY_GRACE_MS = "1500";
await import("./main.ts");
await new Promise((r) => setTimeout(r, 400));
import { io, Socket } from "socket.io-client";
import { Room } from "./room.ts";
import { codeFromScan } from "../src/invite";
import type { View } from "../shared/protocol";

const URL = "http://localhost:3994";
let fails = 0;
const check = (label: string, cond: boolean, got?: string) => { console.log(`${cond ? "OK  " : "FAIL"} ${label}${got ? ` → ${got}` : ""}`); if (!cond) fails++; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(pred: () => boolean, what: string, ms = 5000) {
  const t0 = Date.now(); while (!pred()) { if (Date.now() - t0 > ms) { console.error("timeout: " + what); process.exit(1); } await wait(30); }
}
type Ack = { ok: boolean; error?: string; playerId?: string; code?: string };
class Phone {
  s: Socket; view: View | null = null; views = 0; id = "";
  constructor(public name: string) { this.s = this.open(); }
  private open() { const s = io(URL, { transports: ["websocket"], forceNew: true }); s.on("view", (v: View) => { this.view = v; this.views++; }); return s; }
  ask(ev: string, p: unknown) { return new Promise<Ack>((res) => this.s.emit(ev, p, res)); }
  async create() { const r = await this.ask("host:create", { name: this.name }); this.id = r.playerId!; return r.code!; }
  async join(code: string) { const r = await this.ask("room:join", { code, name: this.name }); if (r.playerId) this.id = r.playerId; return r; }
  sleep() { this.s.close(); this.view = null; }
  async wake(code: string) { this.s = this.open(); return this.ask("room:reconnect", { code, playerId: this.id }); }
}

// ---- 1) the host, alone, goes to WhatsApp to send the code ----
{
  const host = new Phone("راشد"); const code = await host.create();
  host.sleep(); await wait(200);
  const friend = new Phone("نورة"); const r = await friend.join(code);
  check("المضيف طلع للواتساب: صاحبه يمسح الرمز ويدخل", r.ok, r.error);
  await until(() => !!friend.view, "friend view");
  check("والغرفة ما تبقى بدون مضيف وهو برّا", friend.view!.you.isHost);
  const back = await host.wake(code); await until(() => !!host.view, "host back");
  check("المضيف يرجع لغرفته ومعه الاستضافة", back.ok && host.view!.you.isHost);
  await until(() => !friend.view!.you.isHost, "friend steps down");
  host.s.close(); friend.s.close();
}

// ---- 2) five screens lock together during the council ----
{
  const ps = ["أ", "ب", "ج", "د", "هـ"].map((n) => new Phone(n)); const code = await ps[0].create();
  for (const p of ps.slice(1)) await p.join(code);
  await until(() => ps[0].view?.players.length === 5, "5 in lobby");
  ps[0].s.emit("host:start"); await until(() => ps.every((p) => p.view?.phase === "assignments"), "assignments");
  ps.forEach((p) => p.s.emit("assign:ready")); await until(() => ps[0].view?.phase === "opsIntro", "opsIntro");
  ps[0].s.emit("host:startOperations"); await until(() => ps[0].view?.phase === "operations", "operations");
  for (let i = 0; i < 100 && ps[0].view?.phase === "operations"; i++) {
    for (const p of ps) {
      const v = p.view, c = v?.myCard; if (!v?.turn) continue;
      if (v.turn.mine && c?.needsPick && !c.pickedName) p.s.emit("op:pick", { targetSeat: (v.you.seat + 1) % 5 });
      else if (v.turn.mine && !c?.needsPick) p.s.emit("op:done");
      else if (v.incomingMessage || (v.sharedResult && !v.sharedResult.youAcked) || (v.turn.mine && c?.type === "sudfa" && !c.acked)) p.s.emit("op:ack");
    }
    await wait(40);
  }
  await until(() => ps.every((p) => p.view?.phase === "discussion"), "council");
  const before = ps.map((p) => p.view!.myTeam).join();
  ps.forEach((p) => p.sleep()); await wait(400);
  const back = []; for (const p of ps) back.push((await p.wake(code)).ok);
  await until(() => ps.every((p) => !!p.view), "everyone back");
  check("الخمسة تقفلت شاشاتهم بالمجلس: كلهم يرجعون", back.every(Boolean), `${back.filter(Boolean).length}/5`);
  check("ونفس الجولة ونفس الفرق", ps.every((p) => p.view!.phase === "discussion") && ps.map((p) => p.view!.myTeam).join() === before);
  check("والمضيف الأصلي هو المضيف", ps[0].view!.you.isHost && ps.slice(1).every((p) => !p.view!.you.isHost));
  // …but a room nobody returns to is still cleaned up
  ps.forEach((p) => p.sleep()); await wait(3600);
  const late = await ps[0].wake(code);
  check("غرفة ما رجع لها أحد تنحذف بعد المهلة", !late.ok); ps[0].s.close();
}

// ---- 3) «خروج» really leaves ----
{
  const host = new Phone("راشد"), quitter = new Phone("نورة"); const code = await host.create(); await quitter.join(code);
  await until(() => host.view?.players.length === 2, "2 in lobby");
  quitter.s.emit("room:leave"); await until(() => host.view?.players.length === 1, "seat freed");
  const seen = quitter.views; const other = new Phone("فهد"); await other.join(code); await wait(150);
  check("خروج: المقعد يفضى وما ينسحب للغرفة إذا دخل غيره", quitter.views === seen && host.view!.players.length === 2);
  host.s.emit("room:leave"); await until(() => !!other.view?.you.isHost, "host passed on");
  check("خروج المضيف يسلّم الاستضافة", other.view!.you.isHost && other.view!.players.length === 1);
  [host, quitter, other].forEach((p) => p.s.close());
}

// ---- 4) picking someone whose phone is asleep must not freeze the round ----
for (const type of ["sudfa", "eteraf"] as const) {
  const r = new Room(new Set(), "P1"); for (let i = 2; i <= 5; i++) r.addPlayer("P" + i);
  r.start(r.hostId); r.phase = "operations"; r.order = [0, 1, 2, 3, 4]; r.game!.players[0].card = { type, chosenId: null };
  r.opPick(r.seats[0].id, 1); if (type === "sudfa") r.opAckBy(r.seats[0].id); const waiting = r.viewFor(r.hostId).canSkip;
  r.seats[1].connected = false; const stuck = r.viewFor(r.hostId).canSkip; r.hostSkip(r.hostId);
  check(`${type === "sudfa" ? "مواجهة" : "نقطة تفتيش"} مع واحد جواله مقفل: المضيف يقدر يتخطّى`, !waiting && stuck === true && r.turn === 1);
}

// ---- 5) what a scanned QR is allowed to mean ----
{
  const cases: [string, string | null][] = [
    ["https://khain-aldeera.onrender.com/?code=K7PQ", "K7PQ"], ["http://192.168.1.5:3001/?code=k7pq", "K7PQ"], [" K7PQ ", "K7PQ"],
    ["https://example.com/menu", null], ["https://example.com/?code=TOOLONG", null], ["WIFI:S:home;T:WPA;P:1234;;", null], ["javascript:alert(1)", null], ["", null],
  ];
  const wrong = cases.filter(([text, want]) => codeFromScan(text) !== want);
  check("الماسح يقرا كود الغرفة بس، وأي رمز ثاني يتجاهله", wrong.length === 0, wrong.map(([t]) => t).join(" · ") || undefined);
}

console.log(fails ? `\n❌ ${fails} failure(s)` : "\n✅ phones: sleep, wake, leave and scan all work");
setTimeout(() => process.exit(fails ? 1 : 0), 200);
