// The server restarts in the middle of a round → the phones bring the round back.
import { spawn, type ChildProcess } from "node:child_process";
import { io, type Socket } from "socket.io-client";
process.env.ROOM_KEY = "test key";
const { Room } = await import("./room.ts");
const { lock, unlock } = await import("./copy.ts");
import type { SavedRoom } from "./room.ts";
import type { View } from "../shared/protocol";

let fails = 0;
const check = (label: string, cond: boolean, got?: unknown) => { console.log(`${cond ? "OK  " : "FAIL"} ${label}${got === undefined ? "" : ` → ${got}`}`); if (!cond) fails++; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
type R = InstanceType<typeof Room>;
const views = (r: R) => JSON.stringify(r.seats.map((s) => r.viewFor(s.id)));
const rnd = (n: number) => Math.floor(Math.random() * n);
const table = (n: number) => { const r = new Room(new Set(), "P1"); r.sit(r.hostId, "s0"); for (let i = 1; i < n; i++) r.sit(r.addPlayer(`P${i + 1}`).id!, `s${i}`); return r; };

// ---- 1) any moment of any round comes back exactly as it was ----
{
  let moments = 0, different = 0, sizes = new Set<number>();
  const comesBack = (r: R) => {
    moments++;
    const copy = r.lockedCopy(); sizes.add(copy.length);
    const back = Room.from(unlock(copy)!, copy);
    r.seats.forEach((s, i) => { if (s.socketId) back.sit(back.seats[i].id, s.socketId); });
    back.settled();
    if (views(back) !== views(r) || back.lockedCopy() !== copy) different++;
  };
  for (let g = 0; g < 400; g++) {
    const n = 5 + rnd(6), r = table(n), h = r.hostId; comesBack(r);
    r.start(h); comesBack(r);
    r.seats.forEach((s) => { r.assignReadyFor(s.id); comesBack(r); });
    r.startOperations(h);
    while (r.phase === "operations") {
      const cur = r.currentSeat(), me = r.seats[cur].id, to = (cur + 1 + rnd(n - 1)) % n;
      if (r.player(cur).card.type === "sudfa" || r.player(cur).card.type === "eteraf") { r.opPick(me, to); comesBack(r); r.opAckBy(me); comesBack(r); r.opAckBy(r.seats[to].id); }
      else r.opDone(me);
      comesBack(r);
    }
    r.startVoting(h); r.seats.forEach((s) => { r.castVote(s.id, rnd(n)); comesBack(r); });
    r.showResults(h); comesBack(r);
  }
  check(`كل لحظة ترجع مثل ما كانت (${moments} لحظة)`, different === 0, different ? `${different} مختلفة` : undefined);
  check("حجم النسخة ثابت، ما يلمّح لأي ورقة", sizes.size === 1, [...sizes].join());
}

// ---- 2) a copy can't be read, changed, or used by someone else ----
{
  const r = table(7); r.start(r.hostId); const copy = r.lockedCopy(), s = unlock(copy)!;
  const raw = Buffer.from(copy, "base64url").toString("latin1");
  check("النسخة ما تنقرا", !raw.includes("agents") && !raw.includes("P1") && !copy.includes(r.code));
  let accepted = 0;
  for (let i = 0; i < copy.length; i += 7) { const c = copy.slice(0, i) + (copy[i] === "A" ? "B" : "A") + copy.slice(i + 1); if (unlock(c)) accepted++; }
  check("أي تعديل يبطلها", accepted === 0 && !unlock("") && !unlock("x".repeat(3000)) && !unlock(copy.slice(0, -4)), accepted || undefined);
  check("نفس الجولة = نفس النسخة، وتغيير واحد = نسخة جديدة", r.lockedCopy() === copy && (r.assignReadyFor(r.hostId), r.lockedCopy() !== copy) && unlock(r.lockedCopy())!.rev === s.rev + 1);
}

// ---- 3) for real: kill the server, start it again, five phones come back ----
const PORT = 3997, URL = `http://localhost:${PORT}`;
let server: ChildProcess;
const start = async (key = "test key") => {
  server = spawn(process.execPath, ["--import", "tsx", "server/main.ts"], { env: { ...process.env, PORT: String(PORT), ROOM_KEY: key, SETTLE_MS: "1500" }, stdio: ["ignore", "ignore", "inherit"] });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`${URL}/healthz`)).ok) return; } catch { /* not up yet */ } await wait(100); }
  throw new Error("server didn't start");
};
const kill = (how: NodeJS.Signals = "SIGKILL") => new Promise<void>((res) => { server.once("exit", () => res()); server.kill(how); });
const until = async (what: string, ok: () => boolean, ms = 6000) => { const t = Date.now(); while (!ok()) { if (Date.now() - t > ms) { console.error(`timeout: ${what}`); kill().finally(() => process.exit(1)); await wait(9999); } await wait(20); } };
type Reply = { ok?: boolean; code?: string; playerId?: string; error?: string; moved?: boolean };
class Phone {
  s!: Socket; view: View | null = null; copy = ""; id = ""; out = "";
  constructor(public name: string) { this.open(); }
  open() {
    this.view = null; this.out = "";
    this.s = io(URL, { transports: ["websocket"], forceNew: true, reconnectionDelay: 50, reconnectionDelayMax: 100 });
    this.s.on("view", (v: View, copy?: string) => { this.view = v; if (copy) this.copy = copy; });
    this.s.on("kicked", (why: string) => { this.out = why; this.view = null; });
  }
  ask(ev: string, p: object) { return new Promise<Reply>((res) => this.s.emit(ev, p, (r: Reply) => { if (r.playerId) this.id = r.playerId; res(r); })); }
  back(code: string, copy = this.copy) { return this.ask("room:reconnect", { code, playerId: this.id, copy }); }
}
await start();
const all = ["راشد", "نورة", "سعد", "فهد", "هيا"].map((n) => new Phone(n)); const [host, noura, saad, fahad, haya] = all;
const code = (await host.ask("host:create", { name: host.name })).code!;
for (const p of all.slice(1)) await p.ask("room:join", { code, name: p.name });
await until("five in", () => host.view?.players.length === 5);
host.s.emit("host:start"); await until("dealt", () => all.every((p) => p.view?.myTeam));
const teams = all.map((p) => p.view!.myTeam).join();
haya.s.close(); await until("haya away", () => !host.view!.players[4].connected); // asleep: her copy stops here
const early = haya.copy;
noura.s.emit("assign:ready"); saad.s.emit("assign:ready"); await until("two ready", () => all.slice(0, 4).every((p) => p.view!.readyCount === 2));

