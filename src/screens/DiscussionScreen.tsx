import { GameState } from "../types";
import { Action } from "../game/gameReducer";
import { PUBLIC_LABEL, PUBLIC_ICON } from "../game/labels";
import { publicKind } from "../types";
import { HoldButton } from "./HoldButton";
import { Avatar } from "./Avatar";

interface Props {
  state: GameState;
  dispatch: (a: Action) => void;
}

export function DiscussionScreen({ state, dispatch }: Props) {
  return (
    <div className="col" style={{ flex: 1 }}>
      <div className="card col">
        <div className="big">النقاش</div>
        <div className="note">
          هذي عمليات الطاولة المكشوفة. البرقيات نوعها مخفي. اتناقشوا، شكّوا، وبعدها صوّتوا.
        </div>
      </div>

      <div className="col">
        {state.players.map((p) => {
          const kind = publicKind(p.card.type);
          return (
            <div className="player-row" key={p.id}>
              <Avatar name={p.name} size={34} />
              <span className="name">{p.name}</span>
              <span className={`pill ${kind === "telegram" ? "neutral" : ""}`}>
                <span className="pill-icon" aria-hidden="true">{PUBLIC_ICON[kind]}</span>
                {PUBLIC_LABEL[kind]}
              </span>
            </div>
          );
        })}
      </div>

      <div className="spacer" />
      <HoldButton onComplete={() => dispatch({ kind: "goVoting" })}>ابدأوا التصويت</HoldButton>
    </div>
  );
}
