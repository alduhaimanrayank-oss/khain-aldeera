import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import express from "express";
import { Server, type Socket } from "socket.io";
import { Room } from "./room.ts";
import { unlock } from "./copy.ts";
import { serveHealth, noteCrash } from "./health.ts";
import { cleanName } from "../shared/names.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express().disable("x-powered-by");
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: process.env.CORS_ORIGIN || "*" },
  maxHttpBufferSize: 1e5, // 100 KB — a game payload is tiny; reject anything larger
  // a phone whose battery died says nothing: notice within ~18s (the usual settings take 45)
  pingInterval: 10_000, pingTimeout: 8_000,
});

// A misbehaving/malicious client must NEVER take the process (and everyone's
// games) down. Log and keep serving instead of dying on an unexpected throw.
const broke = (where: string, e: unknown) => { console.error(`[${where}]`, e); noteCrash({ build: "server", phone: where, text: String(e) }); };
process.on("uncaughtException", (e) => broke("uncaughtException", e));
process.on("unhandledRejection", (e) => broke("unhandledRejection", e));

const rooms = new Map<string, Room>();
const codes = () => new Set(rooms.keys());
const MAX_ROOMS = 1000; // cap concurrent rooms so room-spam can't exhaust memory

// Sweep dead rooms. "Nobody connected" does NOT mean abandoned: on phones, five
// screens locking during the council drops all five sockets at once. An empty room
// therefore waits EMPTY_GRACE_MS for its players to come back; the TTL catches any
// room that merely looks occupied (a page left open on a computer overnight).
const ROOM_TTL_MS = Number(process.env.ROOM_TTL_MS) || 3 * 60 * 60 * 1000;
const EMPTY_GRACE_MS = Number(process.env.EMPTY_GRACE_MS) || 10 * 60 * 1000;
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    const abandoned = room.emptySince != null && now - room.emptySince > EMPTY_GRACE_MS;
    if (abandoned || now - room.lastActivity > ROOM_TTL_MS) { closeRoom(room); console.log(`[sweep] room ${code} ${abandoned ? "abandoned" : "aged out"}`); }
  }
}, Math.min(60 * 1000, EMPTY_GRACE_MS, ROOM_TTL_MS)).unref();
// at the cap, an empty room gives way to people who are actually here
function makeSpace() {
  if (rooms.size < MAX_ROOMS) return;
  const oldest = [...rooms.values()].filter((r) => r.emptySince != null).sort((a, b) => a.emptySince! - b.emptySince!)[0];
  if (oldest) closeRoom(oldest);
}
const ENDED = "الغرفة انتهت. أنشئ غرفة جديدة أو ادخل بكود ثاني.";
function closeRoom(room: Room) {
  if (rooms.get(room.code) === room) rooms.delete(room.code);
  for (const { phone } of room.claims.values()) answer(phone, { ok: false, error: ENDED });
  for (const s of room.seats) if (s.socketId) evict(s.socketId, ENDED);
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
  for (const phone of room.staleClaims()) answer(phone, { ok: false, error: "الاسم مأخوذ، اختر اسم ثاني" });
  const copy = room.lockedCopy();
  for (const s of room.seats) {
    const phone = s.socketId && io.sockets.sockets.get(s.socketId);
    if (!phone) continue;
    // the copy travels only when this phone doesn't have the latest one
    if (phone.data.copy === copy) phone.emit("view", room.viewFor(s.id));
    else { phone.data.copy = copy; phone.emit("view", room.viewFor(s.id), copy); }
  }
  // everyone left on purpose → gone now; everyone merely dropped → the sweep decides
  if (room.seats.length === 0) closeRoom(room);
  room.emptySince = room.seats.some((s) => s.connected) ? null : room.emptySince ?? Date.now();
}
function roomOf(socket: { data: { code?: string } }) {
  return socket.data.code ? rooms.get(socket.data.code) : undefined;
}
// a socket sits in one room: leaving, creating or joining another gives up the old seat
// (or the seat it was asking for)
function leaveRoom(socket: Socket) {
  dropClaim(socket);
  const room = roomOf(socket);
  if (!room) return;
  room.leave(socket.data.playerId);
  socket.data.code = socket.data.playerId = undefined;
  broadcast(room);
}
// One phone can have the game open in two tabs (the invite was tapped twice), and both come back
// when its Wi-Fi does. Each says when it was last looked at, and only the latest has the seat:
// otherwise the tab in the player's hand goes dead, or both act as one player.
function lookedAt(socket: Socket, seen: unknown) { if (typeof seen === "number") socket.data.seen = seen; }
function takeSeat(room: Room, id: string, socket: Socket) {
  if (socket.data.playerId !== id) leaveRoom(socket);
  const tab = io.sockets.sockets.get(room.seats[room.seatOf(id)].socketId ?? "");
  if (tab && tab !== socket) {
    if (socket.data.seen < tab.data.seen) return;
    tab.data.code = tab.data.playerId = undefined;
  }
  room.sit(id, socket.id);
  socket.data.code = room.code;
  socket.data.playerId = id;
  socket.data.copy = undefined; // just sat down: send it the room's copy
}

