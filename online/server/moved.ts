// The site's first address (khain-aldeera.onrender.com). Links people saved or sent still
// open it: it sends them to the page, room code included, and tells a tab that was left
// open to refresh. No game runs here.
import { createServer } from "node:http";
import { Server } from "socket.io";

const PAGE = process.env.PAGE_URL!, GAME = process.env.GAME_URL!;
const MONTH = 30 * 24 * 60 * 60; // browsers remember the way, so the second visit doesn't wait for this server to wake

const http = createServer((req, res) => {
  if (req.url === "/healthz") { res.end("ok"); return; }
  const { search } = new URL(req.url ?? "/", PAGE);
  res.writeHead(301, { location: `${PAGE}/${search}`, "cache-control": `public, max-age=${MONTH}` }).end();
});

const TEXT = "الموقع انتقل لعنوان جديد. أعد تحميل الصفحة وبتوصله.";
new Server(http, { cors: { origin: "*" } }).on("connection", (s) => {
  const reply = (r: unknown) => (...args: unknown[]) => { const cb = args.at(-1); if (typeof cb === "function") cb(r); };
  s.on("host:create", reply({ error: TEXT }));
  s.on("room:join", reply({ ok: false, error: TEXT }));
  s.on("room:reconnect", reply({ ok: false, error: TEXT }));
});

http.listen(Number(process.env.PORT) || 3001, () => console.log(`moved → ${PAGE}`));
void fetch(`${GAME}/healthz`).catch(() => {}); // whoever woke us is on the way to the game: wake it too
