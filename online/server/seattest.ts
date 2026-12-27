// Regression: whose seat is it? Names, a second phone, leavers, and what the host may do.
process.env.PORT = "3993";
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
type Reply = { ok?: boolean; ask?: boolean; moved?: boolean; code?: string; playerId?: string; error?: string };
class Phone {
  s: Socket; view: View | null = null; views = 0; seat: Reply | null = null; id = "";
  constructor(public name: string) { this.s = this.open(); }
  private open() {
    const s = io("http://localhost:3993", { transports: ["websocket"], forceNew: true });
    s.on("view", (v: View) => { this.view = v; this.views++; });
    s.on("seat", (r: Reply) => { this.seat = r; if (r.playerId) this.id = r.playerId; });
    return s;
  }
  ask(ev: string, p: unknown) { return new Promise<Reply>((res) => this.s.emit(ev, p, (r: Reply) => { if (r.playerId) this.id = r.playerId; res(r); })); }
  sleep() { this.s.close(); this.view = null; }
  wake(code: string) { this.s = this.open(); return this.ask("room:reconnect", { code, playerId: this.id }); }
}
const table = (n: number) => { const r = new Room(new Set(), "P1"); for (let i = 2; i <= n; i++) r.addPlayer("P" + i); return r; };
const at = (r: Room): string => r.phase;
const drop = (r: Room, seat: number) => { r.seats[seat].connected = false; r.seats[seat].socketId = null; };

// ---- 1) names: visible, and no two that read the same ----
{
  const r = table(1);
  const no = ["\u200b", "\u2800\u2800", "\u3164", "   ", "...", "\u202e", "ّ"].filter((n) => r.addPlayer(n).id);
  check("اسم ما ينشاف يترفض", no.length === 0 && r.seats.length === 1);
  r.addPlayer("سعد"); r.addPlayer("أحمد"); r.addPlayer("سارة");
  const twins = ["سعد", "سع\u200bد", "ســعد", "سَعْد", "احمد", "ساره", " سعد "].filter((n) => r.addPlayer(n).id);
  check("اسم يشبه اسم موجود يترفض", twins.length === 0 && r.seats.length === 4, twins.join() || undefined);
  check("واسم مختلف فعلًا يدخل", !!r.addPlayer("سعيد").id && !!r.addPlayer("👑").id);
}

