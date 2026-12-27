// Regression suite: rejoin from a new tab, مواجهة pick visibility, خبر post-flip truth,
// the flip-aware «اعرض فريقي» peek, AND that hostile payloads can't crash the
// server (the input-validation DoS fix).
import { Room } from "./room.ts";
import type { Player } from "../../src/types";

let fails = 0;
const check = (label: string, cond: boolean, got?: string) => {
  console.log(`${cond ? "OK  " : "FAIL"} ${label}${got ? ` → ${got}` : ""}`);
  if (!cond) fails++;
};

// ---------- Part A: crafted room (خبر / مواجهة / peek / board) ----------
{
  const r = new Room(new Set(), "أول");
  for (const nm of ["منقلبنا", "صدفتي", "رابع", "خامس"]) r.addPlayer(nm);
  const players: Player[] = [
    { id: "p0", name: "أول", team: "loyalists", originalTeam: "loyalists", card: { type: "khabar", aboutPlayerId: "p1", aboutTeam: "agents" } },
    { id: "p1", name: "منقلبنا", team: "agents", originalTeam: "loyalists", card: { type: "munqalib", flippedTo: "agents" } },
    { id: "p2", name: "صدفتي", team: "loyalists", originalTeam: "loyalists", card: { type: "sudfa", chosenId: null } },
    { id: "p3", name: "رابع", team: "agents", originalTeam: "agents", card: { type: "intihari" } },
    { id: "p4", name: "خامس", team: "loyalists", originalTeam: "loyalists", card: { type: "eteraf", chosenId: null } },
  ];
  r.game = { players };
  r.phase = "operations";

  // خبر about the منقلب, read BEFORE his turn → must ALREADY say the new team
  r.order = [0, 1, 2, 3, 4]; r.turn = 0;
  const kb = r.viewFor(r.seats[0].id).myCard!;
  check("خبر قبل الانقلاب يعطي الفريق الجديد (العملاء)", kb.body.includes("العملاء") && kb.teamLogo === "agents", kb.body);

  // مواجهة stays TIME-AWARE: picking the منقلب before his turn compares original teams
  r.order = [2, 1, 0, 3, 4]; r.turn = 0; r.picks.set(2, 1);
  const sd = r.viewFor(r.seats[2].id).myCard!;
  check("مواجهة قبل الانقلاب: اثنينكم جماعة (تبقى لحظية)", !!sd.result?.includes("اثنينكم جماعة"), sd.result ?? "?");

  // peek: BEFORE the منقلب's turn ends → original team, not flipped
  let v1 = r.viewFor(r.seats[1].id);
  check("البيك قبل دوره: الجماعة، بدون flipped", v1.myTeam === "loyalists" && !v1.flipped);

  // peek: AFTER his turn → new team + flipped, NO teammates
  r.turn = 2; // strictly past his position (index 1)
  v1 = r.viewFor(r.seats[1].id);
  check("البيك بعد دوره: العملاء + flipped بدون زملاء", v1.myTeam === "agents" && v1.flipped === true && v1.teammates === undefined);

  // discussion: board shows مواجهة pairing publicly
  r.phase = "discussion";
  const board = r.viewFor(r.seats[0].id).board!;
  check("المجلس: «مواجهة مع منقلبنا»", board[2].detail === "مواجهة مع منقلبنا", board[2].detail);
  v1 = r.viewFor(r.seats[1].id);
  check("البيك في المجلس: flipped", v1.myTeam === "agents" && v1.flipped === true);
}

// ---------- Part B: live sockets (rejoin from a new tab + duplicate names) ----------
process.env.PORT = "3996";
await import("./main.ts");
await new Promise((res) => setTimeout(res, 400));
const { io } = await import("socket.io-client");
import type { View } from "../shared/protocol";
const URL = "http://localhost:3996";

const views = new Map<string, View>();
function client(tag: string) {
  const s = io(URL, { transports: ["websocket"] });
  s.on("view", (v: View) => views.set(tag, v));
  return s;
}
async function waitFor(pred: () => boolean, what: string, ms = 6000) {
  const t0 = Date.now();
  while (!pred()) { if (Date.now() - t0 > ms) throw new Error("timeout: " + what); await new Promise((r) => setTimeout(r, 40)); }
}

