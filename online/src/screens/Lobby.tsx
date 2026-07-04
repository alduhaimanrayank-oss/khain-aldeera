import { emit, leave } from "../net";
import { Header } from "../Header";
import { Dots } from "../ui";
import type { View } from "../../shared/protocol";

export function Lobby({ v }: { v: View }) {
  const host = v.you.isHost;
  return (
    <div className="screen">
      <Header v={v} />
      <div className="card clear stack">
        <div className="center">
          <div className="muted">كود الغرفة — وزّعه على صحبك</div>
          <div className="code-big anim-pop">{v.code}</div>
        </div>
        <div className="muted">اللاعبين ({v.players.length}/{v.maxPlayers}):</div>
        <div className="list">
          {v.players.map((p, i) => (
            <div className="prow anim-rise" style={{ animationDelay: `${i * 0.07}s` }} key={p.seat}>
              <span>{p.name}{p.isHost ? <span className="muted"> · المضيف</span> : ""}</span>
              <span className={p.connected ? "dot on" : "dot"} />
            </div>
          ))}
        </div>
        <div className="setup-fixed anim-rise d2">
          {v.canStart
            ? <>بهالعدد ({v.players.length}): <span className="loyal">{v.players.length - (v.agentCount ?? 0)} جماعة</span> · <span className="agent">{v.agentCount} عملاء</span></>
            : <>اللعبة من <b>٥</b> إلى <b>١٠</b> لاعبين — العملاء تقريبًا الثلث</>}
        </div>
        {host ? (
          <button className="btn anim-rise d3" disabled={!v.canStart} onClick={() => emit("host:start")}>{v.canStart ? `ابدأ اللعبة بـ ${v.players.length} لاعبين` : `محتاجين ٥ على الأقل — ${v.players.length}/5`}</button>
        ) : (
          <div className="center muted anim-rise d3">{v.canStart ? <>في انتظار المضيف يبدأ<Dots /></> : `بانتظار اكتمال ٥ لاعبين على الأقل — ${v.players.length}/5`}</div>
        )}
        <button className="btn link" onClick={leave}>خروج</button>
      </div>
    </div>
  );
}