// ---- 2) a second phone typing a seated name: the host decides ----
{
  const [host, saad, ...rest] = ["راشد", "سعد", "نورة", "فهد", "ريم"].map((n) => new Phone(n));
  const code = (await host.ask("host:create", { name: host.name })).code!;
  for (const p of [saad, ...rest]) await p.ask("room:join", { code, name: p.name });
  await until(() => host.view?.players.length === 5, "5 in");
  host.s.emit("host:start"); await until(() => !!saad.view?.myTeam, "dealt");
  const oldKey = saad.id, team = saad.view!.myTeam;
  saad.sleep(); await until(() => host.view!.players[1].connected === false, "saad away");

  const thief = new Phone("سعد"); const r1 = await thief.ask("room:join", { code, name: "سعد" });
  await until(() => !!host.view!.claims, "host asked");
  check("جوال ثاني يكتب اسم سعد: ينتظر المضيف وما يشوف شي", r1.ask === true && !r1.playerId && !thief.view);
  check("السؤال يطلع للمضيف بس", host.view!.claims!.length === 1 && host.view!.claims![0].name === "سعد" && rest.every((p) => !p.view!.claims));
  rest[0].s.emit("host:answer", { seat: 1, yes: true }); await wait(120);
  check("غير المضيف ما يقدر يوافق", !thief.seat && !thief.view);
  host.s.emit("host:answer", { seat: 1, yes: false }); await until(() => !!thief.seat, "refused");
  check("المضيف رفض: ما دخل", thief.seat!.ok === false && !thief.view && !host.view!.claims);

  thief.seat = null; await thief.ask("room:join", { code, name: "سعد" }); await until(() => !!host.view!.claims, "asked again");
  const back = await saad.wake(code); await until(() => !!saad.view && !!thief.seat, "owner back");
  check("سعد رجع وهو ينتظر: مقعده له والثاني ينرفض", back.ok === true && saad.view!.myTeam === team && thief.seat!.ok === false && !host.view!.claims);

  saad.sleep(); await until(() => host.view!.players[1].connected === false, "saad away 2");
  const newPhone = new Phone("سعد"); await newPhone.ask("room:join", { code, name: "سعد" }); await until(() => !!host.view!.claims, "asked 3");
  host.s.emit("host:answer", { seat: 1, yes: true }); await until(() => !!newPhone.view, "let in");
  check("المضيف وافق: الجوال الجديد يستلم المقعد وفريقه", newPhone.view!.you.name === "سعد" && newPhone.view!.myTeam === team && newPhone.id !== oldKey);
  const old = await saad.wake(code); saad.s.emit("assign:ready"); await wait(150);
  check("والجوال القديم طلع: ما يشوف ولا يضغط", old.ok === false && old.moved === true && !saad.view && host.view!.readyCount === 0);

  // the creator's own phone died: whoever is hosting meanwhile lets the new one in, and hosting goes back
  host.sleep(); await until(() => [newPhone, ...rest].some((p) => p.view!.you.isHost), "stand-in host");
  const acting = [newPhone, ...rest].find((p) => p.view!.you.isHost)!;
  const host2 = new Phone("راشد"); await host2.ask("room:join", { code, name: "راشد" }); await until(() => !!acting.view!.claims, "stand-in asked");
  acting.s.emit("host:answer", { seat: 0, yes: true }); await until(() => !!host2.view, "host back");
  check("المضيف نفسه غيّر جواله: يرجع ومعه الاستضافة", host2.view!.you.isHost && !acting.view!.you.isHost);

  // same phone, no question: it still has its key
  rest[0].s.emit("room:leave"); await until(() => host2.view!.players[2].connected === false, "noura left");
  const again = new Phone("نورة"); const r2 = await again.ask("room:join", { code, name: "نورة", key: rest[0].id });
  check("نفس الجوال طلع بالغلط: يرجع بدون سؤال", r2.ok === true && !host2.view!.claims);

  // two tabs of one phone: only the newest acts
  const tab = new Phone("فهد"); await tab.ask("room:reconnect", { code, playerId: rest[1].id }); await until(() => !!tab.view, "second tab");
  const seen = rest[1].views; rest[1].s.emit("assign:ready"); await wait(150);
  check("نفس الجوال بصفحتين: الأخيرة بس تلعب", rest[1].views === seen && host2.view!.readyCount === 0);
  [host, saad, thief, newPhone, host2, again, tab, ...rest].forEach((p) => p.s.close());
}
{
  const p = new Phone("x"); const r = await p.ask("host:create", { name: "\u200b\u2800" });
  check("المضيف باسم ما ينشاف: ما تنفتح غرفة", !r.code && !!r.error);
  // an update just went out: the room may still be on the server before this one
  const early = await p.ask("room:join", { code: "ZZZZ", name: "x" }); process.uptime = () => 91; const later = await p.ask("room:join", { code: "ZZZZ", name: "x" });
  check("السيرفر توّه اشتغل: «جرّب بعد دقيقة»، وبعدها «ما فيه غرفة»", early.error!.includes("جرّب بعد دقيقة") && later.error === "ما فيه غرفة بهذا الكود"); p.s.close();
}

// ---- 3) whoever left isn't dealt in again; whoever is just locked is ----
{
  const r = table(8), h = r.hostId; r.start(h); const roundA = r.round;
  r.leave(r.seats[3].id); drop(r, 5);
  check("طلع بنص الجولة: الجولة نفسها تكمل بمقاعدها", r.seats.length === 8);
  r.restart(h);
  check("الجولة الجاية بدونه، واللي جواله مقفل باقي", r.seats.length === 7 && !r.seats.some((s) => s.name === "P4") && r.seats.some((s) => s.name === "P6") && r.game!.players.length === 7 && r.round === roundA + 1);
  r.phase = "results"; r.leave(r.seats[1].id); r.playAgain(h);
  check("وبعد النتائج نفس الشي", at(r) === "assignments" && r.game!.players.length === 6 && !r.seats.some((s) => s.name === "P2"));
  r.phase = "results"; r.leave(r.seats[1].id); r.toLobby(h);
  check("واللوبي ما يعرضه", at(r) === "lobby" && r.seats.length === 5);
  r.start(h); r.leave(r.seats[2].id); r.restart(h);
  check("بقوا أربعة: يرجعون للوبي ينتظرون الخامس", at(r) === "lobby" && r.seats.length === 4 && !r.viewFor(h).canStart);
  const b = table(6); b.start(b.hostId); const key = b.seats[2].id; b.leave(key); b.sit(b.addPlayer("P3", "x", key).id!, "x"); b.restart(b.hostId);
  check("طلع ورجع قبل الجولة الجاية: يلعبها", b.seats.length === 6);
}

