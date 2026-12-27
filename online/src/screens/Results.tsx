import { useState, useEffect } from "react";
import { emit } from "../net";
import { sfx } from "../sound";
import { Header } from "../Header";
import { Dots, TEAM, TEAM_LAM, coin, CEREMONY, spinTrans } from "../ui";
import type { View } from "../../shared/protocol";

// the coin lands on `landTeam` after a long decelerating spin. If the jailed
// player is a خائن (landTeam ≠ finalTeam) it holds, then flips over slowly.
function CoinFlip({ landTeam, finalTeam }: { landTeam: string; finalTeam: string }) {
  const [stage, setStage] = useState(0); // 0 idle → 1 spin+land → 2 flipped over
  useEffect(() => {
    const raf = requestAnimationFrame(() => { setStage(1); sfx.coinSpin(); });
    const land = setTimeout(() => sfx.coinLand(), CEREMONY.coinSpinMs);
    const flip = landTeam !== finalTeam ? setTimeout(() => { setStage(2); sfx.flip(); }, CEREMONY.coinSpinMs + CEREMONY.khainHoldMs) : null;
    return () => { cancelAnimationFrame(raf); clearTimeout(land); if (flip) clearTimeout(flip); };
  }, [landTeam, finalTeam]);
  const base = landTeam === "agents" ? 2340 : 2160; // odd/even half-turns → back(عملاء)/front(جماعة)
  const rot = stage === 0 ? 0 : stage === 1 ? base : base + 180;
  const trans = stage === 1 ? spinTrans : stage === 2 ? CEREMONY.flipTrans : "none";
  return (
    <div className="coin3d big">
      <div className="coin3d-inner" style={{ transform: `rotateY(${rot}deg)`, transition: trans }}>
        <img className="coin-face front" src="/logo-loyalists.png" alt="" />
        <img className="coin-face back" src="/logo-agents.png" alt="" />
      </div>
    </div>
  );
}

// Auto-playing reveal timeline (every client runs it the moment the host reveals):
//  0 name → 1 «تم القبض» stamp → 2 coin spins onto the ORIGINAL team → 3 «كان من …!»
//  → (خائن only: coin holds, flips over → 4 «خاين!») → lift → winners/losers one-by-one.
export function Results({ v }: { v: View }) {
  const r = v.result!;
  const jailedRow = r.jailedName ? r.rows.find((x) => x.name === r.jailedName) ?? null : null;
  const jailed = !!jailedRow;
  const isKhain = !!jailedRow && jailedRow.team !== jailedRow.originalTeam; // منقلب
  const [step, setStep] = useState(0);
  // The effects depend on plain true/false values, never on `jailedRow`: every update from the
  // server (any phone locking or coming back) builds a new row, and that replayed the whole ceremony.
  useEffect(() => {
    const deltas = jailed ? (isKhain ? CEREMONY.steps.khain : CEREMONY.steps.jailed) : CEREMONY.steps.tie;
    const timers: ReturnType<typeof setTimeout>[] = [];
    let acc = 0;
    deltas.forEach((d, i) => { acc += d; timers.push(setTimeout(() => setStep(i + 1), acc)); });
    return () => timers.forEach(clearTimeout);
  }, [jailed, isKhain]);

  const liftAt = isKhain ? 5 : 4;
  const bodyVisible = jailedRow ? step >= liftAt + 1 : step >= 1;
  useEffect(() => { // sound beats of the ceremony
    if (jailed && step === 1) sfx.stamp();
    if (step === (jailed ? liftAt + 1 : 1)) (r.winningTeam === "none" ? sfx.burn() : sfx.win());
  }, [step, jailed, liftAt, r.winningTeam]);
  return (
    <div className="screen">
      <Header v={v} />
      <div className="card stack center">
        {jailedRow ? (
          <div className={`jail-block ${step >= liftAt ? "lifted" : ""}`}>
            <div className="jail-name-wrap">
              <div className="huge">{jailedRow.name}</div>
              {step >= 1 && <div className="stamp overlay">تم القبض</div>}
            </div>
            {step >= 2 && step < liftAt && <CoinFlip landTeam={jailedRow.originalTeam} finalTeam={jailedRow.team} />}
            {step >= 3 && (isKhain && step >= 4 ? (
              <div key="khain" className={`team-title ${jailedRow.team} reveal-pop`}>
                خاين! جحد {TEAM[jailedRow.originalTeam]} وانضم {TEAM_LAM[jailedRow.team]}
              </div>
            ) : (
              <div key="team" className={`team-title ${jailedRow.originalTeam} reveal-pop`}>كان من {TEAM[jailedRow.originalTeam]}!</div>
            ))}
          </div>
        ) : (
          <>
            <div className="muted">تعادل التصويت</div>
            <div className="huge">ما أحد انسجن</div>
          </>
        )}

        {bodyVisible && <ResultsBody v={v} r={r} />}
      </div>
    </div>
  );
}

