import { useState, useEffect, useRef } from "react";
import QR from "qrcode";
import { emit, leave } from "../net";
import { sfx } from "../sound";
import { Header } from "../Header";
import { Dots, agentsWord } from "../ui";
import { Onboarding, hasOnboarded, setOnboarded } from "../Onboarding";
import { isTouch } from "../device";
import { joinLink } from "../invite";
import type { View } from "../../shared/protocol";

// Two ways in: whoever is beside you points a phone camera at the QR (it opens the
// link, which lands on the name field); whoever isn't gets the link — through the
// phone's own share sheet, or copied on a computer.
function ShareBlock({ code }: { code: string }) {
  const link = joinLink(code);
  const sheet = isTouch() && !!navigator.share;
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    // "L" keeps the squares big (easier from across a table); a clean screen needs no more
    QR.toDataURL(link, { margin: 3, width: 560, errorCorrectionLevel: "L", color: { dark: "#2a1d12", light: "#f3e9d8" } })
      .then(setQr).catch(() => setQr(""));
  }, [link]);
  const send = async () => {
    try {
      if (sheet) { await navigator.share({ text: `تعال العب خائن الديرة معنا، كود الغرفة: ${code}`, url: link }); return; }
      await navigator.clipboard.writeText(link);
      setCopied(true); setTimeout(() => setCopied(false), 1600);
    } catch { /* share sheet dismissed / clipboard blocked */ }
  };
  return (
    <div className="share">
      <div className="share-code">
        <div className="muted">كود الغرفة، وزّعه على صحبك</div>
        <div className="code-big anim-pop">{code}</div>
      </div>
      <div className="share-qr">
        {qr && <img className="qr anim-pop" src={qr} alt="رمز الدخول للغرفة" />}
        <div className="muted">خلّي صاحبك يمسحه بكاميرا جواله يدخل على طول</div>
      </div>
      {(sheet || navigator.clipboard) && (
        <button className={`btn share-send anim-pop ${sheet ? "outline" : ""}`} onClick={send}>{copied ? "تم نسخ الرابط ✓" : sheet ? "أرسل رابط الدعوة" : "انسخ رابط الدعوة"}</button>
      )}
    </div>
  );
}

// how many عملاء: the host taps, everyone sees. Untouched, it follows the table size.
const AGENT_CHOICES: [number, string][] = [[1, "١"], [2, "٢"], [3, "٣"]];
function AgentsBlock({ v }: { v: View }) {
  const agents = v.agentCount!;
  return (
    <div className="setup-fixed stack anim-rise d1">
      {v.you.isHost && (
        <>
          <div>عدد العملاء</div>
          <div className="row w100" role="group" aria-label="عدد العملاء">
            {AGENT_CHOICES.map(([n, label]) => (
              <button key={n} className={`choice ${n === agents ? "sel" : ""}`} aria-pressed={n === agents} disabled={n > v.agentMax!}
                onClick={() => { sfx.tick(); emit("host:setAgents", { count: n }); }}>{label}</button>
            ))}
          </div>
          {v.agentMax! < 3 && <div className="muted">٣ عملاء تحتاج ٧ لاعبين على الأقل</div>}
        </>
      )}
      <div>
        {v.canStart
          ? <>بهالعدد ({v.players.length}): <span className="loyal">{v.players.length - agents} جماعة</span> · <span className="agent">{agentsWord(agents)}</span></>
          : <>اللعبة من <b>٥</b> إلى <b>١٠</b> لاعبين</>}
      </div>
    </div>
  );
}

export function Lobby({ v }: { v: View }) {
  const host = v.you.isHost;
  // someone who scanned the QR went straight to the name box; the tutorial waits for them here
  const [intro, setIntro] = useState(() => !hasOnboarded());
  // gentle chime when the roster grows (someone joined) — not on first render
  const prevCount = useRef(v.players.length);
  useEffect(() => {
    if (v.players.length > prevCount.current) sfx.join();
    prevCount.current = v.players.length;
  }, [v.players.length]);
  return (
    <div className="screen">
      {intro && <Onboarding onDone={() => { setOnboarded(); setIntro(false); }} />}
      <Header v={v} />
      <div className="card clear stack">
        <ShareBlock code={v.code} />
        <AgentsBlock v={v} />
        <div className="muted">اللاعبين ({v.players.length}/{v.maxPlayers}):</div>
        <div className="list">
          {v.players.map((p, i) => (
            <div className="prow anim-rise" style={{ animationDelay: `${i * 0.07}s` }} key={p.seat}>
              <span>{p.name}{p.isHost ? <span className="muted"> · المضيف</span> : ""}</span>
              <span className="row" style={{ gap: 8, alignItems: "center" }}>
                {host && !p.isHost && <button className="kick-btn" aria-label={`اطرد ${p.name}`} onClick={() => emit("host:kick", { targetSeat: p.seat })}>✕</button>}
                <span className={p.connected ? "dot on" : "dot"} />
              </span>
            </div>
          ))}
        </div>
        {host ? (
          <button className="btn cta anim-rise d3" disabled={!v.canStart} onClick={() => emit("host:start")}>{v.canStart ? `ابدأ اللعبة بـ ${v.players.length} لاعبين` : `محتاجين ٥ على الأقل · ${v.players.length}/5`}</button>
        ) : (
          <div className="center muted anim-rise d3">{v.canStart ? <>في انتظار المضيف يبدأ<Dots /></> : `بانتظار اكتمال ٥ لاعبين على الأقل · ${v.players.length}/5`}</div>
        )}
        <button className="btn link" onClick={leave}>خروج</button>
      </div>
    </div>
  );
}