// ---- after a restart: a phone brings its room back (see copy.ts) ----
// Until this passes, nobody takes over hosting or gets skipped. During an update the old server
// keeps its phones for another minute, so the last ones arrive that much later.
const SETTLE_MS = Number(process.env.SETTLE_MS) || 75 * 1000;
/** Normally the first phone back restores the room. One that arrives with a later moment of the
 *  same room replaces it, and everyone already seated stays seated. */
function bringBack(code: string, id: string, copy: string) {
  const s = unlock(copy);
  if (!s || s.code !== code || Date.now() - s.at > ROOM_TTL_MS || !s.seats.some((x) => x.id === id)) return;
  const now = rooms.get(code);
  if (now ? !now.isBehind(s) : (makeSpace(), rooms.size >= MAX_ROOMS)) return;
  const room = Room.from(s, copy);
  rooms.set(code, room);
  for (const was of now?.seats ?? []) {
    if (!was.socketId) continue;
    if (room.seatOf(was.id) >= 0) room.sit(was.id, was.socketId);
    else evict(was.socketId, NO_SEAT); // the seat changed hands before the restart
  }
  if (now) room.claims = now.claims;
  setTimeout(() => { if (rooms.get(code) === room) { room.settled(); broadcast(room); } }, SETTLE_MS);
  armTimer(room);
  console.log(`[restore] room ${code}, change ${s.rev}`);
}
const NO_SEAT = "مقعدك ما عاد عندك: يا إن المضيف شالك، أو دخلت من جوال ثاني.";
function evict(phone: string, why: string) {
  const socket = io.sockets.sockets.get(phone);
  if (!socket) return;
  socket.emit("kicked", why);
  socket.data.code = socket.data.playerId = undefined;
}
/** The council's countdown: at zero the vote opens by itself (a stale alarm finds nothing to do). */
function armTimer(room: Room) {
  if (room.discussionEndsAt == null) return;
  setTimeout(() => { if (rooms.get(room.code) === room && room.discussionTimeUp()) broadcast(room); }, Math.max(0, room.discussionEndsAt - Date.now()) + 50);
}

// ---- another phone asking for a seated player's name (see Room.addPlayer) ----
function dropClaim(socket: Socket) {
  const room = rooms.get(socket.data.claim);
  socket.data.claim = undefined;
  if (room) { room.dropClaim(socket.id); broadcast(room); }
}
function answer(phone: string, r: { ok: boolean; playerId?: string; error?: string }) {
  const socket = io.sockets.sockets.get(phone);
  if (socket) { socket.data.claim = undefined; socket.emit("seat", r); }
}

