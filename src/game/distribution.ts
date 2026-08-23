import {
  Card,
  CardType,
  Player,
  RevealedCardType,
  REVEALED_TYPES,
  Team,
  TelegramCardType,
} from "../types";
import { Rng, clamp, pick, pickWeighted, randInt, shuffle } from "./rng";

export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 10;

/** العملاء ≈ ثلث اللاعبين — round to nearest. {5:2,6:2,7:2,8:3,9:3,10:3} */
export function agentCountFor(n: number): number {
  return Math.round(n / 3);
}

/**
 * Card packs. The BASE game keeps برقية as a plain tip (خبر only) + the four
 * revealed ops — simple and teachable. The «توسعة» expansion re-enables the
 * conditional/flip/spoiler telegrams. Engine default is "full" so every test
 * keeps validating the expansion; the game surfaces opt into "base".
 */
export type CardPack = "base" | "full";
export const PACK_TELEGRAMS: Record<CardPack, TelegramCardType[]> = {
  base: ["khabar"],
  full: ["khabar", "shakhsana", "habib", "munqalib", "intihari"],
};

/**
 * Subtype shares WITHIN a برقية (telegram), when its subtype is enabled by the
 * pack. Tuned against a 200k-deal simulation. Per-PLAYER odds (full pack, 5p):
 *   خبر ~21% · حقد 5% · غرام 5% · المنقلب 2% · انتحاري 2%
 * In the base pack only خبر is enabled, so every برقية is a tip.
 */
const TELEGRAM_WEIGHTS: [TelegramCardType, number][] = [
  ["khabar", 58.5],
  ["shakhsana", 15],
  ["habib", 15],
  ["munqalib", 5.7],
  ["intihari", 5.8],
];

/**
 * No card repeats in a round EXCEPT برقية, and the only برقية that repeats is خبر.
 * So every telegram subtype is capped at one per round except خبر (the filler).
 */
const CAPPED_ONCE: TelegramCardType[] = ["munqalib", "intihari", "habib", "shakhsana"];

const opposite = (t: Team): Team => (t === "agents" ? "loyalists" : "agents");

/**
 * How many of the n cards are revealed-type. Only 4 distinct revealed types exist
 * and none may repeat, so this is capped at 4 (the rest become برقيات).
 */
function revealedCount(n: number, rng: Rng): number {
  const frac = 0.55 + rng() * 0.2; // 0.55..0.75
  return clamp(Math.round(n * frac), 2, Math.min(4, n - 1));
}

/**
 * Draw each telegram subtype by TELEGRAM_WEIGHTS, but allow at most ONE of each
 * capped type (المنقلب/انتحاري/حبيب) per round: a duplicate of a capped type is
 * re-rolled until a non-duplicate appears (خبر/حقد are always available).
 */
function buildTelegramTypes(count: number, rng: Rng, enabled: TelegramCardType[]): TelegramCardType[] {
  const weights = TELEGRAM_WEIGHTS.filter(([t]) => enabled.includes(t));
  const out: TelegramCardType[] = [];
  const usedCap = new Set<TelegramCardType>();
  for (let i = 0; i < count; i++) {
    let t: TelegramCardType, tries = 0;
    // reroll capped-type duplicates, but bail after a few tries so a pathological
    // pack (only capped types enabled) can't spin forever — it just repeats then.
    do {
      t = pickWeighted(weights, rng);
    } while (CAPPED_ONCE.includes(t) && usedCap.has(t) && ++tries < 32);
    if (CAPPED_ONCE.includes(t)) usedCap.add(t);
    out.push(t);
  }
  return out;
}

/** Distinct revealed types (no duplicates) — pick `count` of the 4 without replacement. */
function buildRevealedTypes(count: number, rng: Rng): RevealedCardType[] {
  return shuffle(REVEALED_TYPES, rng).slice(0, count);
}

/** Decide the multiset of card types and shuffle it across player slots. */
export function dealCardTypes(n: number, rng: Rng, pack: CardPack = "full"): CardType[] {
  const r = revealedCount(n, rng);
  const t = n - r;
  const types: CardType[] = [
    ...buildTelegramTypes(t, rng, PACK_TELEGRAMS[pack]),
    ...buildRevealedTypes(r, rng),
  ];
  return shuffle(types, rng);
}

interface Skeleton {
  id: string;
  name: string;
  team: Team;
}

function otherIds(players: Skeleton[], selfId: string): string[] {
  return players.filter((p) => p.id !== selfId).map((p) => p.id);
}

