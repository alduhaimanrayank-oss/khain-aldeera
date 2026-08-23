import { describe, it, expect } from "vitest";
import { agentCountFor, dealRound } from "./distribution";
import { isConditionalWin, isTelegram, Player, Team } from "../types";
import { createRng } from "./rng";

const NAMES = (n: number) => Array.from({ length: n }, (_, i) => `لاعب ${i + 1}`);
const teamOf = (players: Player[], id: string): Team =>
  players.find((p) => p.id === id)!.team;

describe("agentCountFor (round-to-nearest thirds)", () => {
  it("matches the agreed table", () => {
    expect(agentCountFor(5)).toBe(2);
    expect(agentCountFor(6)).toBe(2);
    expect(agentCountFor(7)).toBe(2);
    expect(agentCountFor(8)).toBe(3);
    expect(agentCountFor(9)).toBe(3);
    expect(agentCountFor(10)).toBe(3);
  });
});

describe("dealRound — basic invariants", () => {
  for (let n = 5; n <= 10; n++) {
    it(`gives every one of ${n} players exactly one card and a unique id`, () => {
      const rng = createRng(n * 1000 + 7);
      const { players, agentCount } = dealRound(NAMES(n), rng);
      expect(players).toHaveLength(n);
      expect(new Set(players.map((p) => p.id)).size).toBe(n);
      // agentCount is the ORIGINAL assignment; المنقلب may shift effective teams.
      expect(players.filter((p) => p.originalTeam === "agents")).toHaveLength(agentCount);
      players.forEach((p) => expect(p.card).toBeTruthy());
    });
  }

  it("rejects out-of-range player counts", () => {
    expect(() => dealRound(NAMES(4), createRng(1))).toThrow();
    expect(() => dealRound(NAMES(11), createRng(1))).toThrow();
  });

  it("BASE pack: برقية is ALWAYS خبر — no expansion cards dealt", () => {
    for (let seed = 0; seed < 400; seed++) {
      const n = 5 + (seed % 6);
      const { players } = dealRound(NAMES(n), createRng(seed * 13 + 1), undefined, "base");
      for (const p of players) {
        // every telegram must be خبر; none of the expansion subtypes appear
        if (isTelegram(p.card.type)) expect(p.card.type).toBe("khabar");
        expect(["shakhsana", "habib", "munqalib", "intihari"]).not.toContain(p.card.type);
      }
    }
  });

  it("FULL pack still deals the expansion cards (kept for the later toggle)", () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 2000; seed++) {
      const { players } = dealRound(NAMES(7), createRng(seed * 7 + 3), undefined, "full");
      players.forEach((p) => seen.add(p.card.type));
    }
    for (const t of ["shakhsana", "habib", "munqalib", "intihari"]) expect(seen).toContain(t);
  });
});

