import { useState } from "react";
import { GameState, PlayerId } from "../types";
import { Action } from "../game/gameReducer";
import { PassGate } from "./PassGate";
import { HoldButton } from "./HoldButton";
import { Avatar } from "./Avatar";
import { activatable } from "./a11y";

interface Props {
  state: GameState;
  dispatch: (a: Action) => void;
}

/** Count votes per target, then derive the strict-plurality winner. */
function tally(votes: Record<PlayerId, PlayerId>): {
  counts: Record<PlayerId, number>;
  jailedId: PlayerId | null;
} {
  const counts: Record<PlayerId, number> = {};
  for (const target of Object.values(votes)) {
    counts[target] = (counts[target] ?? 0) + 1;
  }
  let max = 0;
  let leaders: PlayerId[] = [];
  for (const [id, n] of Object.entries(counts)) {
    if (n > max) {
      max = n;
      leaders = [id];
    } else if (n === max) {
      leaders.push(id);
    }
  }
  // A tie for the top → null (no one jailed → العملاء win).
  return { counts, jailedId: leaders.length === 1 ? leaders[0] : null };
}

export function VotingScreen({ state, dispatch }: Props) {
  const [index, setIndex] = useState(0);
  const [ready, setReady] = useState(false);
  const [votes, setVotes] = useState<Record<PlayerId, PlayerId>>({});
  const [done, setDone] = useState(false);

  const players = state.players;
  const voter = players[index];

  // ---- All votes are in: reveal to the whole table ----
  if (done) {
    return (
      <div className="col" style={{ flex: 1 }}>
        <div className="card center col">
          <div className="big">خلّصنا التصويت</div>
          <div className="note">
            حطّوا الجوال بالنص واكشفوا النتيجة للطاولة كلها. إذا تعادلت الأصوات، ما أحد ينسجن
            والعملاء يربحون.
          </div>
        </div>
        <div className="spacer" />
        <HoldButton
          className="btn danger"
          onComplete={() => {
            const { counts, jailedId } = tally(votes);
            dispatch({ kind: "castVote", jailedId, voteCounts: counts });
          }}
        >
          اكشفوا النتيجة
        </HoldButton>
      </div>
    );
  }

  // ---- Secret pass-and-play vote ----
  if (!ready) {
    return (
      <>
        <div className="center muted">
          التصويت — لاعب {index + 1} من {players.length}
        </div>
        <PassGate
          name={voter.name}
          note="صوّت بسرّية على مين تبي ينسجن. لا أحد يشوف صوتك."
          onReady={() => setReady(true)}
        />
      </>
    );
  }

  const castFor = (targetId: PlayerId) => {
    const next = { ...votes, [voter.id]: targetId };
    setVotes(next);
    if (index === players.length - 1) {
      setDone(true);
    } else {
      setIndex(index + 1);
      setReady(false);
    }
  };

  return (
    <div className="col" style={{ flex: 1 }}>
      <div className="center">
        <div className="muted">{voter.name}</div>
        <div className="big" style={{ color: "var(--accent)" }}>
          مين ينسجن؟
        </div>
      </div>
      <div className="choice-grid">
        {players.map((p) => (
          <div
            key={p.id}
            className="choice"
            onClick={() => castFor(p.id)}
            aria-label={p.id === voter.id ? `${p.name} (أنا)` : p.name}
            {...activatable(() => castFor(p.id))}
          >
            <Avatar name={p.name} size={36} />
            <span>
              {p.name}
              {p.id === voter.id && <span className="muted"> (أنا)</span>}
            </span>
          </div>
        ))}
      </div>
      <div className="center note">اختر اسم — يُسجّل صوتك ويمرّر الجوال للتالي</div>
    </div>
  );
}
