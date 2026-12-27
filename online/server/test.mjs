// All the suites at once (each has its own ports).  npm test · node server/test.mjs seattest linktest
import { spawn } from "node:child_process";
const SUITES = ["seattest", "tabtest", "restarttest", "linktest", "fixtest", "feattest", "phonetest", "agenttest", "healthtest", "smoke", "sim"];
const picked = process.argv.slice(2);
const failed = [];
await Promise.all((picked.length ? picked : SUITES).map((name) => new Promise((done) => {
  const t = Date.now(); let out = "";
  const p = spawn(process.execPath, ["--import", "tsx", `server/${name}.ts`]);
  p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d));
  p.on("exit", (code) => {
    if (code) failed.push(name);
    console.log(`\n── ${name} ${code ? "FAILED" : "ok"} (${((Date.now() - t) / 1000).toFixed(1)}s)\n${out.trim()}`);
    done();
  });
})));
console.log(failed.length ? `\n❌ failed: ${failed.join(", ")}` : "\n✅ every suite passed");
process.exit(failed.length ? 1 : 0);
