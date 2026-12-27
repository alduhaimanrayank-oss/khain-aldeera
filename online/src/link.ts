// The phone's line to the game server. Kept apart from the page so the tests hold the
// very same line that phones do.
import { io, type Socket } from "socket.io-client";

export function connectTo(server: string): Socket {
  const LIVE_FIRST = ["websocket", "polling"], PLAIN_FIRST = ["polling", "websocket"];
  const socket = io(server, {
    transports: LIVE_FIRST, tryAllTransports: true,
    timeout: 8000, // one try; a sleeping server or a bad network gets another
    // phones drop and wake all the time: retry briskly instead of backing off to 5s
    reconnectionDelay: 400, reconnectionDelayMax: 2000,
  });
  // Some office and hotel Wi-Fi swallows live connections without a word. After a try that
  // went nowhere, start with ordinary web requests; they turn into a live line where it works.
  socket.on("connect_error", () => { socket.io.opts.transports = PLAIN_FIRST; });
  socket.on("connect", () => { socket.io.engine.once("upgrade", () => { socket.io.opts.transports = LIVE_FIRST; }); });
  return socket;
}
