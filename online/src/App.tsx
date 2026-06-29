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

function Countdown({ endsAt }: { endsAt: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);
  const left = Math.max(0, Math.ceil((endsAt - now) / 1000));
  const R = 26, C = 2 * Math.PI * R;
  const off = C * (1 - left / 60);
  return (
    <div className="countdown" title="باقي وقت قراءة الدور">
      <svg width="64" height="64" viewBox="0 0 64 64">
        <circle cx="32" cy="32" r={R} stroke="#5c4630" strokeWidth="5" fill="none" />
        <circle cx="32" cy="32" r={R} stroke={left <= 10 ? "#e79b8d" : "#d9b88a"} strokeWidth="5" fill="none" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={off} transform="rotate(-90 32 32)" />
        <text x="32" y="39" textAnchor="middle" fill="#f3e9d8" fontSize="20" fontFamily="Rakkas, serif">{left}</text>
      </svg>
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
              <span>{p.name} {p.isHost ? "👑" : ""}</span>
              <span className={p.connected ? "dot on" : "dot"} />
            </div>
          ))}
        </div>
        {host ? (
          <>
            <div className="stepper">
              <button className="step" disabled={(v.agentCount ?? 0) <= (v.agentBounds?.min ?? 1)} onClick={() => emit("host:setAgents", { count: (v.agentCount ?? 2) - 1 })}>−</button>
              <div className="step-val"><span className="agent">العملاء {v.agentCount}</span> · <span className="loyal">الجماعة {v.players.length - (v.agentCount ?? 0)}</span></div>
              <button className="step" disabled={(v.agentCount ?? 0) >= (v.agentBounds?.max ?? 9)} onClick={() => emit("host:setAgents", { count: (v.agentCount ?? 2) + 1 })}>+</button>
            </div>
            <button className="btn" disabled={!v.canStart} onClick={() => emit("host:start")}>{v.canStart ? "ابدأ اللعبة" : `محتاجين ${v.minPlayers} لاعبين على الأقل`}</button>
          </>
        ) : (
          <div className="center muted">في انتظار المضيف يبدأ…</div>
        )}
        <button className="btn link" onClick={leave}>خروج</button>
      </div>
    </div>
  );
}

function Assignments({ v }: { v: View }) {
  return (
    <div className="screen">
      <Header v={v} />
      {v.assignEndsAt && <div className="side-timer"><Countdown endsAt={v.assignEndsAt} /><div className="muted">اقرأ دورك</div></div>}
      <div className="card stack center">
        <div className="muted">فريقك (سرّي — لك انت بس)</div>
        <img className="team-coin" src={coin(v.myTeam!)} width={130} height={130} alt="" />
        <div className={`team-title ${v.myTeam}`}>{TEAM[v.myTeam!]}</div>
        <div className="note">{v.myTeam === "loyalists" ? "تربح إذا انسجن عميل. خلّك حذر — لا تنفضح." : "تربح إذا انسجن بريء. موّه على الجماعة."}</div>
        {v.teammates && (
          <div className="result-line">العملاء معك: <b>{v.teammates.length ? v.teammates.join("، ") : "— (انت لحالك)"}</b></div>
        )}
        <div className="muted">بعد ما تجهزون، تبدأ العمليات بالدور.</div>
        <button className="btn" onClick={() => emit("assign:ready")}>قرأت دوري ✓</button>
        <div className="muted">جاهزين: {v.readyCount}/{v.players.length}</div>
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
        {t.mine ? <MyTurn v={v} /> : (
          <>
            <div className="op-title">دور <b style={{ color: "var(--sand)" }}>{t.currentName}</b> الحين…</div>
            <div className="note">معه <b style={{ color: "var(--sand)" }}>{t.publicLabel}</b> ويطالعها الحين.</div>
            <div className="muted">استنى دورك — بيكمّل ويجي اللي بعده.</div>
          </>
        )}
        {v.revealedToYou && v.revealedToYou.map((r, i) => <div key={i} className="result-line alt">{r}</div>)}
      </div>
    </div>
  );
}

function MyTurn({ v }: { v: View }) {
  const c = v.myCard!;
  const needPick = c.needsPick && !c.pickedName;
  return (
    <>
      <div className="op-title">دورك — {c.title}</div>
      <div className="note">{c.body}</div>
      {c.advice && <div className="advice">نصيحة: {c.advice}</div>}
      {c.needsPick && (
        <div className="grid">
          {v.players.filter((p) => p.seat !== v.you.seat).map((p) => (
            <button key={p.seat} className={`choice ${c.pickedName === p.name ? "sel" : ""}`} onClick={() => emit("op:pick", { targetSeat: p.seat })}>{p.name}</button>
          ))}
        </div>
      )}
      {c.result && <div className="result-line">{c.result}</div>}
      <button className="btn" disabled={!!needPick} onClick={() => emit("op:done")}>{needPick ? "اختر لاعب أول" : "خلّصت دوري ✓"}</button>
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
  return (
    <div className="screen">
      <Header v={v} />
      <div className="card stack center">
        <div className="op-title">مين ينسجن؟</div>
        {v.iVoted ? (
          <>
            <div className="result-line">✓ صوتك انسجّل — سرّي</div>
            <div className="muted">صوّتوا: {v.votedCount}/{v.players.length}</div>
            <div className="muted">ننتظر الباقي…</div>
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

function Results({ v }: { v: View }) {
  const r = v.result!;
  const winners = r.rows.filter((x) => x.won);
  const losers = r.rows.filter((x) => !x.won);
  return (
    <div className="screen">
      <Header v={v} />
      <div className="card stack center">
        <div className="muted">{r.jailedName ? "تم القبض على" : "تعادل التصويت"}</div>
        <div className="huge">{r.jailedName ?? "ما أحد انسجن"}</div>
        <div className="divider" />
        {r.winningTeam === "none" ? (
          <div className="team-title agent">🔥 الانتحاري حرق الجولة</div>
        ) : (
          <div className="victory">
            <img className="team-coin" src={coin(r.winningTeam)} width={84} height={84} alt="" />
            <div className="team-title big">فازت {TEAM[r.winningTeam]} 🏆</div>
          </div>
        )}
        {r.tally.length > 0 && (
          <div className="list w100">
            <div className="muted">الأصوات</div>
            {r.tally.map((t) => <div className="prow" key={t.name}><span>{t.name}</span><span className="pill neutral">{t.votes}</span></div>)}
          </div>
        )}
        <ResultGroup title="الفايزين 🏆" color="#6fd49a" rows={winners} />
        <ResultGroup title="الخسرانين" color="#ef8276" rows={losers} />
        {v.you.isHost ? (
          <div className="row w100">
            <button className="btn" onClick={() => emit("host:playAgain")}>جولة جديدة</button>
            <button className="btn ghost" onClick={() => emit("host:toLobby")}>للوبي</button>
          </div>
        ) : <div className="muted">المضيف يبدأ الجولة الجاية…</div>}
      </div>
    </div>
  );
}

function ResultGroup({ title, color, rows }: { title: string; color: string; rows: { name: string; team: string; cardLabel: string; reason: string }[] }) {
  if (!rows.length) return null;
  return (
    <div className="w100">
      <div className="op-title" style={{ color }}>{title}</div>
      {rows.map((x, i) => (
        <div className="result-row" key={i}>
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
