import { useState, useEffect, useRef } from "react";
import QR from "qrcode";
import { emit, leave } from "../net";
import { sfx } from "../sound";
import { Header } from "../Header";
import { Dots, useIsMobile } from "../ui";
import type { View } from "../../shared/protocol";

// join link that pre-fills the code — scanning/opening it drops friends straight
// onto the name field (see Landing's ?code= handling)
function joinLink(code: string) { return `${location.origin}/?code=${code}`; }

// Device-split share UI: on PHONES a scannable QR (a friend beside you points
// their camera); on PC a copy-link button (a QR of your own screen is useless to
// you — you send the link over chat instead).
function ShareBlock({ code }: { code: string }) {
  const link = joinLink(code);
  const mobile = useIsMobile();
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!mobile) { setQr(""); return; } // no QR on PC
    QR.toDataURL(link, { margin: 1, width: 240, color: { dark: "#2a1d12", light: "#f3e9d8" } })
      .then(setQr).catch(() => setQr(""));
  }, [link, mobile]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* clipboard blocked */ }
  };
  return (
    <div className="center stack" style={{ gap: 10 }}>
      <div className="muted">كود الغرفة — وزّعه على صحبك</div>
      <div className="code-big anim-pop">{code}</div>
      {mobile ? (
        <>
          {qr && <img className="qr anim-pop" src={qr} width={168} height={168} alt="رمز الدخول" />}
          <div className="muted" style={{ fontSize: 12 }}>خلّي صاحبك يمسح الرمز يدخل على طول</div>
        </>
      ) : (
        <>
          <button className="btn anim-pop" onClick={copy}>{copied ? "تم نسخ الرابط ✓" : "انسخ رابط الدعوة"}</button>
          <div className="muted" style={{ fontSize: 12 }}>ابعت الرابط لصحبك يدخل على طول</div>
        </>
      )}
    </div>
  );
}

export function Lobby({ v }: { v: View }) {
  const host = v.you.isHost;
  // gentle chime when the roster grows (someone joined) — not on first render
  const prevCount = useRef(v.players.length);
  useEffect(() => {
    if (v.players.length > prevCount.current) sfx.join();
    prevCount.current = v.players.length;
  }, [v.players.length]);
  return (
    <div className="screen">
      <Header v={v} />
      <div className="card clear stack">
        <ShareBlock code={v.code} />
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
