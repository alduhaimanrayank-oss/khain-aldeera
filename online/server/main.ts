import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import path from "node:path";
import express from "express";
import { Server, type Socket } from "socket.io";
import { Room } from "./room.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: process.env.CORS_ORIGIN || "*" },
  maxHttpBufferSize: 1e5, // 100 KB — a game payload is tiny; reject anything larger
});

// A misbehaving/malicious client must NEVER take the process (and everyone's
// games) down. Log and keep serving instead of dying on an unexpected throw.
process.on("uncaughtException", (e) => console.error("[uncaughtException]", e));
process.on("unhandledRejection", (e) => console.error("[unhandledRejection]", e));

const rooms = new Map<string, Room>();
const codes = () => new Set(rooms.keys());
const MAX_ROOMS = 1000; // cap concurrent rooms so room-spam can't exhaust memory

// Sweep dead rooms. "Nobody connected" does NOT mean abandoned: on phones, five
// screens locking during the council drops all five sockets at once. An empty room
// therefore waits EMPTY_GRACE_MS for its players to come back; the TTL catches any
// room that merely looks occupied.
const ROOM_TTL_MS = 2 * 60 * 60 * 1000;
const EMPTY_GRACE_MS = Number(process.env.EMPTY_GRACE_MS) || 10 * 60 * 1000;
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    const abandoned = room.emptySince != null && now - room.emptySince > EMPTY_GRACE_MS;
    if (abandoned || now - room.lastActivity > ROOM_TTL_MS) { rooms.delete(code); console.log(`[sweep] room ${code} ${abandoned ? "abandoned" : "aged out"}`); }
  }
}, Math.min(60 * 1000, EMPTY_GRACE_MS)).unref();
// at the cap, an empty room gives way to people who are actually here
function makeSpace() {
  if (rooms.size < MAX_ROOMS) return;
  const oldest = [...rooms.values()].filter((r) => r.emptySince != null).sort((a, b) => a.emptySince! - b.emptySince!)[0];
  if (oldest) rooms.delete(oldest.code);
}

// ---- input guards: every field crossing the wire is validated before use ----
const isStr = (v: unknown, max = 64): v is string => typeof v === "string" && v.length > 0 && v.length <= max;
const isSeat = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v < 64;

// ---- per-socket rate limit: humans click a few times/sec; drop floods -------
function tooFast(socket: { data: { rl?: { t: number; n: number } } }): boolean {
  const now = Date.now();
  const w = socket.data.rl ?? (socket.data.rl = { t: now, n: 0 });
  if (now - w.t > 1000) { w.t = now; w.n = 0; }
  return ++w.n > 60;
}

function broadcast(room: Room) {
  room.lastActivity = Date.now();
  for (const s of room.seats) {
    if (s.socketId) io.to(s.socketId).emit("view", room.viewFor(s.id));
  }
  // everyone left on purpose → gone now; everyone merely dropped → the sweep decides
  if (room.seats.length === 0) rooms.delete(room.code);
  room.emptySince = room.seats.some((s) => s.connected) ? null : room.emptySince ?? Date.now();
}
function roomOf(socket: { data: { code?: string } }) {
  return socket.data.code ? rooms.get(socket.data.code) : undefined;
}
// a socket sits in one room: leaving, creating or joining another gives up the old seat
function leaveRoom(socket: Socket) {
  const room = roomOf(socket);
  if (!room) return;
  room.leave(socket.data.playerId);
  socket.leave(room.code);
  socket.data.code = socket.data.playerId = undefined;
  broadcast(room);
}

