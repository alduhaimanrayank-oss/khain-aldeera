import { describe, it, expect } from "vitest";
import { dealRound } from "./distribution";
import { computeResults } from "./winComputation";
import { createRng, pick, Rng } from "./rng";
import { CARD_LABEL, TEAM_LABEL } from "./labels";
import { Player, PlayerId, Team, isConditionalWin } from "../types";

const NAMES = ["سعد", "نورة", "فهد", "لمى", "خالد", "منى", "تركي", "ريم", "بدر", "هند"];
const teamOf = (ps: Player[], id: PlayerId) => ps.find((p) => p.id === id)!.team;

type VoteMode = "pileOn" | "random" | "tie" | "jailIntihari";

interface Game {
  n: number;
  players: Player[];
  agentCount: number;
  jailedId: PlayerId | null;
  counts: Record<PlayerId, number>;
  round: ReturnType<typeof computeResults>;
}

function play(n: number, rng: Rng, mode: VoteMode): Game {
  const { players, agentCount } = dealRound(NAMES.slice(0, n), rng);
  // resolve on-device picks for صدفة/نقطة تفتيش
  for (const p of players) {
    if (p.card.type === "sudfa" || p.card.type === "eteraf") {
      (p.card as { chosenId: PlayerId }).chosenId = pick(players.filter((o) => o.id !== p.id), rng).id;
    }
  }
  // build votes
  const votes: Record<PlayerId, PlayerId> = {};
  if (mode === "tie") {
    // force a 2-way tie for the top → no one jailed
    votes[players[0].id] = players[1].id;
    votes[players[1].id] = players[0].id;
    for (let i = 2; i < n; i++) votes[players[i].id] = players[i].id; // everyone else self → split
    // ensure top tie: give p0 and p1 one extra each isn't needed; counts: p1:1,p0:1, others self 1 each → all tie → null
  } else if (mode === "jailIntihari") {
    const su = players.find((p) => p.card.type === "intihari");
    const target = su ?? pick(players, rng);
    for (const v of players) votes[v.id] = target.id;
  } else {
    const accused = pick(players, rng);
    for (const v of players) {
      const others = players.filter((o) => o.id !== v.id);
      votes[v.id] =
        mode === "pileOn" && rng() < 0.65 && accused.id !== v.id ? accused.id : pick(others, rng).id;
    }
  }
  const counts: Record<PlayerId, number> = {};
  for (const t of Object.values(votes)) counts[t] = (counts[t] ?? 0) + 1;
  let max = 0;
  let leaders: PlayerId[] = [];
  for (const [id, c] of Object.entries(counts)) {
    if (c > max) { max = c; leaders = [id]; }
    else if (c === max) leaders.push(id);
  }
  const jailedId = leaders.length === 1 ? leaders[0] : null;
  return { n, players, agentCount, jailedId, counts, round: computeResults(players, jailedId) };
}

/** Hard invariants — anything nonsensical throws. */
function validate(g: Game) {
  const { players, agentCount, jailedId, round } = g;
  const n = players.length;
  const won = new Map(round.results.map((r) => [r.playerId, r.won]));
  const jailed = players.find((p) => p.id === jailedId) ?? null;
  const spoiled = jailed?.card.type === "intihari";

  // structure
  expect(new Set(players.map((p) => p.id)).size).toBe(n);
  expect(players.filter((p) => p.originalTeam === "agents")).toHaveLength(agentCount);
  expect(agentCount).toBeGreaterThanOrEqual(1);
  expect(players.filter((p) => p.team === "agents").length).toBeGreaterThanOrEqual(1);
  expect(players.filter((p) => p.team === "loyalists").length).toBeGreaterThanOrEqual(1);

  // no dup cards except خبر
  const tc: Record<string, number> = {};
  players.forEach((p) => (tc[p.card.type] = (tc[p.card.type] ?? 0) + 1));
  for (const [t, c] of Object.entries(tc)) if (t !== "khabar") expect(c, `dup ${t}`).toBeLessThanOrEqual(1);

  // info-card truth on effective teams
  for (const p of players) {
    const c = p.card;
    if (c.type === "khabar") expect(teamOf(players, c.aboutPlayerId)).toBe(c.aboutTeam);
    if (c.type === "sayda") {
      expect(teamOf(players, c.pair[0])).toBe(teamOf(players, c.pair[1]));
      expect(c.sharedTeam).toBe(teamOf(players, c.pair[0]));
      expect(c.pair[0]).not.toBe(c.pair[1]);
    }
    if (c.type === "khasmain") expect(teamOf(players, c.pair[0])).not.toBe(teamOf(players, c.pair[1]));
    if (c.type === "munqalib") {
      expect(p.team).not.toBe(p.originalTeam);
      expect(c.flippedTo).toBe(p.team);
    }
  }

  // winningTeam
  const wt = spoiled ? "none" : jailedId == null ? "agents" : teamOf(players, jailedId) === "agents" ? "loyalists" : "agents";
  expect(round.winningTeam).toBe(wt);

  // results complete & disjoint
  expect(round.results).toHaveLength(n);
  for (const p of players) {
    const w = won.get(p.id)!;
    expect(typeof w).toBe("boolean");
    const c = p.card;
    if (c.type === "shakhsana") expect(w).toBe(jailedId != null && c.targetId === jailedId);
    else if (c.type === "intihari") expect(w).toBe(jailedId != null && p.id === jailedId);
    else if (c.type === "habib") {
      const bel = players.find((x) => x.id === c.belovedId)!;
      if (bel.card.type !== "habib") expect(w).toBe(won.get(bel.id)!);
    } else expect(w).toBe(!spoiled && p.team === wt);
  }

  // sense: conditional winners are exactly card-justified; tie→agents
  if (jailedId == null) expect(round.winningTeam).toBe("agents");
  if (spoiled) {
    expect(won.get(jailed!.id)).toBe(true);
    // every non-conditional player lost in a spoiler round
    for (const p of players) if (!isConditionalWin(p.card.type)) expect(won.get(p.id)).toBe(false);
  }
}

