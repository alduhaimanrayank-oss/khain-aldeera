import { useState, useEffect } from "react";
import { useView, createRoom, joinRoom, emit, leave } from "./net";
import type { View } from "../shared/protocol";

const TEAM: Record<string, string> = { agents: "العملاء", loyalists: "الجماعة" };
const coin = (team: string) => (team === "agents" ? "/logo-agents.png" : "/logo-loyalists.png");

export function App() {
  const { view, connected } = useView();
  if (!connected && !view) return <Center><div className="muted">…جاري الاتصال بالخادم</div></Center>;
  if (!view) return <Landing />;
  // key by phase → each phase remounts, so its entrance animation plays every transition
  switch (view.phase) {
    case "lobby": return <Lobby key="lobby" v={view} />;
    case "assignments": return <Assignments key="assignments" v={view} />;
    case "opsIntro": return <OpsIntro key="opsIntro" v={view} />;
    case "operations": return <Operations key="operations" v={view} />;
    case "discussion": return <Discussion key="discussion" v={view} />;
    case "voting": return <Voting key="voting" v={view} />;
    case "results": return <Results key="results" v={view} />;
  }
}

// animated waiting ellipsis (replaces static «…» on waiting lines)
function Dots() {
  return <span className="dots-anim"><span>.</span><span>.</span><span>.</span></span>;
}

function Center({ children }: { children: React.ReactNode }) {
  return <div className="screen"><div className="card stack" style={{ maxWidth: 460, margin: "auto" }}>{children}</div></div>;
}
function FolderIcon() {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>;
}
function RestartIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5" /></svg>;
}
function TeamIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="8" r="3.2" /><path d="M3.5 19c.6-3 2.8-4.6 5.5-4.6s4.9 1.6 5.5 4.6" /><path d="M15.5 5.6a3.2 3.2 0 1 1 1.2 6.2" /><path d="M16.6 14.6c2.3.3 3.9 1.8 4.4 4.4" /></svg>;
}

function Header({ v }: { v: View }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [peek, setPeek] = useState(false);
  // go back to your assignment any time mid-game (your own info, shown privately)
  const canPeek = !!v.myTeam && (v.phase === "operations" || v.phase === "discussion" || v.phase === "voting");
  const close = () => { setOpen(false); setConfirm(false); };
  return (
    <div className="header">
      <button className="icon-btn" aria-label="القائمة" onClick={() => { setOpen((o) => !o); setConfirm(false); }}><FolderIcon /></button>
      <span className="logo-title">خائن الديرة</span>
      <div className="header-right">
        <span className="code-chip">الكود: <b>{v.code}</b></span>
        <span className="muted">{v.you.name}</span>
      </div>
      {open && <div className="menu-backdrop" onClick={close} />}
      {open && (
        <div className="menu-panel">
          {v.phase === "lobby" ? (
            <div className="muted center" style={{ padding: 8 }}>لا شي بعد</div>
          ) : confirm ? (
            <div className="stack">
              <div className="muted center">متأكد؟ بتعيد اللعبة من الأول بنفس اللاعبين.</div>
              <div className="row">
                <button className="btn danger sm" onClick={() => { emit("room:restart"); close(); }}>نعم، أعد</button>
                <button className="btn ghost sm" onClick={() => setConfirm(false)}>لا</button>
              </div>
            </div>
          ) : (
            <>
              {canPeek && <button className="menu-item" onClick={() => { setPeek(true); close(); }}><TeamIcon /><span>اعرض فريقي</span></button>}
              <button className="menu-item" onClick={() => setConfirm(true)}><RestartIcon /><span>إعادة اللعبة</span></button>
            </>
          )}
        </div>
      )}
      {peek && <TeamPeek v={v} onClose={() => setPeek(false)} />}
    </div>
  );
}