io.on("connection", (socket) => {
  // register every handler through one wrapper: rate-limit + try/catch, so a bad
  // payload becomes a logged no-op instead of a crashed server.
  const on = (event: string, handler: (...args: unknown[]) => void) =>
    socket.on(event, (...args: unknown[]) => {
      if (tooFast(socket)) return;
      try { handler(...args); } catch (e) {
        // room + player context — without it a production error is un-debuggable
        console.error(`[${event}] room=${socket.data.code ?? "-"} player=${socket.data.playerId ?? "-"}`, e);
      }
    });
  const cbOf = (args: unknown[]) => (typeof args[args.length - 1] === "function" ? (args[args.length - 1] as (r: unknown) => void) : undefined);
  const act = (fn: (room: Room, id: string) => void) => () => {
    const room = roomOf(socket); if (room) { fn(room, socket.data.playerId); broadcast(room); }
  };

  on("host:create", (...args) => {
    const p = (args[0] ?? {}) as { name?: unknown }; const cb = cbOf(args);
    if (!isStr(p.name)) return;
    leaveRoom(socket);
    makeSpace();
    if (rooms.size >= MAX_ROOMS) return cb?.({ error: "الخوادم ممتلئة، جرّب بعد شوي" });
    const room = new Room(codes(), p.name);
    rooms.set(room.code, room);
    room.seats[0].socketId = socket.id;
    socket.data.code = room.code;
    socket.data.playerId = room.hostId;
    socket.join(room.code);
    cb?.({ code: room.code, playerId: room.hostId });
    broadcast(room);
  });

  on("room:join", (...args) => {
    const p = (args[0] ?? {}) as { code?: unknown; name?: unknown }; const cb = cbOf(args);
    if (!isStr(p.code, 8) || !isStr(p.name)) return cb?.({ ok: false, error: "بيانات غير صحيحة" });
    const room = rooms.get(p.code.toUpperCase().trim());
    if (!room) return cb?.({ ok: false, error: "ما فيه غرفة بهذا الكود" });
    const r = room.addPlayer(p.name);
    if (!r.ok) return cb?.({ ok: false, error: r.error });
    if (socket.data.playerId !== r.id) leaveRoom(socket);
    const seat = room.seatOf(r.id!);
    room.seats[seat].socketId = socket.id;
    socket.data.code = room.code;
    socket.data.playerId = r.id;
    socket.join(room.code);
    cb?.({ ok: true, playerId: r.id });
    broadcast(room);
  });

  on("room:reconnect", (...args) => {
    const p = (args[0] ?? {}) as { code?: unknown; playerId?: unknown }; const cb = cbOf(args);
    if (!isStr(p.code, 8) || !isStr(p.playerId, 64)) return cb?.({ ok: false, error: "ما قدرنا نرجّعك" });
    const room = rooms.get(p.code.toUpperCase().trim());
    if (!room || !room.reconnect(p.playerId, socket.id)) return cb?.({ ok: false, error: "ما قدرنا نرجّعك" });
    socket.data.code = room.code;
    socket.data.playerId = p.playerId;
    socket.join(room.code);
    cb?.({ ok: true });
    broadcast(room);
  });

  on("room:leave", () => leaveRoom(socket));

  on("host:setAgents", (...args) => {
    const p = (args[0] ?? {}) as { count?: unknown };
    if (typeof p.count !== "number") return;
    const r = roomOf(socket); if (r) { r.setAgents(socket.data.playerId, p.count); broadcast(r); }
  });
  on("host:start", act((r, id) => r.start(id)));
  on("assign:ready", act((r, id) => r.assignReadyFor(id)));
  on("host:startOperations", act((r, id) => r.startOperations(id)));
  on("op:pick", (...args) => {
    const p = (args[0] ?? {}) as { targetSeat?: unknown };
    if (!isSeat(p.targetSeat)) return;
    const r = roomOf(socket); if (r) { r.opPick(socket.data.playerId, p.targetSeat); broadcast(r); }
  });
  on("op:done", act((r, id) => r.opDone(id)));
  on("op:ack", act((r, id) => r.opAckBy(id)));
  on("host:startVoting", act((r, id) => r.startVoting(id)));
  on("vote:cast", (...args) => {
    const p = (args[0] ?? {}) as { targetSeat?: unknown };
    if (!isSeat(p.targetSeat)) return;
    const r = roomOf(socket); if (r) { r.castVote(socket.data.playerId, p.targetSeat); broadcast(r); }
  });
  on("host:showResults", act((r, id) => r.showResults(id)));
  on("host:playAgain", act((r, id) => r.playAgain(id)));
  on("host:toLobby", act((r, id) => r.toLobby(id)));
  on("host:skip", act((r, id) => r.hostSkip(id)));
  on("room:restart", act((r, id) => r.restart(id)));

  on("host:startTimer", (...args) => {
    const p = (args[0] ?? {}) as { seconds?: unknown };
    if (typeof p.seconds !== "number" || !Number.isFinite(p.seconds)) return;
    const r = roomOf(socket); if (!r) return;
    r.startDiscussionTimer(socket.data.playerId, p.seconds);
    broadcast(r);
    if (r.discussionEndsAt != null) {
      // authoritative auto-advance; a stale fire is a no-op (guarded by phase + deadline)
      setTimeout(() => { r.discussionTimeUp(); broadcast(r); }, Math.max(0, r.discussionEndsAt - Date.now()) + 50);
    }
  });

  on("host:kick", (...args) => {
    const p = (args[0] ?? {}) as { targetSeat?: unknown };
    if (!isSeat(p.targetSeat)) return;
    const r = roomOf(socket); if (!r) return;
    const kickedSid = r.kick(socket.data.playerId, p.targetSeat);
    if (kickedSid) {
      io.to(kickedSid).emit("kicked");
      const ks = io.sockets.sockets.get(kickedSid);
      if (ks) { ks.leave(r.code); ks.data.code = undefined; ks.data.playerId = undefined; }
    }
    broadcast(r);
  });

  socket.on("disconnect", () => {
    try {
      const room = roomOf(socket);
      if (room) { room.disconnect(socket.id); broadcast(room); }
    } catch (e) { console.error("[disconnect]", e); }
  });
});

// serve the built client in production (single deploy)
const dist = path.join(__dirname, "..", "dist");
app.use(express.static(dist));
app.get("/healthz", (_req, res) => res.send("ok"));
app.get(/^\/(?!socket\.io).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));

const PORT = Number(process.env.PORT) || 3001;
// startup failures must be LOUD: without this, EADDRINUSE falls into the generic
// uncaughtException swallow and the process exits 0 looking like a clean start
httpServer.on("error", (e) => { console.error(`[fatal] cannot listen on :${PORT}`, e); process.exit(1); });
httpServer.listen(PORT, () => console.log(`خائن الديرة online ← http://localhost:${PORT}`));

// hosts send SIGTERM on deploy/restart — shut down cleanly instead of being killed
for (const sig of ["SIGTERM", "SIGINT"] as const) {
  process.on(sig, () => { io.close(); httpServer.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000); });
}
