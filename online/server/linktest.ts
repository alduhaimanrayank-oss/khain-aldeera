// The phones' own connection code, on networks that swallow or refuse live connections.
import net from "node:net";
process.env.PORT = "3991";
await import("./main.ts");
const { connectTo } = await import("../src/link.ts");

let fails = 0;
const check = (label: string, cond: boolean, got?: unknown) => { console.log(`${cond ? "OK  " : "FAIL"} ${label}${got === undefined ? "" : ` → ${got}`}`); if (!cond) fails++; };
type Mode = "open" | "swallow" | "refuse";
function network(port: number, start: Mode) {
  const n = { mode: start };
  net.createServer((phone) => {
    phone.on("error", () => {});
    phone.once("data", (first) => {
      if (n.mode !== "open" && /^GET [^\r]*transport=websocket/.test(first.toString("latin1"))) {
        if (n.mode === "refuse") phone.end("HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
        return; // swallow: not a word back, ever
      }
      const out = net.connect(3991, "localhost", () => { out.write(first); phone.pipe(out).pipe(phone); });
      out.on("error", () => phone.destroy()); phone.on("close", () => out.destroy());
    });
  }).listen(port);
  return n;
}
const joins = (port: number) => new Promise<{ ms: number; how: string; s: ReturnType<typeof connectTo> }>((res, rej) => {
  const t = Date.now(), s = connectTo(`http://localhost:${port}`);
  s.on("connect", () => s.emit("host:create", { name: "راشد" }, (r: { code?: string }) => { if (r.code) res({ ms: Date.now() - t, how: s.io.engine.transport.name, s }); }));
  setTimeout(() => rej(new Error("never connected")), 25_000);
});
network(3981, "open"); const strict = network(3982, "swallow"); network(3983, "refuse");
const [open, swallow, refuse] = await Promise.all([joins(3981), joins(3982), joins(3983)]);
check("شبكة عادية: اتصال حي على طول", open.how === "websocket" && open.ms < 1500, `${open.ms}ms`);
check("شبكة ترفض الاتصال الحي: يدخل بالطريقة الثانية", refuse.how === "polling" && refuse.ms < 1500, `${refuse.ms}ms`);
check("شبكة تبلع الاتصال الحي بدون رد: يدخل بعد محاولة", swallow.how === "polling" && swallow.ms < 12_000, `${swallow.ms}ms`);
// the same phone leaves that Wi-Fi: back to a live connection
strict.mode = "open"; swallow.s.io.engine.close();
await new Promise((r) => setTimeout(r, 2500));
check("ولما تتحسن الشبكة يرجع للاتصال الحي", swallow.s.connected && swallow.s.io.engine.transport.name === "websocket", swallow.s.io.engine.transport.name);
console.log(fails ? `\n❌ ${fails} failure(s)` : "\n✅ connects on strict networks too");
process.exit(fails ? 1 : 0);
