// Independent sanity check of BASE-game balance.
// Adds to the floor/ceiling brackets a *realistic skilled-play* model and,
// crucially, the structural driver behind it: how often loyalists can HARD-
// CONFIRM at least one agent from their own truthful cards (khabar/sayda/sudfa/
// eteraf-leak). In this majority-vote game (agents ~ n/3, loyalists majority),
// a single corroborated true agent accusation wins the vote — so P(some loyalist
// can point at a real agent) is the true ceiling of skilled loyalist play.
import { dealRound } from "./src/game/distribution";
import { createRng, Rng } from "./src/game/rng";
import type { Player, Team } from "./src/types";

const NAMES = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const ROUNDS = 40_000;

type Knowledge = { agents: Set<string>; loyalists: Set<string> };

// What each player can be 100% CERTAIN of from their own base-game card.
// sudfa/eteraf are interactive: model the choice as a uniformly-random other
// player (a table with no priors picks blind). eteraf leaks the HOLDER's team
// to the recipient.
function deriveKnowledge(players: Player[], rng: Rng): Map<string, Knowledge> {
  const k = new Map<string, Knowledge>();
  for (const p of players) k.set(p.id, { agents: new Set(), loyalists: new Set([p.id]) });
  const teamOf = new Map(players.map((p) => [p.id, p.team] as const));
  const others = (self: string) => players.filter((q) => q.id !== self).map((q) => q.id);

  for (const p of players) {
    const c = p.card;
    const mine = k.get(p.id)!;
    if (c.type === "khabar") {
      (c.aboutTeam === "agents" ? mine.agents : mine.loyalists).add(c.aboutPlayerId);
    } else if (c.type === "sayda") {
      const set = c.sharedTeam === "agents" ? mine.agents : mine.loyalists;
      set.add(c.pair[0]);
      set.add(c.pair[1]);
    } else if (c.type === "sudfa") {
      // holder learns, for one chosen player, whether "one of you is an agent"
      // (=> that player is an agent, since holder knows own team) or "both same".
      const cand = others(p.id);
      const pick = cand[Math.floor(rng() * cand.length)];
      (teamOf.get(pick) === "agents" ? mine.agents : mine.loyalists).add(pick);
    } else if (c.type === "eteraf") {
      // holder confesses OWN real team to a chosen recipient -> recipient learns it.
      const cand = others(p.id);
      const recip = cand[Math.floor(rng() * cand.length)];
      const rk = k.get(recip)!;
      (p.team === "agents" ? rk.agents : rk.loyalists).add(p.id);
    }
    // khasmain: "these two are opposite" — no CERTAIN single agent. Left as soft.
  }
  return k;
}

const isLoyalist = (players: Player[], id: string) =>
  players.find((p) => p.id === id)!.team === "loyalists";

// Realistic skilled vote. Returns jailedId or null (tie).
//  - Informed loyalists (know a real agent) converge on the agent known by the
//    most loyalists (corroboration) and vote it.
//  - `q` = fraction of UNINFORMED loyalists who back the corroborated true
//    accusation. The rest scatter (each a random target) — noise from agent
//    bluffing.  q=1 => perfect trust; q=0 => uninformed are useless.
//  - Agents frame: each votes a loyalist it is CERTAIN of (safe frame); if it
//    knows none, it votes a random non-self player. (Agents don't know each
//    other, so their frames can scatter or even hit a teammate.)
//  - Plurality wins; ties -> agents (null).
function skilledVote(players: Player[], know: Map<string, Knowledge>, q: number, rng: Rng): string | null {
  const loy = players.filter((p) => p.team === "loyalists");
  const agents = players.filter((p) => p.team === "agents");

  // corroborate: count loyalist "votes of knowledge" per agent id
  const agentSupport = new Map<string, number>();
  const informed: Player[] = [];
  for (const p of loy) {
    const ka = [...know.get(p.id)!.agents].filter((id) => !isSelf(id, p.id));
    if (ka.length) {
      informed.push(p);
      for (const a of ka) agentSupport.set(a, (agentSupport.get(a) ?? 0) + 1);
    }
  }
  const votes = new Map<string, number>();
  const bump = (id: string, n = 1) => votes.set(id, (votes.get(id) ?? 0) + n);

  if (informed.length === 0) {
    // no loyalist can point at a real agent -> agents' frame bloc dominates.
    // Agents frame a known loyalist if possible, else random -> a loyalist (or
    // tie). Model: agents pile on one loyalist target; scattered loyalists.
    for (const ag of agents) {
      const kl = [...know.get(ag.id)!.loyalists].filter((id) => id !== ag.id);
      const target = kl.length ? kl[Math.floor(rng() * kl.length)] : randOther(players, ag.id, rng);
      bump(target);
    }
    for (const p of loy) bump(randOther(players, p.id, rng)); // scatter
    return plurality(votes, rng);
  }

  // A* = most-corroborated real agent
  let target = "";
  let best = -1;
  for (const [id, s] of agentSupport) if (s > best) ((best = s), (target = id));

  // informed loyalists + q-fraction of uninformed loyalists back A*
  const uninformed = loy.filter((p) => !informed.includes(p));
  bump(target, informed.length);
  let scatter = 0;
  for (const p of uninformed) {
    if (rng() < q) bump(target);
    else scatter++;
  }
  for (let i = 0; i < scatter; i++) bump(randOther(players, target, rng));

  // agents frame: pile on a single non-target player (best case for agents:
  // concentrate to threaten a tie). Prefer a known loyalist.
  for (const ag of agents) {
    const kl = [...know.get(ag.id)!.loyalists].filter((id) => id !== ag.id && id !== target);
    const t = kl.length ? kl[0] : randOther2(players, ag.id, target, rng);
    bump(t);
  }
  return plurality(votes, rng);
}