// private overlay: re-view your team mid-game, then close it again.
// A منقلب whose flip happened sees his NEW team + a reminder he flipped blind.
function TeamPeek({ v, onClose }: { v: View; onClose: () => void }) {
  const mates = v.teammates ?? [];
  const matesLabel = mates.length === 1 ? "العميل اللي معك" : "العملاء اللي معك";
  return (
    <div className="overlay" onClick={onClose}>
      <div className="card stack center peek-card" onClick={(e) => e.stopPropagation()}>
        <div className="share-note">لك انت بس — سكّرها قبل لا أحد يشوف</div>
        <img className="team-coin team-logo" src={coin(v.myTeam!)} width={120} height={120} alt="" />
        <div className={`team-title ${v.myTeam}`}>{TEAM[v.myTeam!]}</div>
        {v.flipped && (
          <div className="result-line alt">انقلبت — جحدت فريقك الأول وانضميت {v.myTeam === "agents" ? "للعملاء" : "للجماعة"}. ما تعرف مين معك، وهم ما يعرفونك.</div>
        )}
        {v.teammates && (
          <div className="result-line">{matesLabel}: <b>{mates.length ? mates.join("، ") : "— (انت لحالك)"}</b></div>
        )}
        <button className="btn" onClick={onClose}>سكّر</button>
      </div>
    </div>
  );
}


function Landing() {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const ok = name.trim().length > 0;
  return (
    <Center>
      <div className="logo-title big anim-pop">خائن الديرة</div>
      <div className="muted center anim-rise d1">لعبة الخداع — أونلاين</div>
      <input className="input anim-rise d2" placeholder="اسمك" value={name} maxLength={16} onChange={(e) => setName(e.target.value)} />
      <button className="btn anim-rise d3" disabled={!ok} onClick={() => createRoom(name.trim())}>أنشئ غرفة (أنت المضيف)</button>
      <div className="divider anim-rise d3">أو</div>
      <div className="row anim-rise d4">
        <input className="input mono" placeholder="الكود" value={code} maxLength={4} onChange={(e) => setCode(e.target.value.toUpperCase())} />
        <button className="btn ghost" disabled={!ok || code.trim().length < 4} onClick={() => joinRoom(code, name.trim(), (r) => setErr(r.ok ? "" : r.error || "خطأ"))}>ادخل</button>
      </div>
      {err && <div className="warn anim-pop">{err}</div>}
    </Center>
  );
}

function Lobby({ v }: { v: View }) {
  const host = v.you.isHost;
  return (
    <div className="screen">
      <Header v={v} />
      <div className="card stack">
        <div className="center">
          <div className="muted">كود الغرفة — وزّعه على صحبك</div>
          <div className="code-big anim-pop">{v.code}</div>
        </div>
        <div className="muted">اللاعبين ({v.players.length}/{v.maxPlayers}):</div>
        <div className="list">
          {v.players.map((p, i) => (
            <div className="prow anim-rise" style={{ animationDelay: `${i * 0.07}s` }} key={p.seat}>
              <span>{p.name}{p.isHost ? <span className="muted"> · المضيف</span> : ""}</span>
              <span className={p.connected ? "dot on" : "dot"} />
            </div>
          ))}
        </div>
        <div className="setup-fixed anim-rise d2">اللعبة لـ <b>٥ لاعبين</b> · <span className="loyal">٣ جماعة</span> · <span className="agent">٢ عملاء</span></div>
        {host ? (
          <button className="btn anim-rise d3" disabled={!v.canStart} onClick={() => emit("host:start")}>{v.canStart ? "ابدأ اللعبة" : `محتاجين ٥ لاعبين بالضبط — ${v.players.length}/5`}</button>
        ) : (
          <div className="center muted anim-rise d3">{v.canStart ? <>في انتظار المضيف يبدأ<Dots /></> : `بانتظار اكتمال ٥ لاعبين — ${v.players.length}/5`}</div>
        )}
        <button className="btn link" onClick={leave}>خروج</button>
      </div>
    </div>
  );
}

