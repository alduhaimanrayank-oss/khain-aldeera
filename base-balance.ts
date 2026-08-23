// Balance of the BASE game (برقية = خبر tip + 4 revealed ops; no conditional/
// flip/spoiler cards). Win rule is pure: jail an agent → loyalists win; jail a
// loyalist OR tie → agents win. We bracket real play between two models:
//   FLOOR   = random jail (uninformed)
//   CEILING = loyalists always jail a KNOWN agent when their خبر reveals one
// Real skilled play lands between these.
import { dealRound } from "./src/game/distribution";
import { createRng } from "./src/game/rng";
import type { Player } from "./src/types";

const NAMES = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const ROUNDS = 60_000;

// loyalists' known agents: any agent named by a loyalist's خبر (truthful info)
function knownAgents(players: Player[]): Set<string> {
  const known = new Set<string>();
  for (const p of players) {
    if (p.team === "loyalists" && p.card.type === "khabar") {
      const c = p.card as { aboutPlayerId: string; aboutTeam: string };
      if (c.aboutTeam === "agents") known.add(c.aboutPlayerId);
    }
  }
  return known;
}

function loyalistsWin(players: Player[], jailedId: string | null): boolean {
  if (jailedId == null) return false; // tie → agents
  return players.find((p) => p.id === jailedId)!.team === "agents";
}

function run(n: number, model: "floor" | "ceiling", seed0: number): number {
  let loyWins = 0;
  for (let i = 0; i < ROUNDS; i++) {
    const { players } = dealRound(NAMES(n), createRng(seed0 + i), undefined, "base");
    let jailed: string | null;
    if (model === "floor") {
      jailed = players[Math.floor((createRng(seed0 + i + 7_000_000)()) * n)].id; // random
    } else {
      const known = knownAgents(players);
      // ceiling: if loyalists know an agent, they jail one; else random (blind)
      jailed = known.size ? [...known][0] : players[Math.floor((createRng(seed0 + i + 9_000_000)()) * n)].id;
    }
    if (loyalistsWin(players, jailed)) loyWins++;
  }
  return (100 * loyWins) / ROUNDS;
}

console.log("BASE game — الجماعة (loyalist) win %:  floor=random jail · ceiling=jail a known agent");
console.log("n   agents   floor%   ceiling%   (agents win = 100-loyalist%)");
for (let n = 5; n <= 10; n++) {
  const agents = Math.round(n / 3);
  const floor = run(n, "floor", n * 100_003 + 1).toFixed(1);
  const ceil = run(n, "ceiling", n * 100_003 + 1).toFixed(1);
  console.log(`${n}   ${agents}        ${floor.padStart(5)}    ${ceil.padStart(6)}`);
}