/** Build the concrete Card (with content) for a slot, using EFFECTIVE teams. */
function buildCard(
  type: CardType,
  selfId: string,
  players: Skeleton[],
  teamOf: Map<string, Team>,
  rng: Rng,
  usedKhabarAbout: Set<string>,
): Card {
  const others = otherIds(players, selfId);
  switch (type) {
    case "khabar": {
      // two أخبار never point at the same player — each خبر reveals someone NEW
      // (pool can't empty: خبر count ≤ n−2, so ≥2 fresh candidates always remain)
      const fresh = others.filter((id) => !usedKhabarAbout.has(id));
      const about = pick(fresh.length > 0 ? fresh : others, rng);
      usedKhabarAbout.add(about);
      return { type, aboutPlayerId: about, aboutTeam: teamOf.get(about)! };
    }
    case "shakhsana":
      return { type, targetId: pick(others, rng) };
    case "habib":
      return { type, belovedId: pick(others, rng) };
    case "munqalib":
      return { type, flippedTo: teamOf.get(selfId)! }; // team already flipped
    case "intihari":
      return { type };
    case "sayda": {
      // two OTHER players who share a team (guaranteed to exist for n>=5)
      const byTeam: Record<Team, string[]> = { loyalists: [], agents: [] };
      for (const id of others) byTeam[teamOf.get(id)!].push(id);
      const candidates = (["agents", "loyalists"] as Team[]).filter(
        (t) => byTeam[t].length >= 2,
      );
      const team = pick(candidates, rng);
      const shuffled = shuffle(byTeam[team], rng);
      return { type, pair: [shuffled[0], shuffled[1]], sharedTeam: team };
    }
    case "khasmain": {
      // two OTHER players on opposite teams — the pair NEVER includes the holder
      // (dealRound guarantees both teams have a non-holder member for this slot)
      const byTeam: Record<Team, string[]> = { loyalists: [], agents: [] };
      for (const id of others) byTeam[teamOf.get(id)!].push(id);
      return { type, pair: [pick(byTeam.agents, rng), pick(byTeam.loyalists, rng)] };
    }
    case "sudfa":
      return { type, chosenId: null };
    case "eteraf":
      return { type, chosenId: null };
  }
}

export interface DealResult {
  players: Player[];
  agentCount: number;
}

/**
 * Min/max custom agent count the host may pick: at least 1 agent and at least
 * 1 loyalist must exist.
 */
export function agentCountBounds(n: number): { min: number; max: number } {
  return { min: 1, max: Math.max(1, n - 1) };
}

/**
 * Deal a full round: assign teams, then cards (المنقلب flips applied first).
 * `agentCountOverride` lets the host pick the number of عملاء (else round(n/3)).
 */
export function dealRound(
  names: string[],
  rng: Rng,
  agentCountOverride?: number,
  pack: CardPack = "full",
): DealResult {
  const n = names.length;
  if (n < MIN_PLAYERS || n > MAX_PLAYERS) {
    throw new Error(`عدد اللاعبين لازم بين ${MIN_PLAYERS} و ${MAX_PLAYERS}`);
  }

  const { min, max } = agentCountBounds(n);
  const agentCount =
    agentCountOverride != null ? clamp(Math.round(agentCountOverride), min, max) : agentCountFor(n);
  const teamPool: Team[] = [
    ...Array<Team>(agentCount).fill("agents"),
    ...Array<Team>(n - agentCount).fill("loyalists"),
  ];
  const teams = shuffle(teamPool, rng);

  const skeletons: Skeleton[] = names.map((name, i) => ({
    id: `p${i}`,
    name,
    team: teams[i],
  }));

  const cardTypes = dealCardTypes(n, rng, pack);

  // Guard: a المنقلب must never be the SOLE member of its team — flipping it
  // would empty a team (0 agents/loyalists), breaking the game & info cards.
  // If so, relocate the المنقلب card to a slot on a team that has ≥2 members.
  const mi = cardTypes.indexOf("munqalib");
  if (mi >= 0) {
    const t = teams[mi];
    const teamSize = teams.filter((x) => x === t).length;
    if (teamSize === 1) {
      const j = teams.findIndex(
        (_, idx) => idx !== mi && teams.filter((y) => y === teams[idx]).length >= 2,
      );
      if (j >= 0) {
        const tmp = cardTypes[mi];
        cardTypes[mi] = cardTypes[j];
        cardTypes[j] = tmp;
      }
    }
  }

  // Effective team starts equal to assigned team; المنقلب flips it before
  // any info card (خبر/صِيدَة/خصمين) reads teams — so that info stays true.
  const effective = new Map<string, Team>();
  skeletons.forEach((s, i) => {
    const flip = cardTypes[i] === "munqalib";
    effective.set(s.id, flip ? opposite(s.team) : s.team);
  });

  // Guard: a خصمين holder must never be the SOLE member of their (effective)
  // team — the pair excludes the holder, so their own side would have no
  // candidate. Relocate خصمين to a player whose team has ≥2 members (never
  // the المنقلب slot, so effective teams stay untouched).
  const ki = cardTypes.indexOf("khasmain");
  if (ki >= 0) {
    const size = (t: Team) => skeletons.filter((s) => effective.get(s.id) === t).length;
    if (size(effective.get(skeletons[ki].id)!) === 1) {
      const j = skeletons.findIndex(
        (s, idx) => idx !== ki && cardTypes[idx] !== "munqalib" && size(effective.get(s.id)!) >= 2,
      );
      if (j >= 0) {
        const tmp = cardTypes[ki];
        cardTypes[ki] = cardTypes[j];
        cardTypes[j] = tmp;
      }
    }
  }

  // Update skeleton teams to effective for info-card construction.
  const effSkeletons = skeletons.map((s) => ({ ...s, team: effective.get(s.id)! }));

  const usedKhabarAbout = new Set<string>();
  const players: Player[] = skeletons.map((s, i) => ({
    id: s.id,
    name: s.name,
    team: effective.get(s.id)!,
    originalTeam: s.team,
    card: buildCard(cardTypes[i], s.id, effSkeletons, effective, rng, usedKhabarAbout),
  }));

  return { players, agentCount };
}

/** Convenience: pick a random integer used by callers seeding a fresh round. */
export function randomSeed(): number {
  return (Math.random() * 2 ** 32) >>> 0;
}

export { randInt };
