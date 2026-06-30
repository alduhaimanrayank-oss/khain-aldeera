import { useState, useEffect } from "react";
import { useView, createRoom, joinRoom, emit, leave } from "./net";
import type { View } from "../shared/protocol";

const TEAM: Record<string, string> = { agents: "العملاء", loyalists: "الجماعة" };
const coin = (team: string) => (team === "agents" ? "/logo-agents.png" : "/logo-loyalists.png");

export function App() {
  const { view, connected } = useView();
  if (!connected && !view) return <Center><div className="muted">…جاري الاتصال بالخادم</div></Center>;
  if (!view) return <Landing />;
  switch (view.phase) {
    case "lobby": return <Lobby v={view} />;
    case "assignments": return <Assignments v={view} />;
    case "opsIntro": return <OpsIntro v={view} />;
    case "operations": return <Operations v={view} />;
    case "discussion": return <Discussion v={view} />;
    case "voting": return <Voting v={view} />;
    case "results": return <Results v={view} />;
  }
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

function Header({ v }: { v: View }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="header">
      <button className="icon-btn" aria-label="القائمة" onClick={() => { setOpen((o) => !o); setConfirm(false); }}><FolderIcon /></button>
      <span className="logo-title">خائن الديرة</span>
      <div className="header-right">
        <span className="code-chip">الكود: <b>{v.code}</b></span>
        <span className="muted">{v.you.name}</span>
      </div>
      {open && (
        <div className="menu-panel">
          {v.phase === "lobby" ? (
            <div className="muted center" style={{ padding: 8 }}>لا شي بعد</div>
          ) : confirm ? (
            <div className="stack">
              <div className="muted center">متأكد؟ بتعيد اللعبة من الأول بنفس اللاعبين.</div>
              <div className="row">
                <button className="btn danger sm" onClick={() => { emit("room:restart"); setOpen(false); setConfirm(false); }}>نعم، أعد</button>
                <button className="btn ghost sm" onClick={() => setConfirm(false)}>لا</button>
              </div>
            </div>
          ) : (
            <button className="menu-item" onClick={() => setConfirm(true)}><RestartIcon /><span>إعادة اللعبة</span></button>
          )}
        </div>
      )}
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
      <div className="logo-title big">خائن الديرة</div>
      <div className="muted center">لعبة الخداع — أونلاين</div>
      <input className="input" placeholder="اسمك" value={name} maxLength={16} onChange={(e) => setName(e.target.value)} />
      <button className="btn" disabled={!ok} onClick={() => createRoom(name.trim())}>أنشئ غرفة (أنت المضيف)</button>
      <div className="divider">أو</div>
      <div className="row">
        <input className="input mono" placeholder="الكود" value={code} maxLength={4} onChange={(e) => setCode(e.target.value.toUpperCase())} />
        <button className="btn ghost" disabled={!ok || code.trim().length < 4} onClick={() => joinRoom(code, name.trim(), (r) => setErr(r.ok ? "" : r.error || "خطأ"))}>ادخل</button>
      </div>
      {err && <div className="warn">{err}</div>}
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
          <div className="code-big">{v.code}</div>
        </div>
        <div className="muted">اللاعبين ({v.players.length}/{v.maxPlayers}):</div>
        <div className="list">
          {v.players.map((p) => (
            <div className="prow" key={p.seat}>
              <span>{p.name}{p.isHost ? <span className="muted"> · المضيف</span> : ""}</span>
              <span className={p.connected ? "dot on" : "dot"} />
            </div>
          ))}
        </div>
        <div className="setup-fixed">اللعبة لـ <b>٥ لاعبين</b> · <span className="loyal">٣ جماعة</span> · <span className="agent">٢ عملاء</span></div>
        {host ? (
          <button className="btn" disabled={!v.canStart} onClick={() => emit("host:start")}>{v.canStart ? "ابدأ اللعبة" : `محتاجين ٥ لاعبين بالضبط — ${v.players.length}/5`}</button>
        ) : (
          <div className="center muted">{v.canStart ? "في انتظار المضيف يبدأ…" : `بانتظار اكتمال ٥ لاعبين — ${v.players.length}/5`}</div>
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
          <div className="op-title">تمام ✓</div>
          <div className="note">فريقك مستخبّي الحين. ننتظر بقية اللاعبين يطالعون فِرَقهم ويكمّلون.</div>
          <div className="muted">كمّلوا: {v.readyCount}/{v.players.length}</div>
          <div className="list w100">
            {v.players.map((p) => {
              const done = (v.readySeats ?? []).includes(p.seat);
              return (
                <div className="prow" key={p.seat}>
                  <span>{p.name}{p.seat === v.you.seat ? " (أنت)" : ""}</span>
                  <span className={`pill ${done ? "" : "neutral"}`}>{done ? "كمّل ✓" : "يطالع فريقه…"}</span>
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
          <div className="op-title">انطلقت الجولة</div>
          <div className="note">
            بنوزّع عليكم <b>فِرَقكم السرّية</b>. كل واحد يطالع فريقه <b>لحاله</b> وما حد يدري فريق الثاني.
            اقرأه زين واحفظ مين معك، وبعدها كمّل. لما <b>الكل</b> يكمّلون، ننتقل لمرحلة العمليات.
          </div>
          <button className="btn" onClick={() => setStep("team")}>اعرض فريقي ←</button>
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
        <div className="muted">فريقك (سرّي — لك انت بس)</div>
        <img className="team-coin" src={coin(v.myTeam!)} width={130} height={130} alt="" />
        <div className={`team-title ${v.myTeam}`}>{TEAM[v.myTeam!]}</div>
        <div className="note">{v.myTeam === "loyalists" ? "تربح إذا انسجن عميل. خلّك حذر — لا تنفضح." : "تربح إذا انسجن بريء. موّه على الجماعة."}</div>
        {v.teammates && (
          <div className="result-line">{matesLabel}: <b>{mates.length ? mates.join("، ") : "— (انت لحالك)"}</b></div>
        )}
        <div className="muted">حفظت فريقك؟ كمّل — بيختفي عن شاشتك.</div>
        <button className="btn" onClick={() => emit("assign:ready")}>متابعة ←</button>
        <button className="btn link" onClick={() => setStep("intro")}>رجوع</button>
      </div>
    </div>
  );
}

function OpsIntro({ v }: { v: View }) {
  return (
    <div className="screen">
      <Header v={v} />
      <div className="card stack center">
        <div className="op-title">مرحلة العمليات</div>
        <div className="note">
          الحين كل لاعب <b>بدوره</b> ينفّذ عمليته بسرّية، والباقي يشوفون <b>مين دوره ووش نوع عمليته</b> بس —
          مو محتواها. لما يخلّص الكل، نفتح <b>المجلس للنقاش</b>.
        </div>
        <div className="muted">الترتيب عشوائي — مو حسب من دخل أول.</div>
        {v.you.isHost ? (
          <button className="btn" onClick={() => emit("host:startOperations")}>ابدأ العمليات ←</button>
        ) : (
          <div className="muted">المضيف بيبدأ العمليات…</div>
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
        <div className="muted">العمليات — بالدور · {t.index + 1}/{t.total}</div>
        {t.mine ? (
          <MyTurn key={t.index} v={v} />
        ) : v.incomingMessage ? (
          <IncomingMessage key={t.index} v={v} />
        ) : v.sharedResult ? (
          <SharedScreen v={v} />
        ) : (
          <Bystander v={v} />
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
      <div className="op-title">دور <b style={{ color: "var(--sand)" }}>{t.currentName}</b> الحين…</div>
      <div className="note">
        معه <span className="op-name" title={t.publicDesc}>{t.publicLabel}</span> ويتعامل معها الحين.
        {t.targetName && <> ← اختار <b style={{ color: "var(--sand)" }}>{t.targetName}</b></>}
      </div>
      <div className="muted">مرّر بالماوس على اسم العملية تعرف وش تسوي.</div>
      <div className="muted">استنى دورك — بيكمّل ويجي اللي بعده.</div>
    </>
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
        <div className="muted">دورك — العملية لك بس، الباقي ما يشوفون محتواها</div>
        <div className="op-title">{v.turn!.publicLabel}</div>
        <button className="btn" onClick={() => setOpened(true)}>افتح العملية ←</button>
      </>
    );
  }

  // 2) opened — content + interaction
  return (
    <>
      <div className="op-title">{c.title}</div>
      <div className="note">{c.body}</div>
      {c.advice && <div className="advice">نصيحة: {c.advice}</div>}

      {needPick && (
        <>
          <div className="grid">
            {v.players.filter((p) => p.seat !== v.you.seat).map((p) => (
              <button key={p.seat} className="choice" onClick={() => emit("op:pick", { targetSeat: p.seat })}>{p.name}</button>
            ))}
          </div>
          <div className="muted">اختر لاعب.</div>
        </>
      )}

      {isSudfa && picked && (
        <SudfaPanel withName={c.pickedName!} text={c.result} acked={!!c.acked} />
      )}

      {isEteraf && picked && (
        <>
          {c.result && <div className="result-line">{c.result}</div>}
          <div className="muted">بانتظار <b>{c.pickedName}</b> يفتح الرسالة ويسكّرها… بعدها ينتقل الدور.</div>
        </>
      )}

      {!c.needsPick && (
        <button className="btn" onClick={() => emit("op:done")}>خلّصت دوري ✓</button>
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
      <div className="op-title">نقطة تفتيش</div>
      {!open ? (
        <>
          <div className="msg-closed">وصلتك رسالة سرّية من <b>{m.from}</b></div>
          <div className="muted">الطاولة تعرف إنك انت اللي يفتّش <b>{m.from}</b>، بس ما يدرون وش فيها.</div>
          <button className="btn" onClick={() => setOpen(true)}>افتح الرسالة ←</button>
        </>
      ) : (
        <>
          <div className="result-line"><b>{m.from}</b> فريقه الحقيقي: <b>{TEAM[m.team]}</b></div>
          <div className="muted">احفظها في بالك. سكّر الرسالة عشان ينتقل الدور.</div>
          <button className="btn" onClick={() => emit("op:ack")}>سكّرت الرسالة ←</button>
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
      <div className="op-title">صدفة حِرجة</div>
      <SudfaPanel withName={s.with} text={s.text} acked={!!s.youAcked} />
    </>
  );
}

function SudfaPanel({ withName, text, acked }: { withName: string; text?: string; acked: boolean }) {
  return (
    <>
      <div className="shared-banner">انت و <b>{withName}</b> تشوفون نفس الشاشة</div>
      {text && <div className="result-line">{text}</div>}
      {acked ? (
        <div className="muted">✓ اعتمدت — بانتظار <b>{withName}</b> يعتمد عشان ينتقل الدور.</div>
      ) : (
        <button className="btn" onClick={() => emit("op:ack")}>اعتمدت ✓</button>
      )}
    </>
  );
}

function Discussion({ v }: { v: View }) {
  return (
    <div className="screen">
      <Header v={v} />
      <div className="card stack">
        <div className="op-title center">المجلس المفتوح</div>
        <div className="note center">هذي عمليات الطاولة المكشوفة. البرقيات نوعها مخفي. اتناقشوا (صوت/ديسكورد)، وبعدها صوّتوا.</div>
        <div className="list">
          {v.board!.map((b) => (
            <div className="prow" key={b.seat}>
              <span>{b.name}</span>
              <span className={`pill ${b.publicKind === "telegram" ? "neutral" : ""}`}>{b.publicLabel}</span>
            </div>
          ))}
        </div>
        {v.you.isHost ? <button className="btn danger" onClick={() => emit("host:startVoting")}>ابدأوا التصويت</button> : <div className="center muted">المضيف يبدأ التصويت لما تخلصون نقاش…</div>}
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
        <div className="op-title">مين ينسجن؟</div>
        {v.iVoted ? (
          <>
            <div className="result-line">✓ صوتك انسجّل — سرّي</div>
            <div className="muted">صوّتوا: {v.votedCount}/{v.players.length}</div>
            {allVoted ? (
              v.you.isHost
                ? <button className="btn danger" onClick={() => emit("host:showResults")}>اكشف النتيجة</button>
                : <div className="muted">صوّتوا الكل — المضيف بيكشف النتيجة…</div>
            ) : (
              <div className="muted">ننتظر الباقي…</div>
            )}
          </>
        ) : (
          <div className="grid">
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

// the coin: lands on the jailed player's true team after a long, decelerating spin
function CoinFlip({ team }: { team: string }) {
  const [spun, setSpun] = useState(false);
  useEffect(() => { const id = requestAnimationFrame(() => setSpun(true)); return () => cancelAnimationFrame(id); }, []);
  const end = team === "agents" ? 2340 : 2160; // front=loyalists (×6 turns), back=agents (×6.5 turns)
  return (
    <div className="coin3d big">
      <div className="coin3d-inner"
        style={{ transform: `rotateY(${spun ? end : 0}deg)`, transition: spun ? "transform 3.4s cubic-bezier(.13,.66,.12,1)" : "none" }}>
        <img className="coin-face front" src="/logo-loyalists.png" alt="" />
        <img className="coin-face back" src="/logo-agents.png" alt="" />
      </div>
    </div>
  );
}

// Auto-playing reveal timeline (every client runs it the moment the host reveals):
//  0 name → 1 «تم القبض» stamp on the name → 2 coin spins → 3 «كان من …!» →
//  4 name+stamp recede to the top → 5 winners then losers animate in one-by-one.
function Results({ v }: { v: View }) {
  const r = v.result!;
  const jailedRow = r.jailedName ? r.rows.find((x) => x.name === r.jailedName) ?? null : null;
  const [step, setStep] = useState(0);
  useEffect(() => {
    const deltas = jailedRow ? [700, 1000, 3400, 1400, 500] : [600]; // ms between steps
    const timers: ReturnType<typeof setTimeout>[] = [];
    let acc = 0;
    deltas.forEach((d, i) => { acc += d; timers.push(setTimeout(() => setStep(i + 1), acc)); });
    return () => timers.forEach(clearTimeout);
  }, [jailedRow]);

  const bodyVisible = jailedRow ? step >= 5 : step >= 1;
  return (
    <div className="screen">
      <Header v={v} />
      <div className="card stack center">
        {jailedRow ? (
          <div className={`jail-block ${step >= 4 ? "lifted" : ""}`}>
            <div className="jail-name-wrap">
              <div className="huge">{jailedRow.name}</div>
              {step >= 1 && <div className="stamp overlay">تم القبض</div>}
            </div>
            {step >= 2 && step < 4 && <CoinFlip team={jailedRow.team} />}
            {step >= 3 && <div className={`team-title ${jailedRow.team} reveal-pop`}>كان من {TEAM[jailedRow.team]}!</div>}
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
  const delay = (i: number) => ({ animationDelay: `${i * 0.18}s` });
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
      ) : <div className="muted reveal-row" style={delay(ctrlIdx + 1)}>المضيف يبدأ الجولة الجاية…</div>}
    </>
  );
}

function ResultGroup({ title, color, rows, startIdx }: { title: string; color: string; startIdx: number; rows: { name: string; team: string; cardLabel: string; reason: string }[] }) {
  if (!rows.length) return null;
  return (
    <div className="w100">
      <div className="op-title reveal-row" style={{ color, animationDelay: `${startIdx * 0.18}s` }}>{title}</div>
      {rows.map((x, i) => (
        <div className="result-row reveal-row" key={i} style={{ animationDelay: `${(startIdx + 1 + i) * 0.18}s` }}>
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
