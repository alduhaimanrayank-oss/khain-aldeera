import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import path from "node:path";
import express from "express";
import { Server } from "socket.io";
import { Room } from "./room.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: "*" } });

const rooms = new Map<string, Room>();
const codes = () => new Set(rooms.keys());

function broadcast(room: Room) {
  for (const s of room.seats) {
    if (s.socketId) io.to(s.socketId).emit("view", room.viewFor(s.id));
  }
  // tidy up abandoned rooms (no one connected)
  if (room.seats.length === 0 || room.seats.every((s) => !s.connected)) rooms.delete(room.code);
}
function roomOf(socket: { data: { code?: string } }) {
  return socket.data.code ? rooms.get(socket.data.code) : undefined;
}

io.on("connection", (socket) => {
  socket.on("host:create", ({ name }, cb) => {
    const room = new Room(codes(), name);
    rooms.set(room.code, room);
    room.seats[0].socketId = socket.id;
    socket.data.code = room.code;
    socket.data.playerId = room.hostId;
    socket.join(room.code);
    cb?.({ code: room.code, playerId: room.hostId });
    broadcast(room);
  });

  socket.on("room:join", ({ code, name }, cb) => {
    const room = rooms.get((code || "").toUpperCase().trim());
    if (!room) return cb?.({ ok: false, error: "ما فيه غرفة بهذا الكود" });
    const r = room.addPlayer(name);
    if (!r.ok) return cb?.({ ok: false, error: r.error });
    const seat = room.seatOf(r.id!);
    room.seats[seat].socketId = socket.id;
    socket.data.code = room.code;
    socket.data.playerId = r.id;
    socket.join(room.code);
    cb?.({ ok: true, playerId: r.id });
    broadcast(room);
  });

  socket.on("room:reconnect", ({ code, playerId }, cb) => {
    const room = rooms.get((code || "").toUpperCase().trim());
    if (!room || !room.reconnect(playerId, socket.id)) return cb?.({ ok: false, error: "ما قدرنا نرجّعك" });
    socket.data.code = room.code;
    socket.data.playerId = playerId;
    socket.join(room.code);
    cb?.({ ok: true });
    broadcast(room);
  });

  const act = (fn: (room: Room, id: string) => void) => () => {
    const room = roomOf(socket); if (room) { fn(room, socket.data.playerId); broadcast(room); }
  };
  socket.on("host:setAgents", ({ count }) => { const r = roomOf(socket); if (r) { r.setAgents(socket.data.playerId, count); broadcast(r); } });
  socket.on("host:start", act((r, id) => r.start(id)));
  socket.on("assign:ready", act((r, id) => r.assignReadyFor(id)));
  socket.on("host:startOperations", act((r, id) => r.startOperations(id)));
  socket.on("op:pick", ({ targetSeat }) => { const r = roomOf(socket); if (r) { r.opPick(socket.data.playerId, targetSeat); broadcast(r); } });
  socket.on("op:done", act((r, id) => r.opDone(id)));
  socket.on("op:ack", act((r, id) => r.opAckBy(id)));
  socket.on("host:startVoting", act((r, id) => r.startVoting(id)));
  socket.on("vote:cast", ({ targetSeat }) => { const r = roomOf(socket); if (r) { r.castVote(socket.data.playerId, targetSeat); broadcast(r); } });
  socket.on("host:showResults", act((r, id) => r.showResults(id)));
  socket.on("host:playAgain", act((r, id) => r.playAgain(id)));
  socket.on("host:toLobby", act((r, id) => r.toLobby(id)));
  socket.on("room:restart", act((r, id) => r.restart(id)));

  socket.on("disconnect", () => {
    const room = roomOf(socket);
    if (room) { room.disconnect(socket.id); broadcast(room); }
  });
});

// serve the built client in production (single deploy)
const dist = path.join(__dirname, "..", "dist");
app.use(express.static(dist));
app.get("/healthz", (_req, res) => res.send("ok"));
app.get(/^\/(?!socket\.io).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));

const PORT = Number(process.env.PORT) || 3001;
httpServer.listen(PORT, () => console.log(`خائن الديرة online ← http://localhost:${PORT}`));
