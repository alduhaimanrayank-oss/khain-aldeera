import { describe, it, expect } from "vitest";
import { dealRound } from "./distribution";
import { computeResults } from "./winComputation";
import { createRng, pick, Rng } from "./rng";
import { CARD_LABEL, TEAM_LABEL, TEAM_LABEL_LAM, sudfaResult } from "./labels";
import { Player, PlayerId } from "../types";

const NAMES = ["سعد", "نورة", "فهد", "لمى", "خالد", "منى", "تركي", "ريم", "بدر", "هند"];

interface Flags {
  selfRef: number; // a card pointing at its own holder (should be 0)
  infoUntrue: number; // an info card that is factually wrong (should be 0)
  khasmainSelf: number; // خصمين naming its own holder (known fallback)
  trivialReveal: number; // holder is sole member of their team → reveal carries ~no info
  crossContra: number; // two info cards contradict each other (should be 0)
}

function transcript(n: number, agents: number | undefined, rng: Rng, print: boolean): { jailedTeam: string; flags: Flags } {
  const { players } = dealRound(NAMES.slice(0, n), rng, agents);
  const byId = (id: PlayerId) => players.find((p) => p.id === id)!;
  const name = (id: PlayerId) => byId(id).name;
  const eff = (id: PlayerId) => byId(id).team;
  const flags: Flags = { selfRef: 0, infoUntrue: 0, khasmainSelf: 0, trivialReveal: 0, crossContra: 0 };
  const claims: Record<PlayerId, Set<string>> = {}; // team claims about a player from info cards

  // resolve on-device picks
  for (const p of players) {
    if (p.card.type === "sudfa" || p.card.type === "eteraf") {
      (p.card as { chosenId: PlayerId }).chosenId = pick(players.filter((o) => o.id !== p.id), rng).id;
    }
  }

  const lines: string[] = [];
  const soleOnTeam = (p: Player) => players.filter((o) => o.team === p.team).length === 1;
  const claim = (about: PlayerId, team: string) => {
    (claims[about] ??= new Set()).add(team);
  };

  for (const p of players) {
    const c = p.card;
    let desc = "";
    switch (c.type) {
      case "khabar":
        desc = `خبر → ${name(c.aboutPlayerId)} من ${TEAM_LABEL[c.aboutTeam]}`;
        if (c.aboutPlayerId === p.id) flags.selfRef++;
        if (eff(c.aboutPlayerId) !== c.aboutTeam) flags.infoUntrue++;
        claim(c.aboutPlayerId, c.aboutTeam);
        break;
      case "shakhsana":
        desc = `شخصنة → ورّط ${name(c.targetId)}`;
        if (c.targetId === p.id) flags.selfRef++;
        break;
      case "habib":
        desc = `غرام → تحب ${name(c.belovedId)}`;
        if (c.belovedId === p.id) flags.selfRef++;
        break;
      case "munqalib":
        desc = `خائن → كان ${TEAM_LABEL[p.originalTeam]} وانضم ${TEAM_LABEL_LAM[c.flippedTo]}`;
        break;
      case "intihari":
        desc = `انتحاري → يبي ينسجن`;
        break;
      case "sayda": {
        const a = c.pair[0], b = c.pair[1];
        desc = `صِيدَة → ${name(a)} و ${name(b)} نفس الفريق`;
        if (a === p.id || b === p.id) flags.selfRef++;
        if (eff(a) !== eff(b)) flags.infoUntrue++;
        if (soleOnTeam(p)) flags.trivialReveal++;
        claim(a, eff(a)); claim(b, eff(b));
        break;
      }
      case "khasmain": {
        const a = c.pair[0], b = c.pair[1];
        desc = `خصمين → ${name(a)} ضد ${name(b)}`;
        if (eff(a) === eff(b)) flags.infoUntrue++;
        if (a === p.id || b === p.id) { flags.khasmainSelf++; desc += " ⚠️(فيه نفسه)"; }
        break;
      }
      case "sudfa": {
        const ch = byId(c.chosenId!);
        desc = `صدفة → اختار ${ch.name} ⇒ «${sudfaResult(p.team, ch.team)}»`;
        if (c.chosenId === p.id) flags.selfRef++;
        break;
      }
      case "eteraf": {
        desc = `نقطة تفتيش → يكشف لـ${name(c.chosenId!)} إنه ${TEAM_LABEL[p.team]}`;
        if (c.chosenId === p.id) flags.selfRef++;
        break;
      }
    }
    lines.push(`   ${p.name} [${TEAM_LABEL[p.team]}${p.team !== p.originalTeam ? "↩" : ""}] · ${desc}`);
  }

  // cross-card contradiction: a player claimed to be on two different teams by info cards
  for (const id of Object.keys(claims)) if (claims[id].size > 1) flags.crossContra++;

  // simulate a pile-on vote
  const accused = pick(players, rng);
  const votes: Record<PlayerId, PlayerId> = {};
  for (const v of players) {
    const others = players.filter((o) => o.id !== v.id);
    votes[v.id] = rng() < 0.6 && accused.id !== v.id ? accused.id : pick(others, rng).id;
  }
  const counts: Record<PlayerId, number> = {};
  for (const t of Object.values(votes)) counts[t] = (counts[t] ?? 0) + 1;
  let max = 0, leaders: PlayerId[] = [];
  for (const [id, ct] of Object.entries(counts)) { if (ct > max) { max = ct; leaders = [id]; } else if (ct === max) leaders.push(id); }
  const jailedId = leaders.length === 1 ? leaders[0] : null;
  const round = computeResults(players, jailedId);

  if (print) {
    const jailed = jailedId ? byId(jailedId) : null;
    const head = `n=${n} عملاء=${players.filter((p) => p.originalTeam === "agents").length}(فعلي ${players.filter((p) => p.team === "agents").length})`;
    const jl = jailed ? `${jailed.name} [${CARD_LABEL[jailed.card.type]}/${TEAM_LABEL[jailed.team]}]` : "تعادل — ما أحد انسجن";
    const outcome = round.winningTeam === "none" ? "🔥 الانتحاري حرق الجولة" : `فازت ${TEAM_LABEL[round.winningTeam]}`;
    const winners = round.results.filter((r) => r.won).map((r) => name(r.playerId)).join("، ") || "ولا أحد";
    // eslint-disable-next-line no-console
    console.log(`\n■ ${head}\n${lines.join("\n")}\n   ⤷ انسجن: ${jl} → ${outcome} | فايزين: ${winners}`);
  }

  return { jailedTeam: round.winningTeam, flags };
}

