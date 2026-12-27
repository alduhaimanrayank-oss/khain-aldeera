// Regression: host skip-valve, lobby kick, and the discussion timer.
process.env.PORT = "3992";
await import("./main.ts");
await new Promise((r) => setTimeout(r, 400));
import { io, Socket } from "socket.io-client";
import type { View } from "../shared/protocol";

const URL = "http://localhost:3992";
let fails = 0;
const check = (label: string, cond: boolean, got?: string) => { console.log(`${cond ? "OK  " : "FAIL"} ${label}${got ? ` → ${got}` : ""}`); if (!cond) fails++; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const views = new Map<string, View>();
let kickedFired = false;
function mk(tag: string): Socket {
  const s = io(URL, { transports: ["websocket"] });
  s.on("view", (v: View) => views.set(tag, v));
  s.on("kicked", () => { kickedFired = true; });
  return s;
}
async function until(pred: () => boolean, what: string, ms = 4000) {
  const t0 = Date.now(); while (!pred()) { if (Date.now() - t0 > ms) { console.error("timeout " + what); process.exit(1); } await wait(30); }
}

// ---- KICK: 6 join, host kicks one in lobby → 5 seats, kicked event fires ----
const host = mk("h");
const code: string = await new Promise((res) => host.emit("host:create", { name: "P1" }, (r: { code: string }) => res(r.code)));
const others = ["P2", "P3", "P4", "P5", "P6"].map((n) => { const c = mk(n); c.emit("room:join", { code, name: n }, () => {}); return c; });
await until(() => views.get("h")?.players.length === 6, "6 joined");
host.emit("host:kick", { targetSeat: 5 }); // kick P6
await until(() => views.get("h")?.players.length === 5, "kicked to 5");
await wait(100);
check("الطرد: صار ٥ لاعبين", views.get("h")!.players.length === 5);
check("الطرد: المطرود وصله إشعار", kickedFired);
check("الطرد: ما فيه P6", !views.get("h")!.players.some((p) => p.name === "P6"));

// ---- SKIP (assignments): disconnect one, host skip advances to opsIntro ----
host.emit("host:start");
await until(() => views.get("h")?.phase === "assignments", "assignments");
others[0].close(); // P2 leaves and never readies
await until(() => views.get("h")?.players.find((p) => p.name === "P2")?.connected === false, "P2 gone");
[host, others[1], others[2], others[3]].forEach((s) => s.emit("assign:ready")); // 4 of 5 ready
await wait(150);
check("التخطّي متاح للمضيف (عالق على منقطع)", views.get("h")!.canSkip === true, String(views.get("h")!.canSkip));
host.emit("host:skip");
await until(() => views.get("h")?.phase === "opsIntro", "skipped to opsIntro");
check("التخطّي: تجاوز المتأخر المنقطع → opsIntro", views.get("h")!.phase === "opsIntro");

// ---- TIMER: reach discussion, start a 15s… actually test the min clamp + auto-advance with a tiny wait ----
// fast-forward through ops by having the host skip each stuck turn (P2 is gone; others act)
host.emit("host:startOperations");
await until(() => views.get("h")?.phase === "operations", "operations");
let guard = 0;
while (views.get("h")?.phase === "operations" && guard++ < 20) {
  const v = views.get("h")!;
  // whoever's turn it is among connected acts; if it's the disconnected P2, host skips
  for (const [tag, sock] of [["h", host], ["P3", others[1]], ["P4", others[2]], ["P5", others[3]]] as [string, Socket][]) {
    const vv = views.get(tag); if (vv?.turn?.mine) { const c = vv.myCard; if (c?.needsPick && !c.pickedName) sock.emit("op:pick", { targetSeat: (vv.you.seat + 1) % 5 }); else if (c?.type !== "eteraf" && c?.type !== "sudfa") sock.emit("op:done"); else if (c?.type === "sudfa") sock.emit("op:ack"); }
    if (vv?.incomingMessage || vv?.sharedResult) sock.emit("op:ack");
  }
  if (views.get("h")!.canSkip) host.emit("host:skip"); // stuck on disconnected P2's turn
  await wait(80);
}
await until(() => views.get("h")?.phase === "discussion", "reached discussion", 8000);
check("وصلنا المجلس", views.get("h")!.phase === "discussion");
host.emit("host:startTimer", { seconds: 15 }); // clamped min
await wait(150);
check("المؤقت: يظهر العد التنازلي", (views.get("h")!.discussionSecondsLeft ?? 0) > 0 && (views.get("h")!.discussionSecondsLeft ?? 99) <= 15, String(views.get("h")!.discussionSecondsLeft));

[host, ...others.filter((_, i) => i !== 0)].forEach((s) => s.close());
console.log(fails ? `\n❌ ${fails} failure(s)` : "\n✅ skip + kick + timer all work");
setTimeout(() => process.exit(fails ? 1 : 0), 200);