describe("QA — 50 narrated playthroughs", () => {
  it("plays 50 full games; every outcome is logically consistent", () => {
    const modes: VoteMode[] = ["pileOn", "random", "tie", "jailIntihari"];
    const stats = { loyalists: 0, agents: 0, none: 0, ties: 0, zeroWinners: 0, teamWonButNoMemberWon: 0 };
    const cardFreq: Record<string, number> = {};
    const lines: string[] = [];

    for (let i = 0; i < 50; i++) {
      const n = 5 + (i % 6);
      const mode = modes[i % modes.length];
      const g = play(n, createRng(i * 101 + 7), mode);
      validate(g);

      stats[g.round.winningTeam] += 1;
      if (g.jailedId == null) stats.ties += 1;
      const winners = g.round.results.filter((r) => r.won);
      if (winners.length === 0) stats.zeroWinners += 1;
      if (g.round.winningTeam !== "none") {
        const teamMembersWon = g.players.some(
          (p) => p.team === g.round.winningTeam && !isConditionalWin(p.card.type) && g.round.results.find((r) => r.playerId === p.id)!.won,
        );
        if (!teamMembersWon) stats.teamWonButNoMemberWon += 1;
      }
      g.players.forEach((p) => (cardFreq[p.card.type] = (cardFreq[p.card.type] ?? 0) + 1));

      if (i < 10) {
        const jailed = g.players.find((p) => p.id === g.jailedId);
        const jailDesc = jailed ? `${jailed.name} [${CARD_LABEL[jailed.card.type]}/${TEAM_LABEL[jailed.team]}]` : "تعادل";
        const wt = g.round.winningTeam === "none" ? "الانتحاري حرق الجولة" : `فازت ${TEAM_LABEL[g.round.winningTeam]}`;
        const wnames = winners.map((r) => g.players.find((p) => p.id === r.playerId)!.name).join("، ") || "ولا أحد";
        lines.push(`#${i + 1} n=${n} [${mode}] انسجن: ${jailDesc} → ${wt} | فايزين: ${wnames}`);
      }
    }

    // eslint-disable-next-line no-console
    console.log("\n=== 50 GAMES — sample narration ===\n" + lines.join("\n"));
    // eslint-disable-next-line no-console
    console.log("\n=== aggregate ===\n" + JSON.stringify(stats, null, 0) + "\ncardFreq=" + JSON.stringify(cardFreq));

    expect(stats.loyalists + stats.agents + stats.none).toBe(50);
  });
});

describe("QA — custom agent count", () => {
  it("respects the override and never empties a team (incl. عملاء=1)", () => {
    for (let n = 5; n <= 10; n++) {
      for (let a = 1; a <= n - 1; a++) {
        for (let s = 0; s < 40; s++) {
          const { players, agentCount } = dealRound(NAMES.slice(0, n), createRng(s * 13 + a * 7 + n), a);
          expect(agentCount).toBe(a);
          expect(players.filter((p) => p.originalTeam === "agents")).toHaveLength(a);
          // المنقلب guard: both EFFECTIVE teams stay non-empty
          expect(players.filter((p) => p.team === "agents").length).toBeGreaterThanOrEqual(1);
          expect(players.filter((p) => p.team === "loyalists").length).toBeGreaterThanOrEqual(1);
          for (const p of players) {
            if (p.card.type === "sayda") expect(teamOf(players, p.card.pair[0])).toBe(teamOf(players, p.card.pair[1]));
            if (p.card.type === "khasmain") expect(teamOf(players, p.card.pair[0])).not.toBe(teamOf(players, p.card.pair[1]));
          }
        }
      }
    }
  });
});

