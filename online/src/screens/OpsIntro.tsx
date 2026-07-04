import { emit } from "../net";
import { Header } from "../Header";
import { Dots } from "../ui";
import type { View } from "../../shared/protocol";

export function OpsIntro({ v }: { v: View }) {
  return (
    <div className="screen">
      <Header v={v} />
      <div className="card stack center">
        <div className="op-title xl anim-pop">مرحلة العمليات</div>
        <div className="note anim-rise d2">
          كل لاعب بدوره ينفّذ عمليته بسرّية، والباقين يشوفون مين دوره ونوع عمليته. لما يخلّص الكل، نفتح المجلس للنقاش.
        </div>
        {v.you.isHost ? (
          <button className="btn anim-rise d3" onClick={() => emit("host:startOperations")}>ابدأ العمليات ←</button>
        ) : (
          <div className="muted anim-rise d3">المضيف بيبدأ العمليات<Dots /></div>
        )}
      </div>
    </div>
  );
}
