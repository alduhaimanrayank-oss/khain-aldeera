import { describe, it, expect } from "vitest";
import { computeResults } from "./winComputation";
import { Card, Player, Team } from "../types";

let counter = 0;
function P(name: string, team: Team, card: Card): Player {
  const id = name;
  counter++;
  return { id, name, team, originalTeam: team, card };
}

function show(title: string, players: Player[], jailedId: string | null) {
  const r = computeResults(players, jailedId);
  const jailedName = players.find((p) => p.id === jailedId)?.name ?? "لا أحد (تعادل)";
  const lines = r.results.map((res) => {
    const p = players.find((x) => x.id === res.playerId)!;
    return `   ${res.won ? "✅ فاز " : "❌ خسر"}  ${p.name} [${p.card.type}/${p.team}]  — ${res.reason}`;
  });
  // eslint-disable-next-line no-console
  console.log(
    `\n=== ${title} ===\n   المسجون: ${jailedName}  |  الجولة لـ: ${r.winningTeam}\n${lines.join("\n")}`,
  );
  return r;
}

describe("scenarios — who wins and why", () => {
  it("انتحاري (عميل) ينسجن — الحالة اللي شفتها", () => {
    const A = P("انتحاري_عميل", "agents", { type: "intihari" });
    const B = P("عميل_عادي", "agents", { type: "khabar", aboutPlayerId: "x", aboutTeam: "loyalists" });
    const C = P("جماعة_1", "loyalists", { type: "khabar", aboutPlayerId: "x", aboutTeam: "agents" });
    const D = P("جماعة_2", "loyalists", { type: "sayda", pair: ["x", "y"], sharedTeam: "loyalists" });
    const E = P("شخصنة", "agents", { type: "shakhsana", targetId: C.id });
    const r = show("انتحاري عميل ينسجن", [A, B, C, D, E], A.id);
    const w = (id: string) => r.results.find((x) => x.playerId === id)!.won;
    expect(r.winningTeam).toBe("none"); // سبويلر: ما فاز ولا فريق
    expect(w(A.id)).toBe(true); // الانتحاري فاز لحاله (انسجن بنفسه)
    expect(w(B.id)).toBe(false);
    expect(w(C.id)).toBe(false); // الجماعة خسروا الجولة بعد
    expect(w(D.id)).toBe(false); // ما يفوز معه أحد إلا حبيبه
    expect(w(E.id)).toBe(false); // هدفه (جماعة_1) ما انسجن
  });

  it("انتحاري ينسجن ومعه حبيبه + شخصنة تستهدفه", () => {
    const A = P("انتحاري", "agents", { type: "intihari" });
    const L = P("عاشق_الانتحاري", "loyalists", { type: "habib", belovedId: A.id });
    const S = P("يكره_الانتحاري", "agents", { type: "shakhsana", targetId: A.id });
    const O = P("جماعة", "loyalists", { type: "khabar", aboutPlayerId: "x", aboutTeam: "agents" });
    const r = show("انتحاري ينسجن + حبيب + شخصنة عليه", [A, L, S, O], A.id);
    const w = (id: string) => r.results.find((x) => x.playerId === id)!.won;
    expect(r.winningTeam).toBe("none");
    expect(w(A.id)).toBe(true); // انسجن بنفسه
    expect(w(L.id)).toBe(true); // حبيبه (الانتحاري) فاز
    expect(w(S.id)).toBe(true); // هدفه (الانتحاري) انسجن — فوز شخصي بالكرت
    expect(w(O.id)).toBe(false); // فريق عادي → يخسر بالسبويلر
  });

  it("انتحاري (جماعة) ينسجن", () => {
    const A = P("انتحاري_جماعة", "loyalists", { type: "intihari" });
    const B = P("جماعة_عادي", "loyalists", { type: "sayda", pair: ["x", "y"], sharedTeam: "loyalists" });
    const C = P("عميل_1", "agents", { type: "khabar", aboutPlayerId: "x", aboutTeam: "loyalists" });
    const r = show("انتحاري جماعة ينسجن", [A, B, C], A.id);
    const w = (id: string) => r.results.find((x) => x.playerId === id)!.won;
    expect(r.winningTeam).toBe("none"); // سبويلر بغض النظر عن فريق الانتحاري
    expect(w(A.id)).toBe(true);
    expect(w(B.id)).toBe(false);
    expect(w(C.id)).toBe(false);
  });

  it("شخصنة: الهدف ينسجن", () => {
    const T = P("الهدف", "loyalists", { type: "sayda", pair: ["x", "y"], sharedTeam: "loyalists" });
    const S = P("صاحب_الشخصنة", "agents", { type: "shakhsana", targetId: T.id });
    const O = P("عميل", "agents", { type: "khabar", aboutPlayerId: "x", aboutTeam: "loyalists" });
    const r = show("شخصنة والهدف ينسجن", [T, S, O], T.id);
    const w = (id: string) => r.results.find((x) => x.playerId === id)!.won;
    expect(w(S.id)).toBe(true); // هدفه انسجن
    expect(w(O.id)).toBe(true); // جماعة انسجن → العملاء فازوا
  });

  it("غرام: الحبيب يفوز فالعاشق يفوز", () => {
    const Bel = P("الحبيب", "loyalists", { type: "khabar", aboutPlayerId: "x", aboutTeam: "agents" });
    const Lov = P("العاشق", "agents", { type: "habib", belovedId: Bel.id });
    const Agt = P("عميل", "agents", { type: "khabar", aboutPlayerId: "x", aboutTeam: "loyalists" });
    const r = show("غرام والحبيب فاز", [Bel, Lov, Agt], Agt.id);
    const w = (id: string) => r.results.find((x) => x.playerId === id)!.won;
    expect(w(Bel.id)).toBe(true); // عميل انسجن → الجماعة فازوا
    expect(w(Lov.id)).toBe(true); // حبيبه فاز
  });

  it("تعادل (ما أحد انسجن) → العملاء يفوزون", () => {
    const A = P("جماعة", "loyalists", { type: "sayda", pair: ["x", "y"], sharedTeam: "loyalists" });
    const B = P("عميل", "agents", { type: "khabar", aboutPlayerId: "x", aboutTeam: "loyalists" });
    const r = show("تعادل", [A, B], null);
    const w = (id: string) => r.results.find((x) => x.playerId === id)!.won;
    expect(w(A.id)).toBe(false);
    expect(w(B.id)).toBe(true);
  });
});