describe("QA — agents = 1 and 2 (exhaustive)", () => {
  it("every jail target (and a tie) resolves correctly at 1 and 2 agents, n=5..10", () => {
    let games = 0;
    let resolutions = 0;
    const weird = { zeroWinners: 0, teamWonNoMember: 0, effShifted: 0 };
    for (const a of [1, 2]) {
      for (let n = 5; n <= 10; n++) {
        for (let s = 0; s < 25; s++) {
          const { players, agentCount } = dealRound(NAMES.slice(0, n), createRng(s * 31 + a * 1000 + n), a);
          games++;
          expect(agentCount).toBe(a);
          // effective agent count may differ from original if a المنقلب defected
          const effAgents = players.filter((p) => p.team === "agents").length;
          if (effAgents !== a) weird.effShifted++;
          expect(effAgents).toBeGreaterThanOrEqual(1);
          expect(players.filter((p) => p.team === "loyalists").length).toBeGreaterThanOrEqual(1);

          for (const target of [...players.map((p) => p.id), null]) {
            resolutions++;
            const r = computeResults(players, target);
            const jailed = players.find((p) => p.id === target) ?? null;
            const spoiled = jailed?.card.type === "intihari";
            const wt = spoiled ? "none" : target == null ? "agents" : teamOf(players, target) === "agents" ? "loyalists" : "agents";
            expect(r.winningTeam).toBe(wt);
            expect(r.results).toHaveLength(n);
            const won = new Map(r.results.map((x) => [x.playerId, x.won]));
            for (const p of players) {
              const wn = won.get(p.id)!;
              const c = p.card;
              if (c.type === "shakhsana") expect(wn).toBe(target != null && c.targetId === target);
              else if (c.type === "intihari") expect(wn).toBe(target != null && p.id === target);
              else if (c.type === "habib") {
                const bel = players.find((x) => x.id === c.belovedId)!;
                if (bel.card.type !== "habib") expect(wn).toBe(won.get(bel.id)!);
              } else expect(wn).toBe(!spoiled && p.team === wt);
            }
            const winners = r.results.filter((x) => x.won);
            if (winners.length === 0) weird.zeroWinners++;
            if (r.winningTeam !== "none") {
              const memberWon = players.some(
                (p) => p.team === r.winningTeam && !isConditionalWin(p.card.type) && won.get(p.id),
              );
              if (!memberWon) weird.teamWonNoMember++;
            }
          }
        }
      }
    }
    // eslint-disable-next-line no-console
    console.log(`\n=== agents 1&2: ${games} deals, ${resolutions} jail-resolutions checked ===\n` + JSON.stringify(weird));
    expect(games).toBe(2 * 6 * 25);
  });
});

