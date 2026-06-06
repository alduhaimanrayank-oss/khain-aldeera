import { useMemo, useState } from "react";
import { GameState, PlayerResult, isConditionalWin } from "../types";
import { Action } from "../game/gameReducer";
import { computeResults } from "../game/winComputation";
import { CARD_LABEL, TEAM_LABEL } from "../game/labels";
import { Avatar } from "./Avatar";
import { TeamEmblem } from "./Emblems";
import { CoinFlip } from "./Coin";
import { HoldButton } from "./HoldButton";

interface Props {
  state: GameState;
  dispatch: (a: Action) => void;
}

export function ResultsScreen({ state, dispatch }: Props) {
  const jailedId = state.jailedId ?? null;
  const round = useMemo(() => computeResults(state.players, jailedId), [state.players, jailedId]);
  const jailed = state.players.find((p) => p.id === jailedId) ?? null;
  const byId = new Map(state.players.map((p) => [p.id, p]));

  // Suspense: spin the coin for the jailed player first, then show full results.
  const [stage, setStage] = useState<"flip" | "full">(jailed ? "flip" : "full");
  const [landed, setLanded] = useState(false);

  // ---- Coin-flip suspense reveal of the jailed player's agency ----
  if (stage === "flip" && jailed) {
    return (
      <div className="col" style={{ flex: 1, justifyContent: "center", textAlign: "center" }}>
        <div className="muted">انسجن</div>
        <div className="jailed-wrap" style={{ alignSelf: "center" }}>
          <Avatar name={jailed.name} size={84} />
          <span className="stamp">مسجون</span>
        </div>
        <div className="huge">{jailed.name}</div>
        <div className={`reveal-line ${landed ? "show" : ""}`}>
          {landed ? `يشتغل لـ ${TEAM_LABEL[jailed.team]}` : "يشتغل لـ…"}
        </div>
        <div className="spacer" />
        <div className="coin-flip-stage">
          <CoinFlip team={jailed.team} size={210} onSettle={() => setLanded(true)} />
        </div>
        <div className="spacer" />
        {landed ? (
          <HoldButton onComplete={() => setStage("full")}>النتيجة الكاملة</HoldButton>
        ) : (
          <div className="note">…</div>
        )}
      </div>
    );
  }

  // Anonymous tally: who got how many votes (not who voted for whom).
  const counts = state.voteCounts ?? {};
  const tallyRows = state.players
    .map((p) => ({ name: p.name, votes: counts[p.id] ?? 0 }))
    .filter((r) => r.votes > 0)
    .sort((a, b) => b.votes - a.votes);

  const winners = round.results.filter((r) => r.won);
  const losers = round.results.filter((r) => !r.won);

  // Each player's row reveals their true agency coin in the same trailing spot.
  const Row = (r: PlayerResult) => {
    const p = byId.get(r.playerId)!;
    const conditional = isConditionalWin(p.card.type);
    return (
      <div className={`result-row ${r.won ? "win" : "lose"}`} key={r.playerId}>
        <Avatar name={p.name} size={34} />
        <div className="result-body">
          <div className="big" style={{ fontSize: 18 }}>
            {p.name} <span className="muted" style={{ fontSize: 14 }}>· {CARD_LABEL[p.card.type]}</span>
          </div>
          {conditional && <div className="reason">{r.reason}</div>}
        </div>
        <TeamEmblem team={p.team} size={32} />
      </div>
    );
  };

  return (
    <div className="col" style={{ flex: 1 }}>
      <div className="card center col">
        {jailed ? (
          <>
            <div className="muted">انسجن</div>
            <div className="row" style={{ alignItems: "center", justifyContent: "center", gap: 14 }}>
              <div className="jailed-wrap">
                <Avatar name={jailed.name} size={80} />
                <span className="stamp">مسجون</span>
              </div>
              <TeamEmblem team={jailed.team} size={66} />
            </div>
            <div className="huge">{jailed.name}</div>
            <span className={`pill ${jailed.team === "loyalists" ? "loyal" : "agent"}`}>
              كان مع {TEAM_LABEL[jailed.team]}
            </span>
          </>
        ) : (
          <>
            <div className="muted">تعادل التصويت</div>
            <div className="huge">ما أحد انسجن</div>
          </>
        )}
        <div className="divider" />
        {round.winningTeam === "none" ? (
          <div className="results-victory spoiler">
            <div className="huge">🔥</div>
            <div className="big">الانتحاري حرق الجولة</div>
            <div className="note">ما فاز ولا فريق — بس هو اللي كسبها</div>
          </div>
        ) : (
          <div className="results-victory">
            <TeamEmblem team={round.winningTeam} size={64} />
            <div className="big">فازت {TEAM_LABEL[round.winningTeam]} 🏆</div>
          </div>
        )}
      </div>

      {tallyRows.length > 0 && (
        <div className="card col">
          <div className="big">الأصوات</div>
          {tallyRows.map((r) => (
            <div className="player-row" key={r.name}>
              <Avatar name={r.name} size={30} />
              <span className="name">{r.name}</span>
              <span className="pill neutral">
                {r.votes} {r.votes === 1 ? "صوت" : "أصوات"}
              </span>
            </div>
          ))}
        </div>
      )}

      {winners.length > 0 && (
        <div className="col">
          <div className="big" style={{ color: "#6fd49a" }}>الفايزين 🏆</div>
          {winners.map(Row)}
        </div>
      )}

      {losers.length > 0 && (
        <div className="col">
          <div className="big" style={{ color: "#ef8276" }}>الخسرانين</div>
          {losers.map(Row)}
        </div>
      )}

      <div className="spacer" />
      <button className="btn" onClick={() => dispatch({ kind: "playAgainSameNames" })}>
        جولة جديدة بنفس اللاعبين
      </button>
      <button className="btn ghost" onClick={() => dispatch({ kind: "newGame" })}>
        لعبة جديدة من الأول
      </button>
    </div>
  );
}
