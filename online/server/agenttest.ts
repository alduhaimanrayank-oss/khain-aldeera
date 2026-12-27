// Regression: the host sets how many عملاء (1–3), and everyone can see the number.
process.env.PORT = "3995";
await import("./main.ts");
await new Promise((r) => setTimeout(r, 400));
import { io, Socket } from "socket.io-client";
import { Room } from "./room.ts";
import type { View } from "../shared/protocol";

let fails = 0;
const check = (label: string, cond: boolean, got?: string) => { console.log(`${cond ? "OK  " : "FAIL"} ${label}${got ? ` → ${got}` : ""}`); if (!cond) fails++; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(pred: () => boolean, what: string, ms = 4000) {
  const t0 = Date.now(); while (!pred()) { if (Date.now() - t0 > ms) { console.error("timeout: " + what); process.exit(1); } await wait(20); }
}

// ---- 1) every table size × every choice, 60 deals each ----
const dealt = (r: Room) => r.game!.players.filter((p) => p.team === "agents").length;
const table = (n: number) => { const r = new Room(new Set(), "P1"); for (let i = 2; i <= n; i++) r.addPlayer("P" + i); return r; };
{
  const bad: string[] = []; let deals = 0;
  for (let n = 5; n <= 10; n++) for (const pick of [null, 1, 2, 3]) {
    const r = table(n), host = r.hostId; if (pick) r.setAgents(host, pick);
    const want = Math.min(pick ?? Math.round(n / 3), n < 7 ? 2 : 3);
    const lobby = r.viewFor(host); r.start(host);
    if (lobby.agentCount !== want || lobby.agentMax !== (n < 7 ? 2 : 3)) bad.push(`${n}/${pick}: lobby says ${lobby.agentCount} of max ${lobby.agentMax}`);
    for (let i = 0; i < 60; i++, deals++) {
      const ps = r.game!.players, on = (id: string) => ps.find((p) => p.id === id)!.team;
      if (dealt(r) !== want) bad.push(`${n}/${pick}: dealt ${dealt(r)}`);
      for (const { card: c } of ps) if ((c.type === "khabar" && on(c.aboutPlayerId) !== c.aboutTeam) || (c.type === "sayda" && on(c.pair[0]) !== on(c.pair[1])) || (c.type === "khasmain" && on(c.pair[0]) === on(c.pair[1]))) bad.push(`${n}/${pick}: false ${c.type}`);
      r.restart(host);
    }
    r.phase = "results"; r.playAgain(host); if (dealt(r) !== want) bad.push(`${n}/${pick}: next round dealt ${dealt(r)}`);
    r.phase = "results"; r.toLobby(host); if (r.viewFor(host).agentCount !== want) bad.push(`${n}/${pick}: lost after the lobby`);
  }
  check(`كل الأعداد ٥–١٠ × (تلقائي، ١، ٢، ٣): العدد صح والمعلومات صادقة (${deals} توزيعة)`, bad.length === 0, bad.slice(0, 5).join(" | ") || undefined);
}
{
  const r = table(8); r.setAgents(r.hostId, 1); r.start(r.hostId); r.phase = "discussion";
  const views = r.seats.map((s) => r.viewFor(s.id)); const lone = views.filter((v) => v.myTeam === "agents");
  check("عميل واحد: يعرف إنه لحاله، والجماعة ما يوصلهم شي", lone.length === 1 && lone[0].teammates?.length === 0 && views.filter((v) => v.teammates).length === 1);
  check("المجلس يقول للكل كم عميل بينهم", views.every((v) => v.agentCount === 1));
}

// ---- 2) over the wire: only the host, only in the lobby, only 1–3 ----
{
  const views = new Map<string, View>();
  const mk = (tag: string): Socket => { const s = io("http://localhost:3995", { transports: ["websocket"], forceNew: true }); s.on("view", (v: View) => views.set(tag, v)); return s; };
  const host = mk("P1"); const code = await new Promise<string>((res) => host.emit("host:create", { name: "P1" }, (r: { code: string }) => res(r.code)));
  const guests = [2, 3, 4, 5, 6, 7, 8].map((i) => { const s = mk("P" + i); s.emit("room:join", { code, name: "P" + i }, () => {}); return s; });
  await until(() => views.get("P1")?.players.length === 8, "8 in");
  const all = (n: number) => views.size === 8 && [...views.values()].every((v) => v.agentCount === n);
  await until(() => all(3), "auto 3"); check("٨ لاعبين بدون اختيار: ٣ عملاء", true);
  host.emit("host:setAgents", { count: 2 }); await until(() => all(2), "all see 2"); check("المضيف يختار ٢ والكل يشوفها", true);
  guests[0].emit("host:setAgents", { count: 1 });
  for (const junk of [0, 4, -1, 1.5, NaN, Infinity, "3", null, {}, undefined]) host.emit("host:setAgents", { count: junk });
  host.emit("host:setAgents"); await wait(250); check("غير المضيف أو قيمة غلط: ما يتغير شي", all(2));
  host.emit("host:setAgents", { count: 3 }); await until(() => all(3), "3");
  guests[6].emit("room:leave"); guests[5].emit("room:leave"); await until(() => views.get("P1")!.players.length === 6, "6 left");
  check("نقصوا إلى ٦: ينزل إلى ٢ عشان الجماعة يبقون أكثر", views.get("P1")!.agentCount === 2);
  host.emit("host:start"); await until(() => views.get("P1")!.phase === "assignments", "started");
  host.emit("host:setAgents", { count: 1 }); await wait(150);
  check("ما يتغير بعد ما تبدأ الجولة", views.get("P1")!.phase === "assignments" && ["P1", "P2", "P3", "P4", "P5", "P6"].filter((p) => views.get(p)!.myTeam === "agents").length === 2);
  [host, ...guests].forEach((s) => s.close());
}

console.log(fails ? `\n❌ ${fails} failure(s)` : "\n✅ agent counts: 1–3 at every table size");
setTimeout(() => process.exit(fails ? 1 : 0), 200);
