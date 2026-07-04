import { emit } from "../net";
import { Header } from "../Header";
import { Dots } from "../ui";
import type { View } from "../../shared/protocol";

export function Discussion({ v }: { v: View }) {
  return (
    <div className="screen">
      <Header v={v} />
      <div className="card stack">
        <div className="op-title xl center anim-pop">المجلس المفتوح</div>
        <div className="list">
          {v.board!.map((b, i) => (
            <div className="prow anim-rise" style={{ animationDelay: `${0.2 + i * 0.09}s` }} key={b.seat}>
              <span>{b.name}{b.detail && <span className="muted"> — {b.detail}</span>}</span>
              <span className={`pill ${b.publicKind === "telegram" ? "neutral" : ""}`}>{b.publicLabel}</span>
            </div>
          ))}
        </div>
        {v.you.isHost ? <button className="btn danger anim-rise d4" onClick={() => emit("host:startVoting")}>ابدأوا التصويت</button> : <div className="center muted anim-rise d4">المضيف يبدأ التصويت لما تخلصون نقاش<Dots /></div>}
      </div>
    </div>
  );
}
