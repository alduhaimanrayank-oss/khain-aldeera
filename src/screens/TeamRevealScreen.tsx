import { useState } from "react";
import { GameState } from "../types";
import { Action } from "../game/gameReducer";
import { TEAM_GOAL, TEAM_LABEL } from "../game/labels";
import { PassGate } from "./PassGate";
import { HoldButton } from "./HoldButton";
import { Avatar } from "./Avatar";
import { TeamEmblem } from "./Emblems";

interface Props {
  state: GameState;
  dispatch: (a: Action) => void;
}

export function TeamRevealScreen({ state, dispatch }: Props) {
  const [ready, setReady] = useState(false);
  const player = state.players[state.revealIndex];
  const isLast = state.revealIndex === state.players.length - 1;
  // Show the ORIGINAL team — a خائن (sleeper) only discovers the flip later in العمليات.
  const team = player.originalTeam;
  const loyal = team === "loyalists";
  // العملاء know each other: list the other (originally) agent players.
  const fellowAgents = state.players
    .filter((p) => p.id !== player.id && p.originalTeam === "agents")
    .map((p) => p.name);

  if (!ready) {
    return (
      <PassGate
        name={player.name}
        note="بتشوف فريقك بس. لا أحد ثاني يطّلع."
        onReady={() => setReady(true)}
      />
    );
  }

  return (
    <div className="col" style={{ flex: 1 }}>
      <div className="center muted">{player.name}</div>
      <div className="center">
        <TeamEmblem team={team} size={104} />
      </div>
      <div className={`team-banner ${loyal ? "loyal" : "agent"}`}>{TEAM_LABEL[team]}</div>
      <div className="card center">
        <div className="big">{TEAM_GOAL[team]}</div>
        <div className="note" style={{ marginTop: 8 }}>
          {loyal
            ? "تربح إذا انسجن عميل. خلّك حذر — لا تنفضح."
            : "تربح إذا انسجن بريء. موّه على الجماعة."}
        </div>
      </div>
      {!loyal && (
        <div className="card center col">
          <div className="muted">العملاء اللي معك</div>
          <div className="chips">
            {fellowAgents.length ? (
              fellowAgents.map((nm) => (
                <span className="chip" key={nm}>
                  <Avatar name={nm} size={26} />
                  {nm}
                </span>
              ))
            ) : (
              <span className="big">—</span>
            )}
          </div>
        </div>
      )}
      <div className="spacer" />
      <HoldButton
        onComplete={() => {
          setReady(false);
          dispatch({ kind: "nextReveal" });
        }}
      >
        {isLast ? "خلّصنا — للعمليات" : "خلّصت، مرّر للتالي"}
      </HoldButton>
    </div>
  );
}
