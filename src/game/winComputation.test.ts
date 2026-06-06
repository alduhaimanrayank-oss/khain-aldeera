import { describe, it, expect } from "vitest";
import { computeResults, winningTeamFor } from "./winComputation";
import { Card, Player, Team } from "../types";

let counter = 0;
function player(team: Team, card: Card, name?: string): Player {
  const id = `p${counter++}`;
  return { id, name: name ?? id, team, originalTeam: team, card };
}
const wonOf = (players: Player[], id: string, jailed: string | null) =>
  computeResults(players, jailed).results.find((r) => r.playerId === id)!.won;

describe("winningTeamFor", () => {
  it("الجماعة win when an agent is jailed", () => {
    const ps = [player("agents", { type: "intihari" })];
    expect(winningTeamFor(ps, ps[0].id)).toBe("loyalists");
  });
  it("العملاء win when a loyalist is jailed", () => {
    const ps = [player("loyalists", { type: "intihari" })];
    expect(winningTeamFor(ps, ps[0].id)).toBe("agents");
  });
  it("tie (no one jailed) → العملاء win", () => {
    expect(winningTeamFor([], null)).toBe("agents");
  });
});

describe("ordinary / team players", () => {
  it("loyalist wins iff an agent is jailed", () => {
    const loy = player("loyalists", { type: "khabar", aboutPlayerId: "x", aboutTeam: "agents" });
    const agt = player("agents", { type: "khabar", aboutPlayerId: "y", aboutTeam: "loyalists" });
    expect(wonOf([loy, agt], loy.id, agt.id)).toBe(true); // agent jailed
    expect(wonOf([loy, agt], loy.id, loy.id)).toBe(false); // loyalist jailed
    expect(wonOf([loy, agt], loy.id, null)).toBe(false); // tie → agents win
  });

  it("المنقلب is judged by his NEW team", () => {
    // originally agent, flipped to loyalists → wins when an agent is jailed
    const flip: Player = {
      id: "f",
      name: "f",
      team: "loyalists",
      originalTeam: "agents",
      card: { type: "munqalib", flippedTo: "loyalists" },
    };
    const agt = player("agents", { type: "khabar", aboutPlayerId: "y", aboutTeam: "loyalists" });
    expect(wonOf([flip, agt], "f", agt.id)).toBe(true);
    expect(wonOf([flip, agt], "f", "f")).toBe(false);
  });
});

describe("شخصنة", () => {
  it("wins only if its target is the jailed one, regardless of team", () => {
    const target = player("loyalists", { type: "intihari" });
    const sh = player("agents", { type: "shakhsana", targetId: target.id });
    expect(wonOf([sh, target], sh.id, target.id)).toBe(true);
    expect(wonOf([sh, target], sh.id, sh.id)).toBe(false);
    expect(wonOf([sh, target], sh.id, null)).toBe(false);
  });
});

describe("انتحاري", () => {
  it("wins only if HE is jailed", () => {
    const su = player("loyalists", { type: "intihari" });
    const other = player("agents", { type: "intihari" });
    expect(wonOf([su, other], su.id, su.id)).toBe(true);
    expect(wonOf([su, other], su.id, other.id)).toBe(false);
    expect(wonOf([su, other], su.id, null)).toBe(false);
  });
});

describe("حبيب (resolved last)", () => {
  it("wins iff the beloved wins — beloved on either team is fine", () => {
    // beloved is a loyalist; he wins when an agent is jailed
    const beloved = player("loyalists", { type: "khabar", aboutPlayerId: "z", aboutTeam: "agents" });
    const agt = player("agents", { type: "khabar", aboutPlayerId: "z", aboutTeam: "loyalists" });
    const hb = player("agents", { type: "habib", belovedId: beloved.id });
    expect(wonOf([hb, beloved, agt], hb.id, agt.id)).toBe(true); // beloved won
    expect(wonOf([hb, beloved, agt], hb.id, beloved.id)).toBe(false); // beloved lost
  });

  it("chains: حبيب whose beloved is also حبيب", () => {
    const target = player("loyalists", { type: "intihari" });
    const sh = player("agents", { type: "shakhsana", targetId: target.id });
    const h1 = player("loyalists", { type: "habib", belovedId: sh.id });
    const h2 = player("agents", { type: "habib", belovedId: h1.id });
    // sh wins (target jailed) → h1 wins → h2 wins
    const res = computeResults([target, sh, h1, h2], target.id).results;
    expect(res.find((r) => r.playerId === sh.id)!.won).toBe(true);
    expect(res.find((r) => r.playerId === h1.id)!.won).toBe(true);
    expect(res.find((r) => r.playerId === h2.id)!.won).toBe(true);
  });

  it("does not crash on a حبيب love cycle", () => {
    const a = player("loyalists", { type: "habib", belovedId: "" });
    const b = player("agents", { type: "habib", belovedId: a.id });
    (a.card as { belovedId: string }).belovedId = b.id;
    const res = computeResults([a, b], a.id);
    expect(res.results).toHaveLength(2);
    res.results.forEach((r) => expect(typeof r.won).toBe("boolean"));
  });
});
