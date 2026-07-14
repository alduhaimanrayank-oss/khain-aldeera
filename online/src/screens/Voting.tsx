import { emit } from "../net";
import { sfx } from "../sound";
import { Header } from "../Header";
import { Dots, SkipButton } from "../ui";
import type { View } from "../../shared/protocol";

export function Voting({ v }: { v: View }) {
  const allVoted = (v.votedCount ?? 0) >= v.players.length;
  return (
    <div className="screen">
      <Header v={v} />
      <div className="card stack center">
        <div className="op-title xl anim-pop">مين ينسجن؟</div>
        {v.iVoted ? (
          <>
            <div className="result-line anim-pop">✓ صوتك تسجّل</div>
            <div className="muted anim-rise d1">صوّتوا: {v.votedCount}/{v.players.length}</div>
            {allVoted ? (
              v.you.isHost
                ? <button className="btn danger anim-pop d2" onClick={() => emit("host:showResults")}>اكشف النتيجة</button>
                : <div className="muted anim-rise d2">صوّتوا الكل — المضيف بيكشف النتيجة<Dots /></div>
            ) : (
              <>
                <div className="muted anim-rise d2">ننتظر الباقي<Dots /></div>
                <SkipButton v={v} />
              </>
            )}
          </>
        ) : (
          <div className="grid anim-rise d1">
            {v.players.map((p) => (
              <button key={p.seat} className="choice" onClick={() => { sfx.tick(); emit("vote:cast", { targetSeat: p.seat }); }}>
                {p.name}{p.seat === v.you.seat ? " (أنا)" : ""}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