describe("PLAYTEST — 20 narrated games", () => {
  it("dumps transcripts and flags anything that doesn't make sense", () => {
    const agg: Flags = { selfRef: 0, infoUntrue: 0, khasmainSelf: 0, trivialReveal: 0, crossContra: 0 };
    // 20 games: mix of default / 1-agent / 2-agent, n cycling
    const configs: (number | undefined)[] = [undefined, undefined, 1, 2, undefined, 1, 2, undefined, undefined, 1, 2, undefined, undefined, 1, 2, undefined, undefined, 2, 1, undefined];
    // run `PLAYTEST=1 npx vitest ...` to see transcripts (typed access; no @types/node needed)
    const verbose = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.PLAYTEST === "1";
    for (let i = 0; i < 20; i++) {
      const n = 5 + (i % 6);
      const f = transcript(n, configs[i], createRng(i * 257 + 11), verbose && i < 12).flags;
      (Object.keys(agg) as (keyof Flags)[]).forEach((k) => (agg[k] += f[k]));
    }
    if (verbose) console.log("\n=== FLAG TOTALS over 20 games ===\n" + JSON.stringify(agg)); // eslint-disable-line no-console
    // hard guarantees:
    expect(agg.selfRef).toBe(0);
    expect(agg.infoUntrue).toBe(0);
    expect(agg.crossContra).toBe(0);
  });
});
