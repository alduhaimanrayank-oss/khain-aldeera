import { useState } from "react";
import { createPortal } from "react-dom";
import { coin } from "./ui";

const KEY = "khain-onboarded";
export const hasOnboarded = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };
export const setOnboarded = () => { try { localStorage.setItem(KEY, "1"); } catch { /* private mode */ } };

type Slide = { title: string; body: string; art?: "coins" };
const SLIDES: Slide[] = [
  { title: "خائن الديرة", body: "لعبة خداع بين فريقين سريين.", art: "coins" },
  { title: "فريقك سري", body: "كل واحد يستلم فريقه بالسر ما يشوفه غيره. العملاء يعرفون بعض، والجماعة يدوّرون عليهم." },
  { title: "العمليات بالدور", body: "كل لاعب بالدور ينفّذ عمليته بسرّية، والباقين يشوفون نوع العملية بدون محتواها." },
  { title: "المجلس ثم التصويت", body: "تتناقشون عن العمليات اللي جتكم، والبعض يكذب، وبعدها تصوّتون بالسر. اللي ياخذ أكثر أصوات ينسجن، وتنكشف هويته." },
  { title: "مين يفوز؟", body: "الجماعة تفوز إذا انسجن عميل. العملاء يفوزون إذا انسجن بريء. والتعادل يخدم العملاء." },
];

export function Onboarding({ onDone }: { onDone: () => void }) {
  const [i, setI] = useState(0);
  const s = SLIDES[i];
  const last = i === SLIDES.length - 1;
  return createPortal(
    <div className="overlay onboarding">
      <div className="card stack center onboard-card">
        {s.art === "coins" && (
          <div className="row" style={{ justifyContent: "center", gap: 18 }}>
            <img className="team-coin" src={coin("loyalists")} width={72} height={72} alt="" />
            <img className="team-coin" src={coin("agents")} width={72} height={72} alt="" />
          </div>
        )}
        <div className="op-title xl anim-pop" key={i}>{s.title}</div>
        <div className="note anim-rise" key={"b" + i}>{s.body}</div>
        <div className="onboard-dots">{SLIDES.map((_, k) => <span key={k} className={`odot ${k === i ? "on" : ""}`} />)}</div>
        {last ? (
          <button className="btn w100" onClick={onDone}>يلا نبدأ ✓</button>
        ) : (
          <div className="row w100">
            <button className="btn" onClick={() => setI(i + 1)}>التالي ←</button>
            <button className="btn ghost" onClick={onDone}>تخطّي</button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
