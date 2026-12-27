import { useState } from "react";
import { createRoom, joinRoom, takeNotice } from "../net";
import { LandingMenu } from "../Header";
import { Onboarding, hasOnboarded, setOnboarded } from "../Onboarding";
import { Scanner, canScan } from "../Scanner";
import { inviteCode } from "../invite";
import { ScanIcon } from "../ui";

export function Landing() {
  const [name, setName] = useState("");
  const [code, setCode] = useState(() => inviteCode() ?? "");
  // invite mode: opened via a scanned QR / invite link → show ONLY name + join,
  // so a scanning phone types a name and is in. A link opts back to hosting.
  const [invited, setInvited] = useState(() => inviteCode() !== null);
  const [scanning, setScanning] = useState(false);
  const [err, setErr] = useState("");
  const [notice] = useState(takeNotice); // one-shot, e.g. «طردك المضيف»
  // first-launch tutorial — but a scanned QR goes straight to the name box, and the lobby shows it instead
  const [intro, setIntro] = useState(() => !hasOnboarded() && inviteCode() === null);
  const ok = name.trim().length > 0;
  const join = (c = code) => joinRoom(c, name.trim(), (r) => setErr(r.ok ? "" : r.error || "خطأ"));
  const canJoin = ok && code.trim().length === 4;
  // scanned the host's QR → same place an invite link lands; name already typed → straight in
  const scanned = (c: string) => { setScanning(false); setErr(""); setCode(c); setInvited(true); if (ok) join(c); };
  return (
    <div className="screen">
      {intro && <Onboarding onDone={() => { setOnboarded(); setIntro(false); }} />}
      {scanning && <Scanner onCode={scanned} onClose={() => setScanning(false)} />}
      <div className="card stack landing-card">
        {/* folder menu pinned to THIS card's top corner — next to the content, not the viewport */}
        <LandingMenu />
        {notice && <div className="warn anim-pop">{notice}</div>}
        <div className="logo-title big anim-pop">خائن الديرة</div>
        {invited ? (
          <>
            <div className="muted center anim-rise d1">وصلتك دعوة لغرفة <b className="mono-code">{code}</b>. اكتب اسمك وادخل.</div>
            <input
              className="input anim-rise d2" placeholder="اسمك" value={name} maxLength={16} autoFocus
              autoComplete="off" enterKeyHint="go"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && ok) join(); }}
            />
            <button className="btn anim-rise d3" disabled={!ok} onClick={() => join()}>ادخل الغرفة ←</button>
            {err && <div className="warn anim-pop">{err}</div>}
            <button className="btn link anim-rise d4" onClick={() => setInvited(false)}>ودك تستضيف غرفة جديدة؟</button>
          </>
        ) : (
          <>
            <input className="input anim-rise d2" placeholder="اسمك" value={name} maxLength={16} autoComplete="off" enterKeyHint="done" onChange={(e) => setName(e.target.value)} />
            <button className="btn anim-rise d3" disabled={!ok} onClick={() => createRoom(name.trim(), setErr)}>أنشئ غرفة (أنت المضيف)</button>
            <div className="divider anim-rise d3">أو</div>
            {canScan() && <button className="btn outline anim-rise d3" onClick={() => setScanning(true)}><ScanIcon /> امسح رمز المضيف</button>}
            <div className="row anim-rise d4">
              <input
                className="input mono" placeholder="الكود" value={code} maxLength={4}
                autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck={false} enterKeyHint="go"
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                onKeyDown={(e) => { if (e.key === "Enter" && canJoin) join(); }}
              />
              <button className="btn ghost" disabled={!canJoin} onClick={() => join()}>ادخل</button>
            </div>
            {err && <div className="warn anim-pop">{err}</div>}
          </>
        )}
      </div>
    </div>
  );
}