io.on("connection", (socket) => {
  // register every handler through one wrapper: rate-limit + try/catch, so a bad
  // payload becomes a logged no-op instead of a crashed server.
  const on = (event: string, handler: (...args: unknown[]) => void) =>
    socket.on(event, (...args: unknown[]) => {
      if (tooFast(socket)) return;
      try { handler(...args); } catch (e) {
        // which room and phase — without it a production error is un-debuggable
        console.error(`room=${socket.data.code ?? "-"} phase=${roomOf(socket)?.phase ?? "-"}`);
        broke(event, e);
      }
    });
  const cbOf = (args: unknown[]) => (typeof args[args.length - 1] === "function" ? (args[args.length - 1] as (r: unknown) => void) : undefined);
  const act = (fn: (room: Room, id: string) => void) => () => {
    const room = roomOf(socket); if (room) { fn(room, socket.data.playerId); broadcast(room); }
  };

  on("host:create", (...args) => {
    const p = (args[0] ?? {}) as { name?: unknown; key?: unknown; seen?: unknown }; const cb = cbOf(args);
    if (!isStr(p.name) || !cleanName(p.name)) return cb?.({ error: "اكتب اسم واضح بحروف أو أرقام" });
    const key = isStr(p.key) ? p.key : randomUUID();
    // the same request again (the line dropped before our answer) → the same room, not a second one
    let room = [...rooms.values()].find((r) => r.seatOf(key) >= 0);
    if (!room) {
      leaveRoom(socket);
      makeSpace();
      if (rooms.size >= MAX_ROOMS) return cb?.({ error: "الخوادم ممتلئة، جرّب بعد شوي" });
      room = new Room(codes(), p.name, key);
      rooms.set(room.code, room);
    }
    lookedAt(socket, p.seen);
    takeSeat(room, key, socket);
    cb?.({ code: room.code, playerId: key });
    broadcast(room);
  });

  on("room:join", (...args) => {
    const p = (args[0] ?? {}) as { code?: unknown; name?: unknown; key?: unknown; seen?: unknown }; const cb = cbOf(args);
    if (!isStr(p.code, 8) || !isStr(p.name)) return cb?.({ ok: false, error: "بيانات غير صحيحة" });
    const room = rooms.get(p.code.toUpperCase().trim());
    // just started: the room may still be on its way here from the server before us (see SETTLE_MS)
    if (!room) return cb?.({ ok: false, error: process.uptime() < 90 ? "ما لقينا الغرفة. إذا الكود صحيح، جرّب بعد دقيقة." : "ما فيه غرفة بهذا الكود" });
    dropClaim(socket);
    lookedAt(socket, p.seen);
    const r = room.addPlayer(p.name, socket.id, isStr(p.key) ? p.key : undefined);
    if (r.ask) { leaveRoom(socket); socket.data.claim = room.code; }
    else if (!r.id) return cb?.({ ok: false, error: r.error });
    else takeSeat(room, r.id, socket);
    cb?.({ ok: !r.ask, ask: r.ask, playerId: r.id });
    broadcast(room);
  });

  on("host:answer", (...args) => {
    const p = (args[0] ?? {}) as { seat?: unknown; yes?: unknown };
    if (!isSeat(p.seat) || typeof p.yes !== "boolean") return;
    const room = roomOf(socket); if (!room) return;
    const claim = room.answerClaim(socket.data.playerId, p.seat, p.yes);
    const phone = claim && io.sockets.sockets.get(claim.phone);
    if (phone && claim.id) takeSeat(room, claim.id, phone);
    if (phone) answer(phone.id, claim.id ? { ok: true, playerId: claim.id } : { ok: false, error: "المضيف ما وافق. إذا إنت شخص ثاني، اختر اسم مختلف." });
    broadcast(room);
  });

  on("room:reconnect", (...args) => {
    const p = (args[0] ?? {}) as { code?: unknown; playerId?: unknown; copy?: unknown; seen?: unknown }; const cb = cbOf(args);
    if (!isStr(p.code, 8) || !isStr(p.playerId, 64)) return cb?.({ ok: false, error: "ما قدرنا نرجّعك" });
    if (isStr(p.copy, 20_000)) bringBack(p.code, p.playerId, p.copy);
    const room = rooms.get(p.code);
    if (!room) return cb?.({ ok: false, error: ENDED });
    if (room.seatOf(p.playerId) < 0) return cb?.({ ok: false, moved: true, error: NO_SEAT });
    lookedAt(socket, p.seen);
    takeSeat(room, p.playerId, socket);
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
    armTimer(r);
  });

  on("host:kick", (...args) => {
    const p = (args[0] ?? {}) as { targetSeat?: unknown };
    if (!isSeat(p.targetSeat)) return;
    const r = roomOf(socket); if (!r) return;
    const phone = r.kick(socket.data.playerId, p.targetSeat);
    if (phone) evict(phone, "طردك المضيف من الغرفة.");
    broadcast(r);
  });

  socket.on("disconnect", () => {
    try {
      dropClaim(socket);
      const room = roomOf(socket);
      if (room) { room.disconnect(socket.id); broadcast(room); }
    } catch (e) { broke("disconnect", e); }
  });
});

// ---- ordinary web requests ----------------------------------------------------
serveHealth(app, rooms);
const PAGE_URL = process.env.PAGE_URL;
if (PAGE_URL) {
  // online, the page has its own address (render.yaml): send whoever opened the server's there
  app.get("/", (req, res) => res.redirect(PAGE_URL + req.url));
} else {
  // on your own computer, this one server does both. Files in assets/ are named after their content
  // → a phone can keep them for good; a missing one is a plain 404, never the page in disguise
  const dist = path.join(__dirname, "..", "dist");
  app.use("/assets", express.static(path.join(dist, "assets"), { immutable: true, maxAge: "1y" }));
  app.use(express.static(dist));
}

const PORT = Number(process.env.PORT) || 3001;
// startup failures must be LOUD: without this, EADDRINUSE falls into the generic
// uncaughtException swallow and the process exits 0 looking like a clean start
httpServer.on("error", (e) => { console.error(`[fatal] cannot listen on :${PORT}`, e); process.exit(1); });
httpServer.listen(PORT, () => console.log(`خائن الديرة online ← http://localhost:${PORT}`));

// hosts send SIGTERM on deploy/restart — shut down cleanly instead of being killed
for (const sig of ["SIGTERM", "SIGINT"] as const) {
  process.on(sig, () => { io.close(); httpServer.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000); });
}