const isSelf = (a: string, b: string) => a === b;
function randOther(players: Player[], self: string, rng: Rng): string {
  const c = players.filter((p) => p.id !== self);
  return c[Math.floor(rng() * c.length)].id;
}
function randOther2(players: Player[], a: string, b: string, rng: Rng): string {
  const c = players.filter((p) => p.id !== a && p.id !== b);
  const pool = c.length ? c : players.filter((p) => p.id !== a);
  return pool[Math.floor(rng() * pool.length)].id;
}
function plurality(votes: Map<string, number>, rng: Rng): string | null {
  let max = -1;
  for (const v of votes.values()) max = Math.max(max, v);
  const top = [...votes.entries()].filter(([, v]) => v === max).map(([id]) => id);
  if (top.length !== 1) return null; // tie -> agents win
  return top[0];
}

// Does at least one loyalist hard-confirm a real agent? (skilled ceiling driver)
function loyalistsHaveHardAgent(players: Player[], know: Map<string, Knowledge>): boolean {
  for (const p of players) {
    if (p.team !== "loyalists") continue;
    for (const a of know.get(p.id)!.agents) if (a !== p.id) return true;
  }
  return false;
}

function loyalistsWin(players: Player[], jailedId: string | null): boolean {
  if (jailedId == null) return false;
  return players.find((p) => p.id === jailedId)!.team === "agents";
}

console.log("BASE game — realistic skilled-play check (الجماعة = loyalist win%)");
console.log("n  ag  floor  P(loyHardAgent)  q=1.0   q=0.7   q=0.5  | agents win = 100-loy");
for (let n = 5; n <= 10; n++) {
  const ag = Math.round(n / 3);
  let floorW = 0, hard = 0, w10 = 0, w07 = 0, w05 = 0;
  const seed0 = n * 100_003 + 1;
  for (let i = 0; i < ROUNDS; i++) {
    const { players } = dealRound(NAMES(n), createRng(seed0 + i), undefined, "base");
    // separate rng streams so models are comparable on the same deal
    const kRng = createRng(seed0 + i + 3_000_000);
    const know = deriveKnowledge(players, kRng);
    if (loyalistsHaveHardAgent(players, know)) hard++;
    // floor: random jail
    const fj = players[Math.floor(createRng(seed0 + i + 7_000_000)() * n)].id;
    if (loyalistsWin(players, fj)) floorW++;
    if (loyalistsWin(players, skilledVote(players, know, 1.0, createRng(seed0 + i + 11_000_000)))) w10++;
    if (loyalistsWin(players, skilledVote(players, know, 0.7, createRng(seed0 + i + 12_000_000)))) w07++;
    if (loyalistsWin(players, skilledVote(players, know, 0.5, createRng(seed0 + i + 13_000_000)))) w05++;
  }
  const pct = (x: number) => ((100 * x) / ROUNDS).toFixed(1).padStart(5);
  console.log(
    `${n}   ${ag}  ${pct(floorW)}       ${pct(hard)}       ${pct(w10)}   ${pct(w07)}   ${pct(w05)}`,
  );
}
