import { useState, useEffect } from "react";
import { emit } from "../net";
import { Header } from "../Header";
import { Dots, agentsWord } from "../ui";
import type { View } from "../../shared/protocol";

// local per-second countdown, re-synced whenever the server pushes a new value;
// the authoritative auto-advance to voting happens server-side at 0.
function Countdown({ seconds }: { seconds: number }) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    setLeft(seconds);
    const id = setInterval(() => setLeft((s) => (s <= 1 ? 0 : s - 1)), 1000);
    return () => clearInterval(id);
  }, [seconds]);
  const mm = Math.floor(left / 60), ss = left % 60;
  return <div className={`disc-timer ${left <= 10 ? "urgent" : ""}`}>{mm}:{String(ss).padStart(2, "0")}</div>;
}

const DURATIONS: [number, string][] = [[60, "دقيقة"], [120, "دقيقتين"], [180, "٣ دقايق"]];

export function Discussion({ v }: { v: View }) {
  const host = v.you.isHost;
  const timerRunning = v.discussionSecondsLeft != null;
  return (
    <div className="screen">
      <Header v={v} />
      <div className="card stack">
        <div className="op-title xl center anim-pop">مجلس مفتوح</div>
        <div className="center muted anim-rise d1">بينكم <b className="agent">{agentsWord(v.agentCount!)}</b></div>
        {timerRunning && <Countdown seconds={v.discussionSecondsLeft!} />}
        <div className="list">
          {v.board!.map((b, i) => (
            <div className="prow anim-rise" style={{ animationDelay: `${0.2 + i * 0.09}s` }} key={b.seat}>
              <span>{b.name}{b.detail && <span className="muted"> · {b.detail}</span>}</span>
              <span className={`pill ${b.publicKind === "telegram" ? "neutral" : ""}`}>{b.publicLabel}</span>
            </div>
          ))}
        </div>
        {host ? (
          <>
            {!timerRunning && (
              <div className="row anim-rise d3" style={{ justifyContent: "center", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span className="muted">مؤقّت النقاش:</span>
                {DURATIONS.map(([s, label]) => (
                  <button key={s} className="btn ghost sm" onClick={() => emit("host:startTimer", { seconds: s })}>{label}</button>
                ))}
              </div>
            )}
            <button className="btn danger anim-rise d4" onClick={() => emit("host:startVoting")}>ابدأوا التصويت</button>
          </>
        ) : (
          <div className="center muted anim-rise d4">المضيف يبدأ التصويت لما تخلصون نقاش<Dots /></div>
        )}
      </div>
    </div>
  );
}
