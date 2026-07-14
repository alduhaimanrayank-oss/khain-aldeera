import { useState } from "react";
import { emit } from "../net";
import { Header } from "../Header";
import { Dots, TEAM, coin, SkipButton } from "../ui";
import type { View } from "../../shared/protocol";

export function Assignments({ v }: { v: View }) {
  const [step, setStep] = useState<"intro" | "team">("intro");
  const continued = (v.readySeats ?? []).includes(v.you.seat);

  // 3) waiting — your team is hidden again; see who continued / who's still viewing
  if (continued) {
    return (
      <div className="screen">
        <Header v={v} />
        <div className="card stack center">
          <div className="op-title anim-pop">تمام ✓</div>
          <div className="note anim-rise d1">في انتظار بقية اللاعبين يطالعون فرقهم ويكمّلون.</div>
          <div className="muted anim-rise d2">كمّلوا: {v.readyCount}/{v.players.length}</div>
          <div className="list w100">
            {v.players.map((p, i) => {
              const done = (v.readySeats ?? []).includes(p.seat);
              return (
                <div className="prow anim-rise" style={{ animationDelay: `${0.2 + i * 0.07}s` }} key={p.seat}>
                  <span>{p.name}{p.seat === v.you.seat ? " (أنت)" : ""}</span>
                  <span key={done ? "d" : "w"} className={`pill ${done ? "anim-pop" : "neutral"}`}>{done ? "كمّل ✓" : <>يطالع فريقه<Dots /></>}</span>
                </div>
              );
            })}
          </div>
          <SkipButton v={v} />
        </div>
      </div>
    );
  }

  // 1) intro — what happens next (each at their own pace)
  if (step === "intro") {
    return (
      <div className="screen">
        <Header v={v} />
        <div className="card stack center">
          <div className="op-title xl anim-pop">انطلقت الجولة</div>
          <div className="note anim-rise d2">
            تم تعيينك في فريق سري. كل واحد يطالع فريقه لحاله وما احد يعرف فريق الثاني. اقراه زين واحفظه.
          </div>
          <button className="btn anim-rise d3" onClick={() => setStep("team")}>اعرض فريقي ←</button>
        </div>
      </div>
    );
  }

  // 2) the assigned team
  const mates = v.teammates ?? [];
  const matesLabel = mates.length === 1 ? "العميل اللي معك" : "العملاء اللي معك";
  return (
    <div className="screen">
      <Header v={v} />
      <div className="card stack center">
        <img className="team-coin team-logo anim-coin" src={coin(v.myTeam!)} width={150} height={150} alt="" />
        <div className={`team-title ${v.myTeam} anim-pop d1`}>{TEAM[v.myTeam!]}</div>
        <div className="note anim-rise d2">{v.myTeam === "loyalists" ? "تربح إذا انسجن عميل." : "تربح إذا انسجن بريء."}</div>
        {v.teammates && (
          <div className="result-line anim-rise d3">{matesLabel}: <b>{mates.length ? mates.join("، ") : "— (انت لحالك)"}</b></div>
        )}
        <div className="muted anim-rise d3">حفظت فريقك؟ كمّل.</div>
        <button className="btn anim-rise d4" onClick={() => emit("assign:ready")}>متابعة ←</button>
        <button className="btn link anim-rise d4" onClick={() => setStep("intro")}>رجوع</button>
      </div>
    </div>
  );
}