all.forEach((p) => p.s.close()); await kill(); await start();
haya.open(); const first = await haya.back(code);
check("أول جوال يرجع يرجّع الغرفة، حتى لو نسخته قديمة", first.ok === true && (await until("haya view", () => !!haya.view), haya.view!.readyCount === 0));
noura.open(); await noura.back(code); await until("newest wins", () => haya.view!.readyCount === 2);
check("نسخة أحدث تحل محلها، واللي دخل قبل يبقى", noura.view?.readyCount === 2 && noura.view!.players.filter((p) => p.connected).length === 2);
check("المضيف ما رجع للحين: ما أحد ياخذ مكانه ولا يتخطى أحد", !haya.view!.you.isHost && !noura.view!.you.isHost && !haya.view!.canSkip);
await until("stand-in after settling", () => haya.view!.you.isHost || noura.view!.you.isHost, 4000);
for (const p of [host, saad, fahad]) { p.open(); await p.back(code); }
await until("all back", () => host.view?.players.every((p) => p.connected) === true);
check("الكل رجع، وكل واحد بفريقه، والمضيف مضيف", all.map((p) => p.view!.myTeam).join() === teams && host.view!.you.isHost && host.view!.readyCount === 2);
haya.s.emit("room:reconnect", { code, playerId: haya.id, copy: early }); await wait(150);
check("نسخة قديمة ما ترجّع الجولة لورا", host.view!.readyCount === 2);
for (const p of [host, fahad, haya]) p.s.emit("assign:ready"); await until("ops intro", () => host.view!.phase === "opsIntro");
check("والجولة تكمل عادي", true);

// someone moved to a new phone, then a restart: the old phone comes first with its own copy
saad.s.close(); await until("saad away", () => !host.view!.players[2].connected);
const phone2 = new Phone("سعد"); phone2.s.on("seat", (r: Reply) => { if (r.playerId) phone2.id = r.playerId; });
await phone2.ask("room:join", { code, name: "سعد" }); await until("claim", () => !!host.view!.claims); host.s.emit("host:answer", { seat: 2, yes: true }); await until("moved", () => !!phone2.view);
const mine = [host, noura, fahad, haya, phone2]; mine.forEach((p) => p.s.close()); await kill(); await start();
saad.open(); await saad.back(code); host.open(); await host.back(code); await until("old phone out", () => !!saad.out);
check("الجوال القديم ما ياخذ مقعد انتقل لجوال جديد", !saad.view && (await saad.back(code)).moved === true && (phone2.open(), await phone2.back(code)).ok === true);

// a stranger with somebody else's copy; a wrong key; an old copy
const stranger = new Phone("غريب"); stranger.id = "not-a-seat"; [host, saad, phone2].forEach((p) => p.s.close()); await kill(); await start();
check("نسخة مسروقة ما تفتح غرفة لواحد ماله مقعد", !(await stranger.back(code, host.copy)).ok);
const s = unlock(host.copy)!; const old = lock({ ...s, at: Date.now() - 4 * 3600e3 } as SavedRoom); host.open();
check("نسخة عمرها أربع ساعات انتهت", !(await host.back(code, old)).ok); host.s.close(); await kill(); await start("another key"); host.open();
check("وسيرفر بمفتاح ثاني ما يقبلها", !(await host.back(code)).ok); host.s.close(); await kill(); await start();

// the council's countdown goes on after a restart
host.open(); await host.back(code); await until("host back", () => !!host.view?.you.isHost); host.s.emit("host:startOperations");
await until("ops", () => host.view!.phase === "operations"); await wait(1600);
while (host.view!.phase === "operations") { const t = host.view!.turn!; if (t.mine) { if (host.view!.myCard!.needsPick) { host.s.emit("op:pick", { targetSeat: 1 }); host.s.emit("op:ack"); } else host.s.emit("op:done"); } if (host.view!.canSkip) host.s.emit("host:skip"); await wait(60); }
host.s.emit("host:startTimer", { seconds: 15 }); await until("timer", () => host.view!.discussionSecondsLeft != null);
const left = unlock(host.copy)!; host.s.close(); await kill("SIGTERM"); await start(); host.open(); await host.back(code, lock({ ...left, rev: left.rev, discussionEndsAt: Date.now() + 700 }));
await until("the vote opens by itself", () => host.view?.phase === "voting", 4000);
check("مؤقّت المجلس يكمل بعد إعادة التشغيل", true);

[...all, phone2, stranger].forEach((p) => p.s.close()); await kill();
console.log(fails ? `\n❌ ${fails} failure(s)` : "\n✅ a restart doesn't end the round");
process.exit(fails ? 1 : 0);
