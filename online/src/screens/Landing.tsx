import { useState } from "react";
import { createRoom, joinRoom, takeNotice } from "../net";
import { LandingMenu } from "../Header";
import { Onboarding, hasOnboarded, setOnboarded } from "../Onboarding";

export function Landing() {
  const [name, setName] = useState("");
  // a scanned lobby QR opens «…/?code=XXXX» → pre-fill so friends only type a name
  const [code, setCode] = useState(() => new URLSearchParams(location.search).get("code")?.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4) ?? "");
  const [err, setErr] = useState("");
  const [notice] = useState(takeNotice); // one-shot, e.g. «طردك المضيف»
  const [intro, setIntro] = useState(() => !hasOnboarded()); // first-launch tutorial
  const ok = name.trim().length > 0;
  return (
    <div className="screen">
      {intro && <Onboarding onDone={() => { setOnboarded(); setIntro(false); }} />}
      <div className="card stack landing-card">
        {/* folder menu pinned to THIS card's top corner — next to the content, not the viewport */}
        <LandingMenu />
        {notice && <div className="warn anim-pop">{notice}</div>}
        <div className="logo-title big anim-pop">خائن الديرة</div>
        <div className="muted center anim-rise d1">لعبة الخداع — أونلاين · من ٥ إلى ١٠ لاعبين</div>
        <input className="input anim-rise d2" placeholder="اسمك" value={name} maxLength={16} onChange={(e) => setName(e.target.value)} />
        <button className="btn anim-rise d3" disabled={!ok} onClick={() => createRoom(name.trim())}>أنشئ غرفة (أنت المضيف)</button>
        <div className="divider anim-rise d3">أو</div>
        <div className="row anim-rise d4">
          <input className="input mono" placeholder="الكود" value={code} maxLength={4} onChange={(e) => setCode(e.target.value.toUpperCase())} />
          <button className="btn ghost" disabled={!ok || code.trim().length < 4} onClick={() => joinRoom(code, name.trim(), (r) => setErr(r.ok ? "" : r.error || "خطأ"))}>ادخل</button>
        </div>
        {err && <div className="warn anim-pop">{err}</div>}
      </div>
    </div>
  );
}
