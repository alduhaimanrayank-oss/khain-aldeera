// Headless test: boots the server, runs 5 socket clients through a full round.
process.env.PORT = "3999";
await import("./main.ts");
await new Promise((r) => setTimeout(r, 400));

import { io, Socket } from "socket.io-client";
import type { View } from "../shared/protocol";

const URL = "http://localhost:3999";
const N = 5;
const done: { resolve: () => void } = { resolve: () => {} };
const finished = new Promise<void>((res) => (done.resolve = res));

function mkClient(idx: number) {
  const s: Socket = io(URL, { transports: ["websocket"] });
  let acted = ""; // phase we last acted on
  let votedSeat = -1;
  let ackedTurn = -1;
  s.on("view", (v: View) => {
    const seat = v.you.seat;
    if (v.phase === "assignments" && acted !== "assignments") { acted = "assignments"; s.emit("assign:ready"); }
    if (v.phase === "opsIntro" && v.you.isHost) s.emit("host:startOperations");
    if (v.phase === "operations") {
      const ti = v.turn?.index ?? -1;
      if (v.turn?.mine) {
        const c = v.myCard;
        if (c?.needsPick && !c.pickedName) { s.emit("op:pick", { targetSeat: (seat + 1) % N }); return; }
        if (c?.type === "eteraf") { /* wait for target */ }
        else if (c?.type === "sudfa") { if (ackedTurn !== ti) { ackedTurn = ti; s.emit("op:ack"); } }
        else s.emit("op:done");
      }
      if ((v.incomingMessage || v.sharedResult) && ackedTurn !== ti) { ackedTurn = ti; s.emit("op:ack"); }
    }
    if (v.phase === "discussion" && v.you.isHost && acted !== "discussion") { acted = "discussion"; setTimeout(() => s.emit("host:startVoting"), 100); }
    if (v.phase === "voting" && votedSeat < 0) { votedSeat = (seat + 1) % N; s.emit("vote:cast", { targetSeat: votedSeat }); }
    if (v.phase === "voting" && v.you.isHost && (v.votedCount ?? 0) >= N) s.emit("host:showResults");
    if (v.phase === "results" && v.you.isHost && acted !== "results") {
      acted = "results";
      const r = v.result!;
      console.log(`SMOKE: انسجن=${r.jailedName ?? "تعادل"} winningTeam=${r.winningTeam}`);
      console.log("rows:", r.rows.map((x) => `${x.name}:${x.team === "agents" ? "ع" : "ج"}/${x.won ? "WIN" : "lose"}`).join("  "));
      if (!r.rows.length) throw new Error("no rows");
      done.resolve();
    }
  });
  return s;
}

const sockets: Socket[] = [];
const host = mkClient(0);
sockets.push(host);
host.emit("host:create", { name: "اللاعب1" }, ({ code }: { code: string }) => {
  console.log("SMOKE: room code =", code);
  for (let i = 1; i < N; i++) {
    const c = mkClient(i);
    sockets.push(c);
    c.emit("room:join", { code, name: "اللاعب" + (i + 1) }, (r: { ok: boolean; error?: string }) => {
      if (!r.ok) throw new Error("join failed: " + r.error);
    });
  }
  // start once everyone's in
  setTimeout(() => host.emit("host:start"), 600);
});

await finished;
console.log("SMOKE: ✅ full round completed");
sockets.forEach((s) => s.close());
setTimeout(() => process.exit(0), 200);