describe("QA — explicit edge cases", () => {
  const P = (name: string, team: Team, card: Player["card"]): Player => ({ id: name, name, team, originalTeam: team, card });
  const w = (r: ReturnType<typeof computeResults>, id: string) => r.results.find((x) => x.playerId === id)!.won;

  it("tie (no jail) → العملاء win, loyalists lose", () => {
    const a = P("A", "loyalists", { type: "khabar", aboutPlayerId: "B", aboutTeam: "agents" });
    const b = P("B", "agents", { type: "khabar", aboutPlayerId: "A", aboutTeam: "loyalists" });
    const r = computeResults([a, b], null);
    expect(r.winningTeam).toBe("agents");
    expect(w(r, "A")).toBe(false);
    expect(w(r, "B")).toBe(true);
  });

  it("انتحاري jailed → spoiler; only he + his حبيب + a شخصنة targeting him win", () => {
    const su = P("SU", "agents", { type: "intihari" });
    const lover = P("LV", "loyalists", { type: "habib", belovedId: "SU" });
    const grudge = P("GR", "agents", { type: "shakhsana", targetId: "SU" });
    const ord = P("OR", "loyalists", { type: "khabar", aboutPlayerId: "SU", aboutTeam: "agents" });
    const r = computeResults([su, lover, grudge, ord], "SU");
    expect(r.winningTeam).toBe("none");
    expect(w(r, "SU")).toBe(true);
    expect(w(r, "LV")).toBe(true);
    expect(w(r, "GR")).toBe(true);
    expect(w(r, "OR")).toBe(false);
  });

  it("شخصنة only wins when its exact target is jailed", () => {
    const t = P("T", "loyalists", { type: "khabar", aboutPlayerId: "S", aboutTeam: "agents" });
    const s = P("S", "agents", { type: "shakhsana", targetId: "T" });
    expect(w(computeResults([t, s], "T"), "S")).toBe(true);
    expect(w(computeResults([t, s], "S"), "S")).toBe(false);
    expect(w(computeResults([t, s], null), "S")).toBe(false);
  });

  it("المنقلب is judged by his NEW team", () => {
    const flip: Player = { id: "F", name: "F", team: "loyalists", originalTeam: "agents", card: { type: "munqalib", flippedTo: "loyalists" } };
    const agt = P("G", "agents", { type: "khabar", aboutPlayerId: "F", aboutTeam: "loyalists" });
    expect(w(computeResults([flip, agt], agt.id), "F")).toBe(true); // agent jailed → loyalists win → flip(new loyalist) wins
    expect(w(computeResults([flip, agt], "F"), "F")).toBe(false);
  });

  it("1 agent: jailing the lone agent → loyalists win; jailing a loyalist → agents win", () => {
    const A = P("A", "agents", { type: "khabar", aboutPlayerId: "B", aboutTeam: "loyalists" });
    const B = P("B", "loyalists", { type: "sayda", pair: ["C", "D"], sharedTeam: "loyalists" });
    const C = P("C", "loyalists", { type: "khasmain", pair: ["A", "B"] });
    const D = P("D", "loyalists", { type: "khabar", aboutPlayerId: "A", aboutTeam: "agents" });
    const E = P("E", "loyalists", { type: "sudfa", chosenId: "A" });
    const ps = [A, B, C, D, E];
    expect(computeResults(ps, "A").winningTeam).toBe("loyalists"); // lone agent jailed
    expect(w(computeResults(ps, "A"), "A")).toBe(false);
    const rL = computeResults(ps, "C"); // a loyalist jailed
    expect(rL.winningTeam).toBe("agents");
    expect(w(rL, "A")).toBe(true); // the lone agent still wins his round
  });

  it("1 agent who is انتحاري and jailed → spoiler (no team wins)", () => {
    const A = P("A", "agents", { type: "intihari" });
    const B = P("B", "loyalists", { type: "khabar", aboutPlayerId: "A", aboutTeam: "agents" });
    const C = P("C", "loyalists", { type: "sayda", pair: ["B", "D"], sharedTeam: "loyalists" });
    const D = P("D", "loyalists", { type: "khasmain", pair: ["A", "B"] });
    const E = P("E", "loyalists", { type: "khabar", aboutPlayerId: "A", aboutTeam: "agents" });
    const r = computeResults([A, B, C, D, E], "A");
    expect(r.winningTeam).toBe("none");
    expect(w(r, "A")).toBe(true);
    [B, C, D, E].forEach((p) => expect(w(r, p.id)).toBe(false));
  });

  it("2 agents both holding unmet conditionals → team wins but zero individual winners", () => {
    const A = P("A", "agents", { type: "shakhsana", targetId: "D" }); // target (D) NOT jailed
    const B = P("B", "agents", { type: "intihari" }); // not jailed
    const C = P("C", "loyalists", { type: "khabar", aboutPlayerId: "A", aboutTeam: "agents" });
    const D = P("D", "loyalists", { type: "sayda", pair: ["C", "E"], sharedTeam: "loyalists" });
    const E = P("E", "loyalists", { type: "khasmain", pair: ["A", "C"] });
    const r = computeResults([A, B, C, D, E], "C"); // jail a loyalist → agents "win"
    expect(r.winningTeam).toBe("agents");
    expect(r.results.filter((x) => x.won)).toHaveLength(0); // ...but nobody personally won
  });

  it("حبيب chain resolves through to the end", () => {
    const tgt = P("T", "loyalists", { type: "khabar", aboutPlayerId: "H1", aboutTeam: "agents" });
    const sh = P("S", "agents", { type: "shakhsana", targetId: "T" });
    const h1 = P("H1", "loyalists", { type: "habib", belovedId: "S" });
    const h2 = P("H2", "agents", { type: "habib", belovedId: "H1" });
    const r = computeResults([tgt, sh, h1, h2], "T"); // sh wins → h1 wins → h2 wins
    expect(w(r, "S")).toBe(true);
    expect(w(r, "H1")).toBe(true);
    expect(w(r, "H2")).toBe(true);
  });
});
