// Decompose loyalist identification power: khabar-only vs +sayda +sudfa +eteraf.
import { dealRound } from "./src/game/distribution";
import { createRng } from "./src/game/rng";
import type { Player } from "./src/types";

const NAMES = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const R = 60_000;

const loyHasKhabarAgent = (ps: Player[]) =>
  ps.some((p) => p.team === "loyalists" && p.card.type === "khabar" && p.card.aboutTeam === "agents");
const loyHasSaydaAgents = (ps: Player[]) =>
  ps.some((p) => p.team === "loyalists" && p.card.type === "sayda" && p.card.sharedTeam === "agents");

console.log("n  ag  khabar-only  +sayda(agents)  avg#khabar  avg#loyInfoCards");
for (let n = 5; n <= 10; n++) {
  const ag = Math.round(n / 3);
  let kOnly = 0, kOrSayda = 0, khabars = 0, loyInfo = 0;
  const s0 = n * 100_003 + 1;
  for (let i = 0; i < R; i++) {
    const { players } = dealRound(NAMES(n), createRng(s0 + i), undefined, "base");
    if (loyHasKhabarAgent(players)) kOnly++;
    if (loyHasKhabarAgent(players) || loyHasSaydaAgents(players)) kOrSayda++;
    khabars += players.filter((p) => p.card.type === "khabar").length;
    loyInfo += players.filter(
      (p) => p.team === "loyalists" && ["khabar", "sayda", "khasmain", "sudfa"].includes(p.card.type),
    ).length;
  }
  const pct = (x: number) => ((100 * x) / R).toFixed(1).padStart(5);
  console.log(
    `${n}   ${ag}   ${pct(kOnly)}        ${pct(kOrSayda)}          ${(khabars / R).toFixed(2)}        ${(loyInfo / R).toFixed(2)}`,
  );
}