function Assignments({ v }: { v: View }) {
  const [step, setStep] = useState<"intro" | "team">("intro");
  const continued = (v.readySeats ?? []).includes(v.you.seat);

  // 3) waiting — your team is hidden again; see who continued / who's still viewing
  if (continued) {
    return (
      <div className="screen">
        <Header v={v} />
        <div className="card stack center">
          <div className="op-title anim-pop">تمام ✓</div>
          <div className="note anim-rise d1">فريقك مستخبّي الحين. ننتظر بقية اللاعبين يطالعون فِرَقهم ويكمّلون.</div>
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

function OpsIntro({ v }: { v: View }) {
  return (
    <div className="screen">
      <Header v={v} />
      <div className="card stack center">
        <div className="op-title xl anim-pop">مرحلة العمليات</div>
        <div className="note anim-rise d2">
          كل لاعب بدوره ينفّذ عمليته بسرّية، والباقين يشوفون مين دوره ونوع عمليته. لما يخلّص الكل، نفتح المجلس للنقاش.
        </div>
        <div className="muted anim-rise d3">الترتيب عشوائي — مو حسب من دخل أول.</div>
        {v.you.isHost ? (
          <button className="btn anim-rise d4" onClick={() => emit("host:startOperations")}>ابدأ العمليات ←</button>
        ) : (
          <div className="muted anim-rise d4">المضيف بيبدأ العمليات<Dots /></div>
        )}
      </div>
    </div>
  );
}

function Operations({ v }: { v: View }) {
  const t = v.turn!;
  return (
    <div className="screen">
      <Header v={v} />
      <div className="card stack center">
        {t.mine ? (
          <MyTurn key={t.index} v={v} />
        ) : v.incomingMessage ? (
          <IncomingMessage key={t.index} v={v} />
        ) : v.sharedResult ? (
          <SharedScreen key={t.index} v={v} />
        ) : (
          <Bystander key={t.index} v={v} />
        )}
      </div>
    </div>
  );
}

// other players: see WHOSE turn + the public op name (hover to learn what it does) + who they chose
function Bystander({ v }: { v: View }) {
  const t = v.turn!;
  return (
    <>
      <div className="op-title anim-rise">دور <b style={{ color: "var(--sand)" }}>{t.currentName}</b> الحين</div>
      <div className="anim-pop d1"><OpHover label={t.publicLabel} desc={t.publicDesc} /></div>
      {t.publicKind === "eteraf" && t.targetName && (
        <div className="note anim-rise">يبلّغ <b style={{ color: "var(--sand)" }}>{t.targetName}</b> بفريقه الحقيقي الحين — بس هم الاثنين يدرون وش انقال</div>
      )}
      {t.publicKind === "sudfa" && t.targetName && (
        <div className="note anim-rise">اختار <b style={{ color: "var(--sand)" }}>{t.targetName}</b> — يشوفون النتيجة مع بعض، وانتم لا</div>
      )}
    </>
  );
}

// the public operation name with an in-game tooltip (hover to read what it does)
function OpHover({ label, desc }: { label: string; desc: string }) {
  return (
    <div className="op-name-wrap">
      <span className="op-name" tabIndex={0}>{label}</span>
      <span className="op-tip" role="tooltip">{desc}</span>
    </div>
  );
}

function MyTurn({ v }: { v: View }) {
  const c = v.myCard!;
  const [opened, setOpened] = useState(false);
  const picked = !!c.pickedName;
  const needPick = c.needsPick && !picked;
  const isEteraf = c.type === "eteraf";
  const isSudfa = c.type === "sudfa";

  // 1) cover — you open it yourself before interacting. Show only the PUBLIC label
  //    (e.g. «برقية») so the secret subtype (غرام/خبر/…) stays hidden until you open it.
  if (!opened) {
    return (
      <>
        <div className="muted anim-rise">دورك — العملية لك بس، الباقي ما يشوفون محتواها</div>
        <div className="op-title xl anim-pop d1">{v.turn!.publicLabel}</div>
        <button className="btn anim-rise d2" onClick={() => setOpened(true)}>افتح العملية ←</button>
      </>
    );
  }

  // 2) opened — content + interaction
  return (
    <>
      <div className="op-title anim-pop">{c.title}</div>
      {c.teamLogo && <img className="team-coin team-logo anim-coin" src={coin(c.teamLogo)} width={96} height={96} alt="" />}
      <div className="note anim-rise d1">{c.body}</div>
      {c.advice && <div className="advice anim-rise d2">نصيحة: {c.advice}</div>}

      {needPick && (
        <>
          <div className="grid anim-rise d2">
            {v.players.filter((p) => p.seat !== v.you.seat).map((p) => (
              <button key={p.seat} className="choice" onClick={() => emit("op:pick", { targetSeat: p.seat })}>{p.name}</button>
            ))}
          </div>
          <div className="muted anim-rise d3">اختر لاعب.</div>
        </>
      )}

      {isSudfa && picked && (
        <SudfaPanel withName={c.pickedName!} text={c.result} acked={!!c.acked} />
      )}

      {isEteraf && picked && (
        <>
          {c.result && <div className="result-line anim-pop">{c.result}</div>}
          <div className="muted anim-rise d1">بانتظار <b>{c.pickedName}</b> يفتح الرسالة ويسكّرها<Dots /></div>
        </>
      )}

      {!c.needsPick && (
        <button className="btn anim-rise d3" onClick={() => emit("op:done")}>خلّصت دوري ✓</button>
      )}
    </>
  );
}

// نقطة تفتيش — a private confession reaches the chosen player; they open then close it
function IncomingMessage({ v }: { v: View }) {
  const m = v.incomingMessage!;
  const t = v.turn!;
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="op-title anim-pop">نقطة تفتيش</div>
      {!open ? (
        <>
          <div className="msg-closed anim-pop d1">وصلتك رسالة سرّية من <b>{m.from}</b></div>
          <div className="muted anim-rise d2">الطاولة تعرف إنك انت اللي يفتّش <b>{m.from}</b>، بس ما يدرون وش فيها.</div>
          <button className="btn anim-rise d3" onClick={() => setOpen(true)}>افتح الرسالة ←</button>
        </>
      ) : (
        <>
          <img className="team-coin team-logo anim-coin" src={coin(m.team)} width={96} height={96} alt="" />
          <div className="result-line anim-pop d1"><b>{m.from}</b> فريقه الحقيقي: <b>{TEAM[m.team]}</b></div>
          <div className="muted anim-rise d2">احفظها في بالك. سكّر الرسالة عشان ينتقل الدور.</div>
          <button className="btn anim-rise d3" onClick={() => emit("op:ack")}>سكّرت الرسالة ←</button>
        </>
      )}
      <div className="muted">دور <b style={{ color: "var(--sand)" }}>{t.currentName}</b></div>
    </>
  );
}

// صدفة حِرجة — you + the holder share the same screen; BOTH confirm before the turn moves on
function SharedScreen({ v }: { v: View }) {
  const s = v.sharedResult!;
  return (
    <>
      <div className="op-title anim-pop">صدفة حِرجة</div>
      <SudfaPanel withName={s.with} text={s.text} acked={!!s.youAcked} />
    </>
  );
}

function SudfaPanel({ withName, text, acked }: { withName: string; text?: string; acked: boolean }) {
  return (
    <>
      <div className="share-note anim-rise">انت و {withName} تشوفون نفس الشاشة</div>
      {text && <div className="result-line anim-pop d1">{text}</div>}
      {acked ? (
        <div className="muted anim-rise">✓ اعتمدت — بانتظار <b>{withName}</b> يعتمد عشان ينتقل الدور<Dots /></div>
      ) : (
        <button className="btn anim-rise d2" onClick={() => emit("op:ack")}>اعتمدت ✓</button>
      )}
    </>
  );
}

function Discussion({ v }: { v: View }) {
  return (
    <div className="screen">
      <Header v={v} />
      <div className="card stack">
        <div className="op-title center anim-pop">المجلس المفتوح</div>
        <div className="note center anim-rise d1">هذي عمليات الطاولة المكشوفة. البرقيات نوعها مخفي. اتناقشوا (صوت/ديسكورد)، وبعدها صوّتوا.</div>
        <div className="list">
          {v.board!.map((b, i) => (
            <div className="prow anim-rise" style={{ animationDelay: `${0.2 + i * 0.09}s` }} key={b.seat}>
              <span>{b.name}{b.detail && <span className="muted"> — {b.detail}</span>}</span>
              <span className={`pill ${b.publicKind === "telegram" ? "neutral" : ""}`}>{b.publicLabel}</span>
            </div>
          ))}
        </div>
        {v.you.isHost ? <button className="btn danger anim-rise d4" onClick={() => emit("host:startVoting")}>ابدأوا التصويت</button> : <div className="center muted anim-rise d4">المضيف يبدأ التصويت لما تخلصون نقاش<Dots /></div>}
      </div>
    </div>
  );
}

function Voting({ v }: { v: View }) {
  const allVoted = (v.votedCount ?? 0) >= v.players.length;
  return (
    <div className="screen">
      <Header v={v} />
      <div className="card stack center">
        <div className="op-title xl anim-pop">مين ينسجن؟</div>
        {v.iVoted ? (
          <>
            <div className="result-line anim-pop">✓ صوتك انسجّل — سرّي</div>
            <div className="muted anim-rise d1">صوّتوا: {v.votedCount}/{v.players.length}</div>
            {allVoted ? (
              v.you.isHost
                ? <button className="btn danger anim-pop d2" onClick={() => emit("host:showResults")}>اكشف النتيجة</button>
                : <div className="muted anim-rise d2">صوّتوا الكل — المضيف بيكشف النتيجة<Dots /></div>
            ) : (
              <div className="muted anim-rise d2">ننتظر الباقي<Dots /></div>
            )}
          </>
        ) : (
          <div className="grid anim-rise d1">
            {v.players.map((p) => (
              <button key={p.seat} className="choice" onClick={() => emit("vote:cast", { targetSeat: p.seat })}>
                {p.name}{p.seat === v.you.seat ? " (أنا)" : ""}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// the coin lands on `landTeam` after a long decelerating spin. If the jailed
// player is a خائن (landTeam ≠ finalTeam) it holds 2s, then flips over slowly.
function CoinFlip({ landTeam, finalTeam }: { landTeam: string; finalTeam: string }) {
  const [stage, setStage] = useState(0); // 0 idle → 1 spin+land → 2 flipped over
  useEffect(() => {
    const raf = requestAnimationFrame(() => setStage(1));
    const flip = landTeam !== finalTeam ? setTimeout(() => setStage(2), 3400 + 2000) : null;
    return () => { cancelAnimationFrame(raf); if (flip) clearTimeout(flip); };
  }, [landTeam, finalTeam]);
  const base = landTeam === "agents" ? 2340 : 2160; // odd/even half-turns → back(عملاء)/front(جماعة)
  const rot = stage === 0 ? 0 : stage === 1 ? base : base + 180;
  const trans = stage === 1 ? "transform 3.4s cubic-bezier(.13,.66,.12,1)"
    : stage === 2 ? "transform .9s cubic-bezier(.35,.1,.25,1)" : "none";
  return (
    <div className="coin3d big">
      <div className="coin3d-inner" style={{ transform: `rotateY(${rot}deg)`, transition: trans }}>
        <img className="coin-face front" src="/logo-loyalists.png" alt="" />
        <img className="coin-face back" src="/logo-agents.png" alt="" />
      </div>
    </div>
  );
}

const TEAM_LAM: Record<string, string> = { agents: "للعملاء", loyalists: "للجماعة" };

// Auto-playing reveal timeline (every client runs it the moment the host reveals):
//  0 name → 1 «تم القبض» stamp → 2 coin spins onto the ORIGINAL team → 3 «كان من …!»
//  → (خائن only: coin holds 2s, flips over → 4 «خاين!») → lift → winners/losers one-by-one.
function Results({ v }: { v: View }) {
  const r = v.result!;
  const jailedRow = r.jailedName ? r.rows.find((x) => x.name === r.jailedName) ?? null : null;
  const isKhain = !!jailedRow && jailedRow.team !== jailedRow.originalTeam; // منقلب
  const [step, setStep] = useState(0);
  useEffect(() => {
    const deltas = jailedRow
      ? (isKhain ? [1100, 1500, 4200, 2900, 2200, 900] : [1100, 1500, 4200, 2200, 900])
      : [1000]; // ms between steps (slow, cinematic)
    const timers: ReturnType<typeof setTimeout>[] = [];
    let acc = 0;
    deltas.forEach((d, i) => { acc += d; timers.push(setTimeout(() => setStep(i + 1), acc)); });
    return () => timers.forEach(clearTimeout);
  }, [jailedRow, isKhain]);

  const liftAt = isKhain ? 5 : 4;
  const bodyVisible = jailedRow ? step >= liftAt + 1 : step >= 1;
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
  const delay = (i: number) => ({ animationDelay: `${i * 0.34}s` });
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
      <div className="op-title reveal-row" style={{ color, animationDelay: `${startIdx * 0.34}s` }}>{title}</div>
      {rows.map((x, i) => (
        <div className="result-row reveal-row" key={i} style={{ animationDelay: `${(startIdx + 1 + i) * 0.34}s` }}>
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
