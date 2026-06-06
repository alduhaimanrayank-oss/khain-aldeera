import { describe, it, expect } from "vitest";
import { dealRound } from "./distribution";
import { computeResults, winningTeamFor } from "./winComputation";
import { createRng, pick, Rng } from "./rng";
import { Player, PlayerId, Team } from "../types";

const NAMES_POOL = ["سعد", "نورة", "فهد", "لمى", "خالد", "منى", "تركي", "ريم", "بدر", "هند"];
const teamOf = (ps: Player[], id: PlayerId): Team => ps.find((p) => p.id === id)!.team;
const opposite = (t: Team): Team => (t === "agents" ? "loyalists" : "agents");

interface GameLog {
  players: Player[];
  agentCount: number;
  counts: Record<PlayerId, number>;
  jailedId: PlayerId | null;
  round: ReturnType<typeof computeResults>;
}

function simulateGame(n: number, rng: Rng): GameLog {
  const names = NAMES_POOL.slice(0, n);
  const { players, agentCount } = dealRound(names, rng);

  // Resolve on-device choices for صدفة حِرجة / اعتراف.
  for (const p of players) {
    if (p.card.type === "sudfa" || p.card.type === "eteraf") {
      const others = players.filter((o) => o.id !== p.id);
      (p.card as { chosenId: PlayerId }).chosenId = pick(others, rng).id;
    }
  }

  // Simulate a vote: the table "piles on" one accused most of the time.
  const accused = pick(players, rng);
  const votes: Record<PlayerId, PlayerId> = {};
  for (const voter of players) {
    const others = players.filter((o) => o.id !== voter.id);
    votes[voter.id] =
      rng() < 0.6 && accused.id !== voter.id ? accused.id : pick(others, rng).id;
  }
  const counts: Record<PlayerId, number> = {};
  for (const t of Object.values(votes)) counts[t] = (counts[t] ?? 0) + 1;
  let max = 0;
  let leaders: PlayerId[] = [];
  for (const [id, c] of Object.entries(counts)) {
    if (c > max) {
      max = c;
      leaders = [id];
    } else if (c === max) leaders.push(id);
  }
  const jailedId = leaders.length === 1 ? leaders[0] : null;
  const round = computeResults(players, jailedId);
  return { players, agentCount, counts, jailedId, round };
}

/** Throws (via expect) if anything about the game is logically inconsistent. */
function assertConsistent(g: GameLog) {
  const { players, agentCount, jailedId, round } = g;
  const n = players.length;

  // structure
  expect(new Set(players.map((p) => p.id)).size).toBe(n);
  expect(players.filter((p) => p.originalTeam === "agents")).toHaveLength(agentCount);

  // no duplicate card types except خبر
  const typeCount: Record<string, number> = {};
  players.forEach((p) => (typeCount[p.card.type] = (typeCount[p.card.type] ?? 0) + 1));
  for (const [t, c] of Object.entries(typeCount)) {
    if (t !== "khabar") expect(c, `dup ${t}`).toBeLessThanOrEqual(1);
  }

  // truthful info + flips
  for (const p of players) {
    const c = p.card;
    if (c.type === "munqalib") {
      expect(p.team).toBe(opposite(p.originalTeam));
      expect(c.flippedTo).toBe(p.team);
    }
    if (c.type === "khabar") expect(teamOf(players, c.aboutPlayerId)).toBe(c.aboutTeam);
    if (c.type === "sayda") {
      expect(teamOf(players, c.pair[0])).toBe(teamOf(players, c.pair[1]));
      expect(teamOf(players, c.pair[0])).toBe(c.sharedTeam);
    }
    if (c.type === "khasmain")
      expect(teamOf(players, c.pair[0])).not.toBe(teamOf(players, c.pair[1]));
  }

  // winning team: الجماعة win iff an agent is jailed; tie → agents
  const wt = jailedId == null ? "agents" : teamOf(players, jailedId) === "agents" ? "loyalists" : "agents";
  // انتحاري spoiler: if the jailed player is an انتحاري, no team wins the round.
  const spoiled =
    jailedId != null && players.find((p) => p.id === jailedId)!.card.type === "intihari";
  expect(round.winningTeam).toBe(spoiled ? "none" : wt);
  expect(winningTeamFor(players, jailedId)).toBe(wt); // pure team rule, unaffected by spoiler

  // every player has a result; winners + losers = n
  expect(round.results).toHaveLength(n);
  const wonMap = new Map(round.results.map((r) => [r.playerId, r.won]));

  for (const p of players) {
    const won = wonMap.get(p.id)!;
    const c = p.card;
    if (c.type === "shakhsana") {
      expect(won).toBe(jailedId != null && c.targetId === jailedId);
    } else if (c.type === "intihari") {
      expect(won).toBe(jailedId != null && p.id === jailedId);
    } else if (c.type === "habib") {
      const beloved = players.find((x) => x.id === c.belovedId)!;
      if (beloved.card.type !== "habib") expect(won).toBe(wonMap.get(beloved.id)!);
    } else {
      // ordinary / team (incl. خائن with new team, خبر, sayda, khasmain, sudfa, eteraf)
      // In a spoiler round no team wins, so all ordinary players lose.
      expect(won).toBe(!spoiled && p.team === wt);
    }
  }
}

describe("full-game simulation (fuzz)", () => {
  it("plays 3000 randomized full games with no logical inconsistencies", () => {
    for (let seed = 0; seed < 3000; seed++) {
      const n = 5 + (seed % 6);
      assertConsistent(simulateGame(n, createRng(seed * 7 + 3)));
    }
  });
});