describe("dealRound — info cards are truthful", () => {
  it("صِيدَة pair shares a team; خصمين pair is opposite; خبر is true", () => {
    for (let seed = 0; seed < 300; seed++) {
      const n = 5 + (seed % 6);
      const { players } = dealRound(NAMES(n), createRng(seed + 1));
      for (const p of players) {
        const c = p.card;
        if (c.type === "sayda") {
          const [a, b] = c.pair;
          expect(a).not.toBe(b);
          expect(a).not.toBe(p.id);
          expect(b).not.toBe(p.id);
          expect(teamOf(players, a)).toBe(teamOf(players, b));
          expect(teamOf(players, a)).toBe(c.sharedTeam);
        }
        if (c.type === "khasmain") {
          const [a, b] = c.pair;
          expect(a).not.toBe(p.id);
          expect(b).not.toBe(p.id);
          expect(teamOf(players, a)).not.toBe(teamOf(players, b));
        }
        if (c.type === "khabar") {
          expect(c.aboutPlayerId).not.toBe(p.id);
          expect(teamOf(players, c.aboutPlayerId)).toBe(c.aboutTeam);
        }
        if (c.type === "shakhsana") expect(c.targetId).not.toBe(p.id);
        if (c.type === "habib") expect(c.belovedId).not.toBe(p.id);
      }
    }
  });

  it("خبرين ما يعطون معلومة عن نفس اللاعب مرتين", () => {
    for (let seed = 0; seed < 500; seed++) {
      const n = 5 + (seed % 6);
      const { players } = dealRound(NAMES(n), createRng(seed * 11 + 1));
      const abouts: string[] = [];
      for (const p of players) if (p.card.type === "khabar") abouts.push(p.card.aboutPlayerId);
      expect(new Set(abouts).size).toBe(abouts.length);
    }
  });

  it("خصمين never names its holder, even in extreme team splits (1 vs n-1)", () => {
    for (let seed = 0; seed < 400; seed++) {
      const n = 5 + (seed % 6);
      // sweep every custom agent count incl. 1 and n-1 (the sole-member edges)
      const { players } = dealRound(NAMES(n), createRng(seed * 7 + 3), 1 + (seed % (n - 1)));
      for (const p of players) {
        if (p.card.type === "khasmain") {
          expect(p.card.pair[0]).not.toBe(p.id);
          expect(p.card.pair[1]).not.toBe(p.id);
          expect(teamOf(players, p.card.pair[0])).not.toBe(teamOf(players, p.card.pair[1]));
        }
      }
    }
  });

  it("المنقلب flips the effective team away from the original", () => {
    let sawMunqalib = false;
    for (let seed = 0; seed < 500; seed++) {
      const { players } = dealRound(NAMES(7), createRng(seed * 3 + 5));
      for (const p of players) {
        if (p.card.type === "munqalib") {
          sawMunqalib = true;
          expect(p.team).not.toBe(p.originalTeam);
          expect(p.card.flippedTo).toBe(p.team);
        }
      }
    }
    expect(sawMunqalib).toBe(true);
  });
});

describe("dealRound — no duplicates except برقية/خبر", () => {
  it("every card type appears at most once per round, except خبر", () => {
    for (let seed = 0; seed < 1200; seed++) {
      const n = 5 + (seed % 6);
      const { players } = dealRound(NAMES(n), createRng(seed + 1));
      const counts: Record<string, number> = {};
      players.forEach((p) => {
        counts[p.card.type] = (counts[p.card.type] ?? 0) + 1;
      });
      for (const [type, c] of Object.entries(counts)) {
        if (type !== "khabar") {
          expect(c, `${type} x${c} (n=${n}, seed=${seed})`).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it("خبر is the only card allowed to repeat", () => {
    let sawMultipleKhabar = false;
    for (let seed = 0; seed < 600; seed++) {
      const { players } = dealRound(NAMES(10), createRng(seed + 50));
      if (players.filter((p) => p.card.type === "khabar").length > 1) sawMultipleKhabar = true;
    }
    expect(sawMultipleKhabar).toBe(true);
  });

  it("conditional-win cards are a minority", () => {
    let cond = 0;
    let total = 0;
    for (let seed = 0; seed < 400; seed++) {
      const { players } = dealRound(NAMES(8), createRng(seed + 200));
      players.forEach((p) => {
        total++;
        if (isConditionalWin(p.card.type)) cond++;
      });
    }
    expect(cond / total).toBeLessThan(0.5);
  });

  it("المنقلب and انتحاري appear some rounds and are absent others", () => {
    let roundsWithMunqalib = 0;
    let roundsWithIntihari = 0;
    const ROUNDS = 400;
    for (let seed = 0; seed < ROUNDS; seed++) {
      const { players } = dealRound(NAMES(8), createRng(seed + 999));
      if (players.some((p) => p.card.type === "munqalib")) roundsWithMunqalib++;
      if (players.some((p) => p.card.type === "intihari")) roundsWithIntihari++;
    }
    expect(roundsWithMunqalib).toBeGreaterThan(0);
    expect(roundsWithMunqalib).toBeLessThan(ROUNDS);
    expect(roundsWithIntihari).toBeGreaterThan(0);
    expect(roundsWithIntihari).toBeLessThan(ROUNDS);
  });
});
