// Plays several full online games headless; validates the online layer mirrors
// the engine's win logic, and that a mid-game restart works.
process.env.PORT = "3998";
await import("./main.ts");
await new Promise((r) => setTimeout(r, 400));

import { io, Socket } from "socket.io-client";
import type { View, ResultsView } from "../shared/protocol";

const URL = "http://localhost:3998";
const N = 5;

function runGame(opts: { restartOnce?: boolean } = {}): Promise<ResultsView> {
  return new Promise((resolve) => {
    const sockets: Socket[] = [];
    let restarted = false;
    const mk = () => {
      const s = io(URL, { transports: ["websocket"] });
      let acted = "";
      let voted = -1;
      let ackedTurn = -1;
      s.on("view", (v: View) => {
        const seat = v.you.seat;
        if (v.phase === "assignments") {
          // a non-host restarts once, mid-flow, to exercise re-deal
          if (opts.restartOnce && !restarted && !v.you.isHost && seat === 1) { restarted = true; s.emit("room:restart"); return; }
          if (acted !== "assignments" + v.code + restarted) { acted = "assignments" + v.code + restarted; s.emit("assign:ready"); }
        }
        if (v.phase === "opsIntro" && v.you.isHost) s.emit("host:startOperations");
        if (v.phase === "operations") {
          const ti = v.turn?.index ?? -1;
          if (v.turn?.mine) {
            const c = v.myCard;
            if (c?.needsPick && !c.pickedName) { s.emit("op:pick", { targetSeat: (seat + 1) % N }); return; }
            if (c?.type === "eteraf") return; // wait for the chosen player to close the message
            if (c?.type === "sudfa") { if (ackedTurn !== ti) { ackedTurn = ti; s.emit("op:ack"); } return; } // holder confirms the shared screen
            s.emit("op:done"); // passive card
          }
          if ((v.incomingMessage || v.sharedResult) && ackedTurn !== ti) { ackedTurn = ti; s.emit("op:ack"); } // chosen player confirms
        }
        if (v.phase === "discussion" && v.you.isHost && acted !== "disc") { acted = "disc"; setTimeout(() => s.emit("host:startVoting"), 60); }
        if (v.phase === "voting" && voted < 0) { voted = seat === 0 ? 1 : 0; s.emit("vote:cast", { targetSeat: voted }); } // pile on seat 0
        if (v.phase === "voting" && v.you.isHost && (v.votedCount ?? 0) >= N) s.emit("host:showResults");
        if (v.phase === "results" && v.you.isHost) { sockets.forEach((x) => x.close()); resolve(v.result!); }
      });
      return s;
    };
    const host = mk(); sockets.push(host);
    host.emit("host:create", { name: "P1" }, ({ code }: { code: string }) => {
      for (let i = 1; i < N; i++) { const c = mk(); sockets.push(c); c.emit("room:join", { code, name: "P" + (i + 1) }, () => {}); }
      setTimeout(() => host.emit("host:start"), 500);
    });
  });
}

function check(r: ResultsView): string {
  const jailed = r.jailedName ? r.rows.find((x) => x.name === r.jailedName)! : null;
  const expected = !jailed ? "agents" : jailed.cardLabel === "انتحاري" ? "none" : jailed.team === "agents" ? "loyalists" : "agents";
  const ok = r.rows.length === N && r.winningTeam === expected;
  return `${ok ? "OK " : "FAIL"} انسجن=${r.jailedName ?? "تعادل"}${jailed ? `[${jailed.cardLabel}/${jailed.team === "agents" ? "ع" : "ج"}]` : ""} → ${r.winningTeam} (متوقع ${expected})`;
}

let fails = 0;
for (let g = 1; g <= 6; g++) {
  const r = await runGame();
  const line = check(r);
  if (line.startsWith("FAIL")) fails++;
  console.log(`G${g}: ${line}`);
}
console.log("--- restart mid-game test ---");
const rr = await runGame({ restartOnce: true });
console.log("restart game:", check(rr));
if (check(rr).startsWith("FAIL")) fails++;

console.log(fails ? `❌ ${fails} mismatch(es)` : "✅ all games consistent with engine logic");
setTimeout(() => process.exit(fails ? 1 : 0), 200);