// ---- 4) «تخطّي» never cuts off someone who is here ----
{
  const r = table(5), h = r.hostId; r.start(h); r.phase = "voting";
  for (const i of [0, 1, 2]) r.castVote(r.seats[i].id, 4);
  drop(r, 1);
  r.hostSkip(h);
  check("المنقطع مصوّت وغيره باقي يصوّت: ما فيه تخطّي", !r.viewFor(h).canSkip && r.phase === "voting");
  drop(r, 3); r.hostSkip(h);
  check("واحد منقطع وواحد موجود ما صوّتوا: ننتظر الموجود", !r.viewFor(h).canSkip && r.phase === "voting");
  r.castVote(r.seats[4].id, 0);
  check("ما بقى إلا المنقطع: التخطّي يطلع", r.viewFor(h).canSkip === true); r.hostSkip(h);
  check("ويكشف النتيجة", at(r) === "results");

  const o = table(5), oh = o.hostId; o.start(oh); o.phase = "operations"; o.order = [1, 2, 3, 4, 0]; drop(o, 1);
  o.hostSkip(oh); o.hostSkip(oh);
  check("ضغطتين على التخطّي: يتخطى المنقطع بس، مو اللي بعده", o.turn === 1);
}

// ---- 5) restart is the host's, and it starts everyone's screen over ----
{
  const r = table(5); r.start(r.hostId); const deal = r.game;
  check("غير المضيف ما يعيد الجولة", !r.restart(r.seats[1].id) && r.game === deal);
  check("المضيف يعيدها", r.restart(r.hostId) && r.game !== deal && r.viewFor(r.hostId).round === 2);
}

// ---- 6) the creator is gone for good: the role stops wandering ----
{
  const keeps = (r: Room, id: string) => { r.sit(id, "x"); const first = r.isHost(id); r.disconnect("x"); const lent = !r.isHost(id); r.sit(id, "x"); return first && lent && r.isHost(id); };
  const seated = () => { const r = table(4); r.seats.forEach((s, i) => r.sit(s.id, `s${i}`)); return { r, ids: r.seats.map((s) => s.id) }; };
  const k = seated(); k.r.disconnect("s0"); k.r.kick(k.ids[1], 0);
  check("البديل شال مقعد المضيف الأول: الاستضافة ترجع له كل ما رجع", k.r.seats.length === 3 && keeps(k.r, k.ids[1]));
  for (const where of ["lobby", "assignments"] as const) {
    const l = seated(); if (where === "assignments") { l.r.sit(l.r.addPlayer("P5").id!, "s4"); l.r.start(l.ids[0]); }
    for (let i = 1; i < l.r.seats.length; i++) l.r.disconnect(`s${i}`);
    l.r.leave(l.ids[0]); l.r.sit(l.ids[2], "s2"); l.r.sit(l.ids[1], "s1");
    check(`المضيف طلع والباقين جوالاتهم مقفلة (${where === "lobby" ? "باللوبي" : "بنص الجولة"}): أول واحد يرجع يستضيف ويبقى له`, keeps(l.r, l.ids[2]));
  }
  const c = seated(); c.r.disconnect("s2"); c.r.addPlayer("P3", "y", c.ids[3]); c.r.addPlayer("P3", "y", "new key"); c.r.seats[1].id = "new key"; c.r.answerClaim(c.r.hostId, 2, true);
  check("مفتاح واحد ما ياخذ مقعدين", new Set(c.r.seats.map((s) => s.id)).size === 4);
}

console.log(fails ? `\n❌ ${fails} failure(s)` : "\n✅ seats: names, second phones, leavers, skip and restart");
setTimeout(() => process.exit(fails ? 1 : 0), 200);
