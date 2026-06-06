import { Player, PlayerId, PlayerResult, RoundResult, Team, WinningTeam } from "../types";

const TEAM_AR: Record<Team, string> = {
  loyalists: "الجماعة",
  agents: "العملاء",
};

/** Round outcome team. Tie (no jail) → العملاء win. */
export function winningTeamFor(
  players: Player[],
  jailedId: PlayerId | null,
): WinningTeam {
  if (jailedId == null) return "agents"; // تعادل → العملاء
  const jailed = players.find((p) => p.id === jailedId);
  if (!jailed) return "agents";
  // الجماعة win if an agent is jailed; العملاء win if an innocent (loyalist) is jailed.
  return jailed.team === "agents" ? "loyalists" : "agents";
}

/**
 * Compute win/lose for every player.
 * Order matters: شخصنة & انتحاري first, then ordinary/team, then حبيب last
 * (حبيب depends on whether the beloved won).
 */
export function computeResults(
  players: Player[],
  jailedId: PlayerId | null,
): RoundResult {
  // انتحاري spoiler: if the jailed player is an انتحاري, NO team wins the round.
  // Only the انتحاري (and anyone whose conditional card is satisfied) wins.
  const jailed = jailedId == null ? null : players.find((p) => p.id === jailedId) ?? null;
  const spoiled = jailed != null && jailed.card.type === "intihari";
  const winningTeam: WinningTeam | "none" = spoiled ? "none" : winningTeamFor(players, jailedId);
  const nameOf = new Map(players.map((p) => [p.id, p.name]));
  const won = new Map<PlayerId, boolean>();
  const reason = new Map<PlayerId, string>();

  const ordinaryReason = (p: Player, w: boolean): string => {
    if (spoiled) return "خسرت: الانتحاري حرق الجولة على الكل";
    const team = TEAM_AR[p.team];
    const flipped = p.card.type === "munqalib" ? "خنت فريقك وصرت مع " + team + " — " : "";
    return flipped + (w ? `ربحت مع ${team}` : `خسرت مع ${team}`);
  };

  // ---- Pass 1: conditional (شخصنة، انتحاري) + ordinary/team players ----
  for (const p of players) {
    const c = p.card;
    if (c.type === "shakhsana") {
      const w = jailedId != null && c.targetId === jailedId;
      won.set(p.id, w);
      reason.set(
        p.id,
        w
          ? `ربحت: هدفك (${nameOf.get(c.targetId)}) انسجن`
          : `خسرت: هدفك (${nameOf.get(c.targetId)}) ما انسجن`,
      );
    } else if (c.type === "intihari") {
      const w = jailedId != null && p.id === jailedId;
      won.set(p.id, w);
      reason.set(p.id, w ? "ربحت: انت اللي انسجنت" : "خسرت: ما انسجنت");
    } else if (c.type === "habib") {
      // resolved in pass 2
    } else {
      const w = p.team === winningTeam;
      won.set(p.id, w);
      reason.set(p.id, ordinaryReason(p, w));
    }
  }

  // ---- Pass 2: حبيب (depends on beloved's result) ----
  const habibs = players.filter((p) => p.card.type === "habib");
  let progressed = true;
  while (progressed) {
    progressed = false;
    for (const h of habibs) {
      if (won.has(h.id)) continue;
      const belovedId = (h.card as { belovedId: PlayerId }).belovedId;
      if (won.has(belovedId)) {
        const w = won.get(belovedId)!;
        won.set(h.id, w);
        reason.set(
          h.id,
          w
            ? `ربحت: حبيبك (${nameOf.get(belovedId)}) ربح`
            : `خسرت: حبيبك (${nameOf.get(belovedId)}) خسر`,
        );
        progressed = true;
      }
    }
  }
  // Cycle fallback (e.g. two حبيب love each other): use beloved's team outcome.
  for (const h of habibs) {
    if (won.has(h.id)) continue;
    const belovedId = (h.card as { belovedId: PlayerId }).belovedId;
    const beloved = players.find((p) => p.id === belovedId)!;
    const w = beloved.team === winningTeam;
    won.set(h.id, w);
    reason.set(
      h.id,
      w
        ? `ربحت: حبيبك (${nameOf.get(belovedId)}) ربح`
        : `خسرت: حبيبك (${nameOf.get(belovedId)}) خسر`,
    );
  }

  const results: PlayerResult[] = players.map((p) => ({
    playerId: p.id,
    won: won.get(p.id)!,
    reason: reason.get(p.id)!,
  }));

  return { jailedId, winningTeam, results };
}