const host = client("h");
const code: string = await new Promise((res) => host.emit("host:create", { name: "راشد" }, (r: { code: string }) => res(r.code)));

// duplicate name while seats are still open → rejected by NAME (not room-full)
const first = client("سعد");
await new Promise((res) => first.emit("room:join", { code, name: "سعد" }, res));
const dup = client("dup");
const dupRes: { ok: boolean; error?: string } = await new Promise((res) => dup.emit("room:join", { code, name: "سعد" }, res));
check("الاسم المكرر في اللوبي يترفض", !dupRes.ok && !!dupRes.error?.includes("مأخوذ"), dupRes.error);
dup.close();

const others = [first, ...["نورة", "فهد", "ريم"].map((n) => {
  const c = client(n);
  c.emit("room:join", { code, name: n }, () => {});
  return c;
})];

await waitFor(() => views.get("h")?.players.length === 5, "lobby full");
host.emit("host:start");
await waitFor(() => views.get("h")?.phase === "assignments", "assignments");

// نورة's tab crashes (socket dies, sessionStorage identity lost)
others[1].close();
await waitFor(() => views.get("h")?.players.find((p) => p.name === "نورة")?.connected === false, "نورة disconnected");

// stranger's name mid-game → rejected with guidance
const stranger = client("x");
const sRes: { ok: boolean; error?: string } = await new Promise((res) => stranger.emit("room:join", { code, name: "غريب" }, res));
check("اسم غريب وسط اللعبة يترفض", !sRes.ok, sRes.error);
stranger.close();

// نورة opens a FRESH tab and types the same name → the host is asked, says yes, and she has her seat
const nora2 = client("نورة2");
const seat = new Promise<{ ok: boolean; playerId?: string }>((res) => nora2.on("seat", res));
const rj: { ok: boolean; ask?: boolean } = await new Promise((res) => nora2.emit("room:join", { code, name: "نورة" }, res));
await waitFor(() => !!views.get("h")?.claims?.length, "host asked");
host.emit("host:answer", { seat: views.get("h")!.claims![0].seat, yes: true });
check("نورة ترجع بنفس الاسم بعد موافقة المضيف", !rj.ok && rj.ask === true && (await seat).ok);
await waitFor(() => views.get("نورة2")?.phase === "assignments", "نورة view restored");
check("رجعت بنفس المقعد وبياناتها الخاصة", views.get("نورة2")!.you.name === "نورة" && !!views.get("نورة2")!.myTeam);

// and the game can actually continue: everyone (incl. the reborn tab) readies up
[host, others[0], others[2], others[3], nora2].forEach((s) => s.emit("assign:ready"));
await waitFor(() => views.get("h")?.phase === "opsIntro", "advanced to opsIntro");
check("اللعبة كملت بعد الرجوع (opsIntro)", views.get("h")!.phase === "opsIntro");

[host, ...others.filter((_, i) => i !== 1), nora2].forEach((s) => s.close());

// ---------- Part C: hostile payloads must NOT crash the server (DoS regression) ----------
const hostile = io(URL, { transports: ["websocket"] });
await new Promise((res) => hostile.on("connect", () => res(null)));
const attacks: [string, unknown][] = [
  ["host:create", {}], ["host:create", { name: 123 }], ["room:join", { code: "ABCD" }],
  ["room:join", { code: "ABCD", name: null }], ["op:pick", { targetSeat: "خخ" }], ["op:pick", {}],
  ["vote:cast", { targetSeat: 9999 }], ["vote:cast", undefined], ["host:start", undefined],
  ["room:reconnect", {}], ["room:join", { code: "ABCD", name: "\u200b\u2800" }], ["host:answer", { seat: 0 }], ["host:answer", { seat: 0, yes: true }],
];
for (const [ev, p] of attacks) hostile.emit(ev, p, () => {});
await new Promise((r) => setTimeout(r, 300));
const alive = await fetch(URL + "/healthz").then((r) => r.text()).catch(() => "dead");
check("السيرفر صمد ضد الحمولات الخبيثة (ما مات)", alive === "ok", alive);
hostile.close();

console.log(fails ? `\n❌ ${fails} failure(s)` : "\n✅ all fixes verified");
setTimeout(() => process.exit(fails ? 1 : 0), 200);
