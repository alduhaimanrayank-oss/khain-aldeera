import { useState } from "react";
import { Action } from "../game/gameReducer";
import { MAX_PLAYERS, MIN_PLAYERS, agentCountFor, agentCountBounds } from "../game/distribution";
import { Emblems } from "./Emblems";
import { activatable } from "./a11y";

type Step = "intro" | "slots" | "explain";

export function NamesScreen({ dispatch }: { dispatch: (a: Action) => void }) {
  const [step, setStep] = useState<Step>("intro");
  const [names, setNames] = useState<string[]>(["", "", "", "", ""]);
  const [agentsOverride, setAgentsOverride] = useState<number | null>(null);

  const filled = names.map((n) => n.trim()).filter(Boolean);

  // Duplicate detection (trim + collapse spaces + case-insensitive for any Latin).
  const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
  const normFilled = names.map(norm).filter(Boolean);
  const dupeSet = new Set(normFilled.filter((n, i) => normFilled.indexOf(n) !== i));
  const hasDupes = dupeSet.size > 0;
  const isDupe = (n: string) => n.trim() !== "" && dupeSet.has(norm(n));

  const canStart =
    filled.length >= MIN_PLAYERS && filled.length <= MAX_PLAYERS && !hasDupes;

  const updateName = (i: number, v: string) =>
    setNames(names.map((n, idx) => (idx === i ? v : n)));
  const removeName = (i: number) => setNames(names.filter((_, idx) => idx !== i));
  const addRow = () => names.length < MAX_PLAYERS && setNames([...names, ""]);

  // ---- Intro: artwork + ابدأ ----
  if (step === "intro") {
    return (
      <div className="col" style={{ flex: 1 }}>
        <div className="spacer" />
        <button className="btn" onClick={() => setStep("slots")}>
          ابدأ
        </button>
      </div>
    );
  }

  // ---- Explain: rules + team logos + agent-count control ----
  if (step === "explain") {
    const bounds = agentCountBounds(filled.length);
    const agents = Math.min(Math.max(agentsOverride ?? agentCountFor(filled.length), bounds.min), bounds.max);
    const loyals = filled.length - agents;
    return (
      <div className="col" style={{ flex: 1 }}>
        <div className="telegram" role="note" aria-label="برقية من الراس الكبير">
          <div className="telegram-head">
            <span className="telegram-title">
              <span aria-hidden="true">📨</span> برقية عاجلة
            </span>
            <span className="telegram-tag">سري للغاية</span>
          </div>
          <div className="telegram-body">
            جانا بلاغ إن بينكم خونة… <b>{agents}</b> من أصل <b>{filled.length}</b> عملاء شغّالين مع
            استخبارات خارجية.
            <br />
            كل واحد بيستلم توجيهه السري: بيعرف جهته ووش المطلوب منه.
            <br />
            عندكم فرصة وحدة بس تسجنون فيها شخص واحد، فلا تخربونها.
          </div>
          <div className="telegram-foot">
            <span className="telegram-sig">من: الراس الكبير</span>
            <span className="wax" aria-hidden="true">۞</span>
          </div>
        </div>

        <div className="stepper" role="group" aria-label="عدد العملاء">
          <button
            className="step-btn"
            onClick={() => setAgentsOverride(Math.max(bounds.min, agents - 1))}
            disabled={agents <= bounds.min}
            aria-label="أنقص عميل"
          >
            −
          </button>
          <div className="step-val">
            <span className="agent">العملاء {agents}</span>
            <span className="muted"> · </span>
            <span className="loyal">الجماعة {loyals}</span>
          </div>
          <button
            className="step-btn"
            onClick={() => setAgentsOverride(Math.min(bounds.max, agents + 1))}
            disabled={agents >= bounds.max}
            aria-label="زِد عميل"
          >
            +
          </button>
        </div>

        <div className="spacer" />
        <Emblems />
        <button
          className="btn"
          onClick={() => dispatch({ kind: "deal", names: filled, agentCount: agents })}
        >
          ابدأ
        </button>
      </div>
    );
  }

  // ---- Slots ----
  return (
    <div className="col" style={{ flex: 1 }}>
      <div className="spacer" />
      <div className="panel col">
        {names.map((n, i) => (
          <div className={`player-row${isDupe(n) ? " dupe" : ""}`} key={i}>
            <span className="muted">{i + 1}</span>
            <input
              className="input"
              value={n}
              placeholder={`اسم اللاعب ${i + 1}`}
              aria-label={`اسم اللاعب ${i + 1}`}
              onChange={(e) => updateName(i, e.target.value)}
            />
            {names.length > MIN_PLAYERS && (
              <button className="icon-btn" onClick={() => removeName(i)} aria-label={`حذف اللاعب ${i + 1}`}>
                ✕
              </button>
            )}
          </div>
        ))}
        {names.length < MAX_PLAYERS && (
          <div className="player-row add" onClick={addRow} aria-label="أضف لاعب" {...activatable(addRow)}>
            + أضف لاعب
          </div>
        )}
      </div>
      <div className="spacer" />
      {hasDupes && (
        <div className="warn" role="alert">
          <span aria-hidden="true">⚠️</span> فيه أسماء متكررة — لازم كل لاعب باسم مختلف عشان نفرّق
          بينكم.
        </div>
      )}
      <button className="btn" disabled={!canStart} onClick={() => setStep("explain")}>
        ابدأ
      </button>
    </div>
  );
}