function ResultsBody({ v, r }: { v: View; r: NonNullable<View["result"]> }) {
  const winners = r.rows.filter((x) => x.won);
  const losers = r.rows.filter((x) => !x.won);
  // one-by-one stagger: winners title, winner rows, losers title, loser rows, then controls
  const lTitleIdx = 1 + winners.length;
  const ctrlIdx = lTitleIdx + 1 + losers.length;
  const delay = (i: number) => ({ animationDelay: `${i * CEREMONY.rowStaggerS}s` });
  return (
    <>
      {r.winningTeam === "none" ? (
        <div className="team-title agent reveal-pop">الانتحاري حرق الجولة على الكل</div>
      ) : (
        <div className="victory reveal-pop">
          <img className="team-coin" src={coin(r.winningTeam)} width={84} height={84} alt="" />
          <div className="team-title big">فازت {TEAM[r.winningTeam]}</div>
        </div>
      )}
      <ResultGroup title="الفايزين" color="#6fd49a" rows={winners} startIdx={0} />
      <ResultGroup title="الخسرانين" color="#ef8276" rows={losers} startIdx={lTitleIdx} />
      {r.tally.length > 0 && (
        <div className="list w100 reveal-row" style={delay(ctrlIdx)}>
          <div className="muted">الأصوات</div>
          {r.tally.map((t) => <div className="prow" key={t.name}><span>{t.name}</span><span className="pill neutral">{t.votes}</span></div>)}
        </div>
      )}
      {v.you.isHost ? (
        <div className="row w100 reveal-row" style={delay(ctrlIdx + 1)}>
          <button className="btn" onClick={() => emit("host:playAgain")}>جولة جديدة</button>
          <button className="btn ghost" onClick={() => emit("host:toLobby")}>للوبي</button>
        </div>
      ) : <div className="muted reveal-row" style={delay(ctrlIdx + 1)}>المضيف يبدأ الجولة الجاية<Dots /></div>}
    </>
  );
}

function ResultGroup({ title, color, rows, startIdx }: { title: string; color: string; startIdx: number; rows: { name: string; team: string; cardLabel: string; reason: string }[] }) {
  if (!rows.length) return null;
  return (
    <div className="w100">
      <div className="op-title reveal-row" style={{ color, animationDelay: `${startIdx * CEREMONY.rowStaggerS}s` }}>{title}</div>
      {rows.map((x, i) => (
        <div className="result-row reveal-row" key={i} style={{ animationDelay: `${(startIdx + 1 + i) * CEREMONY.rowStaggerS}s` }}>
          <img className="team-coin sm" src={coin(x.team)} width={30} height={30} alt="" />
          <div className="grow">
            <div><b>{x.name}</b> <span className="muted">· {x.cardLabel}</span></div>
            {x.reason && <div className="reason">{x.reason}</div>}
          </div>
        </div>
      ))}
    </div>
  );
}
