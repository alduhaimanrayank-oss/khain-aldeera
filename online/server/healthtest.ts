// What the server says about itself, and the old address sending people to the new one.
import net from "node:net";
import { spawn } from "node:child_process";
import { io } from "socket.io-client";
process.env.PORT = "3989"; process.env.PAGE_URL = "https://page.test";
await import("./main.ts");
let fails = 0;
const check = (label: string, cond: boolean, got?: unknown) => { console.log(`${cond ? "OK  " : "FAIL"} ${label}${got === undefined ? "" : ` → ${got}`}`); if (!cond) fails++; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const GAME = "http://localhost:3989", OLD = "http://localhost:3988";
await wait(300);

const s = io(GAME, { transports: ["websocket"] });
const { code } = await new Promise<{ code: string }>((res) => s.emit("host:create", { name: "راشد" }, res));
const status = async () => { const r = await fetch(`${GAME}/status`); return { text: await r.clone().text(), ...(await r.json() as { rooms: number; playing: number; players: number; crashes: number; recent: { times: number; text: string }[] }) }; };
const crash = (body: string) => fetch(`${GAME}/crash`, { method: "POST", body, headers: { "content-type": "text/plain;charset=UTF-8" } });
const a = await status();
check("عدد الغرف واللاعبين بدون أسماء ولا أكواد", a.rooms === 1 && a.players === 1 && a.playing === 0 && !a.text.includes(code) && !a.text.includes("راشد"));
await crash(JSON.stringify({ build: "x", phone: "iPhone OS 18", text: "TypeError: boom" })); await crash(JSON.stringify({ build: "x", phone: "iPhone OS 18", text: "TypeError: boom" }));
const odd = await Promise.all([crash("not json"), crash("null"), crash(JSON.stringify({ text: { a: 1 } })), crash("x".repeat(9000))]);
const b = await status();
check("خطأ من جوال ينحسب، والمتكرر سطر واحد", b.recent.some((c) => c.text === "TypeError: boom" && c.times === 2));
check("وكلام فاضي ما يخرب شي", odd.every((r) => r.status === 204 || r.status === 413) && (await fetch(`${GAME}/healthz`)).ok);
for (let i = 0; i < 60; i++) await crash(JSON.stringify({ text: `made up ${i}` }));
const c = await status(); check("ولا أحد يقدر يغرقه", c.recent.length <= 20 && c.crashes <= 30, `${c.crashes}`);
const go = await fetch(`${GAME}/?code=K7PQ`, { redirect: "manual" });
check("من يفتح عنوان السيرفر يروح للصفحة ومعه الكود", go.status === 302 && go.headers.get("location") === "https://page.test/?code=K7PQ");
s.close();

const old = spawn(process.execPath, ["--import", "tsx", "server/moved.ts"], { env: { ...process.env, PORT: "3988", GAME_URL: GAME }, stdio: "ignore" });
for (let i = 0; i < 80 && !(await fetch(`${OLD}/healthz`).then((r) => r.ok, () => false)); i++) await wait(100);
const at = async (path: string) => { const r = await fetch(OLD + path, { redirect: "manual" }); return `${r.status} ${r.headers.get("location")}`; };
check("العنوان القديم يوصّل للجديد ومعه الكود", (await at("/?code=K7PQ")) === "301 https://page.test/?code=K7PQ" && (await at("/")) === "301 https://page.test/", await at("/?code=K7PQ"));
check("وما يوصّل لأي موقع ثاني", (await Promise.all(["//evil.test/?a=1", "/\\evil.test", "/https://evil.test", "/a?next=https://evil.test"].map(at))).every((l) => l.startsWith("301 https://page.test/")));
// what bots ask for: sent raw, because fetch would tidy it up
const raw = (line: string) => new Promise<string>((res) => { const c = net.connect(3988, "localhost", () => c.write(Buffer.from(`${line} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`, "latin1"))); let got = ""; c.on("data", (d) => (got += d)).on("error", () => {}).on("close", () => res(got.split("\r\n")[0])); });
const junk = await Promise.all(["GET //", "GET ///?code=%", "GET /\xe9\xff?code=\xe9", "GET http://[/", "OPTIONS *", "GET /?\\..//", "CONNECT evil.test:443", "HEAD //x:99999"].map(raw));
check("وطلبات البوتات الغريبة ما تطيّحه", (await at("/?code=K7PQ")) === "301 https://page.test/?code=K7PQ", junk.map((l) => l.slice(9, 12) || "-").join(" "));
const tab = io(OLD, { transports: ["websocket"] });
const told = await Promise.all([["host:create", { name: "x" }], ["room:join", { code: "K7PQ", name: "x" }], ["room:reconnect", { code: "K7PQ", playerId: "x" }]].map(([ev, p]) => new Promise<{ ok?: boolean; error?: string }>((res) => tab.emit(ev as string, p, res))));
check("وصفحة قديمة مفتوحة ينقال لها تتحدث", told.every((r) => !r.ok && r.error!.includes("عنوان جديد")));
check("واللي تعرف تتحدث بنفسها تتحدث", ((await (await fetch(`${OLD}/version.json`)).json()) as { build: string }).build === "moved");
tab.close(); old.kill();
console.log(fails ? `\n❌ ${fails} failure(s)` : "\n✅ health and the old address");
process.exit(fails ? 1 : 0);
