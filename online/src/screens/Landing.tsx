import { useState, useEffect } from "react";
import { createRoom, joinRoom, cancelEntry, takeNotice, useView } from "../net";
import { LandingMenu } from "../Header";
import { Onboarding, hasOnboarded, setOnboarded } from "../Onboarding";
import { Scanner, canScan } from "../Scanner";
import { inviteCode } from "../invite";
import { ScanIcon, Dots } from "../ui";
import { cleanName, NAME_MAX } from "../../shared/names";

// the page opens at once, but a game server nobody used for a while needs a moment to wake up
function WakeNote() {
  const [late, setLate] = useState(false);
  useEffect(() => { const t = setTimeout(() => setLate(true), 2500); return () => clearTimeout(t); }, []);
  if (!late) return null;
  return (
    <div className="muted center anim-rise" role="status">
      {navigator.onLine ? <>نصحّي اللعبة، تاخذ دقيقة بالكثير. اكتب اسمك على ما تجهز<Dots /></> : "ما فيه إنترنت، شيّك على اتصالك"}
    </div>
  );
}

const DRAFT = "khain-name"; // what's in the name box, so a page refresh doesn't empty it
const draft = () => { try { return sessionStorage.getItem(DRAFT) ?? ""; } catch { return ""; } };

export function Landing() {
  const { entry, connected } = useView();
  const [name, setNameState] = useState(draft);
  const setName = (n: string) => { setNameState(n); try { sessionStorage.setItem(DRAFT, n); } catch { /* storage blocked */ } };
  const [code, setCode] = useState(() => inviteCode() ?? "");
  // invite mode: opened via a scanned QR / invite link → show ONLY name + join,
  // so a scanning phone types a name and is in. A link opts back to hosting.
  const [invited, setInvited] = useState(() => inviteCode() !== null);
  const [scanning, setScanning] = useState(false);
  const [notice] = useState(takeNotice); // one-shot, e.g. «طردك المضيف»
  // first-launch tutorial — but a scanned QR goes straight to the name box, and the lobby shows it instead
  const [intro, setIntro] = useState(() => !hasOnboarded() && inviteCode() === null);
  const busy = entry.state === "sending";
  const ok = !busy && cleanName(name) !== "";
  const canJoin = ok && code.trim().length === 4;
  const join = (c = code) => joinRoom(c, name);
  // scanned the host's QR → same place an invite link lands; name already typed → straight in
  const scanned = (c: string) => { setScanning(false); setCode(c); setInvited(true); if (ok) join(c); };
  const error = entry.error && <div className="warn anim-pop" role="alert">{entry.error}</div>;

  return (
    <div className="screen">
      {intro && <Onboarding onDone={() => { setOnboarded(); setIntro(false); }} />}
      {scanning && <Scanner onCode={scanned} onClose={() => setScanning(false)} />}
      <div className="card stack landing-card">
        {/* folder menu pinned to THIS card's top corner — next to the content, not the viewport */}
        <LandingMenu />
        {notice && <div className="warn anim-pop">{notice}</div>}
        <div className="logo-title big anim-pop">خائن الديرة</div>
        {entry.state === "asking" ? (
          <>
            <div className="note center">«{cleanName(name)}» موجود بالغرفة من جوال ثاني. سألنا المضيف، قل له يوافق<Dots /></div>
            <button className="btn ghost" onClick={cancelEntry}>إلغاء</button>
          </>
        ) : invited ? (
          <>
            <div className="muted center anim-rise d1">وصلتك دعوة لغرفة <b className="mono-code">{code}</b>. اكتب اسمك وادخل.</div>
            <input
              className="input anim-rise d2" placeholder="اسمك" value={name} maxLength={NAME_MAX} autoFocus
              autoComplete="off" enterKeyHint="go"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && ok) join(); }}
            />
            <button className="btn anim-rise d3" disabled={!ok} onClick={() => join()}>{busy ? <>ندخّلك<Dots /></> : "ادخل الغرفة ←"}</button>
            {error}
            <button className="btn link anim-rise d4" onClick={() => setInvited(false)}>ودك تستضيف غرفة جديدة؟</button>
          </>
        ) : (
          <>
            <input className="input anim-rise d2" placeholder="اسمك" value={name} maxLength={NAME_MAX} autoComplete="off" enterKeyHint="done" onChange={(e) => setName(e.target.value)} />
            <button className="btn anim-rise d3" disabled={!ok} onClick={() => createRoom(name)}>{busy ? <>نجهّز<Dots /></> : "أنشئ غرفة (أنت المضيف)"}</button>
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
            {error}
          </>
        )}
        {!connected && <WakeNote />}
      </div>
    </div>
  );
}
