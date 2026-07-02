import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { useView, createRoom, joinRoom, emit, leave } from "./net";
import { sfx, isMuted, setMuted } from "./sound";
import type { View } from "../shared/protocol";
import type { PublicCardKind } from "../../src/types";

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
function GearIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3.1" /><path d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2M5.2 5.2l1.6 1.6M17.2 17.2l1.6 1.6M18.8 5.2l-1.6 1.6M6.8 17.2l-1.6 1.6" /></svg>;
}
function RulesIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" /><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M9 7h7" opacity="0.7" /><path d="M9 11h5" opacity="0.7" /></svg>;
}

// monoline glyphs for the public operations — each drawn to match its NAME:
// برقية = wax-sealed letter · صِيدَة = camera (لقطتهم) · خصمين = crossed janbiya
// daggers · مواجهة = two arrows colliding by chance · نقطة تفتيش = police
// badge (shield + star). Single color (currentColor) throughout; depth comes
// only from low-opacity fills of the same color.
function OpGlyph({ kind, size = 34 }: { kind: PublicCardKind; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {kind === "telegram" && <>
        <rect x="2.8" y="5" width="18.4" height="14" rx="1.8" />
        <path d="M3.2 6.4 L12 13 L20.8 6.4" />
        <circle cx="12" cy="14.4" r="2.8" fill="currentColor" opacity="0.22" />
        <circle cx="12" cy="14.4" r="2.8" />
        <path d="M12 12.9 L12.45 13.95 L13.5 14.4 L12.45 14.85 L12 15.9 L11.55 14.85 L10.5 14.4 L11.55 13.95 Z" fill="currentColor" stroke="none" opacity="0.9" />
      </>}
      {kind === "sayda" && <>
        <rect x="2.8" y="7" width="18.4" height="12.4" rx="2" />
        <path d="M8.4 7 L9.8 4.6 H14.2 L15.6 7" />
        <circle cx="12" cy="13.2" r="3.6" />
        <circle cx="12" cy="13.2" r="1.4" fill="currentColor" stroke="none" opacity="0.85" />
        <circle cx="18.3" cy="9.9" r="0.9" fill="currentColor" stroke="none" opacity="0.7" />
      </>}
      {kind === "khasmain" && <>
        <path d="M19.9 4.1 C14.8 6.2 10.6 10.4 7.4 16.2" />
        <path d="M19.9 4.1 C18.4 8.6 15.9 12.6 11.9 16.9" opacity="0.45" />
        <path d="M5.6 15.1 L9.2 18.7" />
        <path d="M6.6 19.6 L4.4 17.4" />
        <circle cx="3.9" cy="19.9" r="1.15" fill="currentColor" stroke="none" opacity="0.85" />
        <path d="M4.1 4.1 C9.2 6.2 13.4 10.4 16.6 16.2" />
        <path d="M4.1 4.1 C5.6 8.6 8.1 12.6 12.1 16.9" opacity="0.45" />
        <path d="M18.4 15.1 L14.8 18.7" />
        <path d="M17.4 19.6 L19.6 17.4" />
        <circle cx="20.1" cy="19.9" r="1.15" fill="currentColor" stroke="none" opacity="0.85" />
      </>}
      {kind === "sudfa" && <>
        <path d="M2.2 12 H7.6" />
        <path d="M5.8 9.9 L8 12 L5.8 14.1" />
        <path d="M21.8 12 H16.4" />
        <path d="M18.2 9.9 L16 12 L18.2 14.1" />
        <path d="M12 6.6 L13.15 10.3 L16.6 12 L13.15 13.7 L12 17.4 L10.85 13.7 L7.4 12 L10.85 10.3 Z" fill="currentColor" opacity="0.28" />
        <path d="M12 6.6 L13.15 10.3 L16.6 12 L13.15 13.7 L12 17.4 L10.85 13.7 L7.4 12 L10.85 10.3 Z" />
      </>}
      {kind === "eteraf" && <>
        <path d="M12 2.6 L19.3 5.3 V11.2 C19.3 16.3 16.3 19.9 12 21.5 C7.7 19.9 4.7 16.3 4.7 11.2 V5.3 Z" />
        <path d="M12 7.9 L12.97 10.57 L15.8 10.66 L13.57 12.41 L14.35 15.14 L12 13.55 L9.65 15.14 L10.43 12.41 L8.2 10.66 L11.03 10.57 Z" fill="currentColor" stroke="none" opacity="0.6" />
      </>}
    </svg>
  );
}

// bold every player name inside server-built copy (operations bodies/results)
function escapeRe(s: string) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
function BoldNames({ text, v }: { text: string; v: View }) {
  const names = v.players.map((p) => p.name).filter(Boolean);
  if (!names.length || !text) return <>{text}</>;
  const re = new RegExp(`(${[...names].sort((a, b) => b.length - a.length).map(escapeRe).join("|")})`, "g");
  return <>{text.split(re).map((part, i) => (names.includes(part) ? <b key={i}>{part}</b> : part))}</>;
}

function Header({ v }: { v: View }) {
  const [open, setOpen] = useState(false);
  const [panel, setPanel] = useState<null | "settings" | "roles" | "rules">(null);
  const pick = (p: "settings" | "roles" | "rules") => { setPanel(p); setOpen(false); };
  return (
    <div className="header">
      <button className="icon-btn" aria-label="القائمة" onClick={() => setOpen((o) => !o)}><FolderIcon /></button>
      <span className="logo-title">خائن الديرة</span>
      <div className="header-right">
        <span className="code-chip">الكود: <b>{v.code}</b></span>
        <span className="muted">{v.you.name}</span>
      </div>
      {open && createPortal(<div className="menu-backdrop" onClick={() => setOpen(false)} />, document.body)}
      {open && (
        <div className="menu-panel">
          <button className="menu-item" onClick={() => pick("settings")}><GearIcon /><span>الإعدادات</span></button>
          <button className="menu-item" onClick={() => pick("roles")}><TeamIcon /><span>الأدوار</span></button>
          <button className="menu-item" onClick={() => pick("rules")}><RulesIcon /><span>القوانين</span></button>
        </div>
      )}
      {panel === "settings" && <SettingsPanel v={v} onClose={() => setPanel(null)} />}
      {panel === "roles" && <RolesPanel v={v} onClose={() => setPanel(null)} />}
      {panel === "rules" && <RulesPanel onClose={() => setPanel(null)} />}
    </div>
  );
}

function Overlay({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  // portal to <body>: an animated (transformed) ancestor would otherwise become
  // the containing block and trap this fixed overlay inside the header
  return createPortal(
    <div className="overlay" onClick={onClose}>
      <div className="card stack panel-card" onClick={(e) => e.stopPropagation()}>
        <div className="op-title center">{title}</div>
        {children}
        <button className="btn" onClick={onClose}>سكّر</button>
      </div>
    </div>,
    document.body,
  );
}

function SettingsPanel({ v, onClose }: { v: View; onClose: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const [mute, setMute] = useState(isMuted());
  return (
    <Overlay title="الإعدادات" onClose={onClose}>
      <button className="btn ghost" onClick={() => { const m = !mute; setMuted(m); setMute(m); if (!m) sfx.tick(); }}>
        الصوت: {mute ? "مطفي — اضغط تشغّله" : "شغال — اضغط تطفيه"}
      </button>
      {v.phase !== "lobby" && (confirm ? (
        <div className="stack">
          <div className="muted center">متأكد؟ بتعيد اللعبة من الأول بنفس اللاعبين.</div>
          <div className="row">
            <button className="btn danger" onClick={() => { emit("room:restart"); onClose(); }}>نعم، أعد</button>
            <button className="btn ghost" onClick={() => setConfirm(false)}>لا</button>
          </div>
        </div>
      ) : (
        <button className="btn ghost" onClick={() => setConfirm(true)}><RestartIcon /> إعادة اللعبة — بنفس اللاعبين</button>
      ))}
      <button className="btn ghost" onClick={leave}>خروج من الغرفة</button>
    </Overlay>
  );
}

// الأدوار: your own team (private) on top, then a reference of every card in the game
const CARD_GUIDE: { kind: PublicCardKind; name: string; desc: string; subs?: { name: string; desc: string }[] }[] = [
  { kind: "telegram", name: "برقية", desc: "رسالة مختومة — نوعها مخفي عن الطاولة، وتكون وحدة من هذي:", subs: [
    { name: "خبر", desc: "معلومة صادقة عن فريق لاعب ثاني." },
    { name: "حقد", desc: "تفوز فقط إذا انسجن هدفك — حتى لو خسر فريقك." },
    { name: "غرام", desc: "تفوز فقط إذا فاز اللي وقعت في حبه." },
    { name: "الخائن", desc: "تنقلب للفريق الثاني وتفوز معه." },
    { name: "انتحاري", desc: "تفوز فقط إذا انت انسجنت — وتحرق الجولة على الكل." },
  ]},
  { kind: "sayda", name: "صِيدَة", desc: "تعرف إن لاعبين اثنين (غيرك) بنفس الفريق — بدون ما تعرف أي فريق." },
  { kind: "khasmain", name: "خصمين", desc: "تعرف إن لاعبين اثنين (غيرك) ضد بعض." },
  { kind: "sudfa", name: "مواجهة", desc: "تختار لاعب وتشوفون سوا إذا أحدكم عميل." },
  { kind: "eteraf", name: "نقطة تفتيش", desc: "تكشف فريقك للاعب واحد برسالة سرّية — والطاولة تعرف مين بلّغت." },
];

function RolesPanel({ v, onClose }: { v?: View; onClose: () => void }) {
  const mates = v?.teammates ?? [];
  const matesLabel = mates.length === 1 ? "العميل اللي معك" : "العملاء اللي معك";
  return (
    <Overlay title="الأدوار" onClose={onClose}>
      {v?.myTeam && (
        <div className="stack center">
          <div className="share-note">فريقك — لك انت بس، سكّرها قبل لا أحد يشوف</div>
          <img className="team-coin team-logo" src={coin(v.myTeam)} width={90} height={90} alt="" />
          <div className={`team-title big ${v.myTeam}`}>{TEAM[v.myTeam]}</div>
          {v.flipped && (
            <div className="result-line alt">انقلبت — جحدت فريقك الأول وانضميت {v.myTeam === "agents" ? "للعملاء" : "للجماعة"}. ما تعرف مين معك، وهم ما يعرفونك.</div>
          )}
          {v.teammates && (
            <div className="result-line">{matesLabel}: <b>{mates.length ? mates.join("، ") : "— (انت لحالك)"}</b></div>
          )}
          <div className="divider" />
        </div>
      )}
      {CARD_GUIDE.map((g) => (
        <div className="role-row" key={g.name}>
          <span className="role-glyph"><OpGlyph kind={g.kind} size={24} /></span>
          <div className="grow">
            <b>{g.name}</b>
            <div className="reason">{g.desc}</div>
            {g.subs?.map((s) => (
              <div className="role-sub" key={s.name}><b>{s.name}</b> — {s.desc}</div>
            ))}
          </div>
        </div>
      ))}
    </Overlay>
  );
}

function RulesPanel({ onClose }: { onClose: () => void }) {
  const rules = [
    "اللعبة من ٥ إلى ١٠ لاعبين — والعملاء تقريبًا ثلث المجلس.",
    "فريقين سريين: الجماعة والعملاء. العملاء يعرفون بعض، والجماعة لا.",
    "جولة وحدة وسجين واحد: عمليات سرّية بالدور، بعدها المجلس المفتوح، بعدها تصويت سري.",
    "الجماعة تفوز إذا انسجن عميل. العملاء يفوزون إذا انسجن بريء.",
    "التعادل ما يسجن أحد — ويفوز العملاء.",
    "أصحاب البطاقات الشرطية (حقد، غرام، انتحاري) يُحكمون ببطاقتهم فقط، مو بفريقهم.",
    "الانتحاري إذا انسجن يحرق الجولة — ولا أحد يفوز غيره.",
    "الخائن ينقلب وسط العمليات ويفوز مع فريقه الجديد.",
  ];
  return (
    <Overlay title="القوانين" onClose={onClose}>
      <ul className="rules-list">{rules.map((r, i) => <li key={i}>{r}</li>)}</ul>
    </Overlay>
  );
}


function Landing() {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [panel, setPanel] = useState<null | "roles" | "rules">(null);
  const ok = name.trim().length > 0;
  return (
    <Center>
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
      <div className="row anim-rise d4">
        <button className="btn ghost" onClick={() => setPanel("rules")}>القوانين</button>
        <button className="btn ghost" onClick={() => setPanel("roles")}>الأدوار</button>
      </div>
      {panel === "roles" && <RolesPanel onClose={() => setPanel(null)} />}
      {panel === "rules" && <RulesPanel onClose={() => setPanel(null)} />}
    </Center>
  );
}

function Lobby({ v }: { v: View }) {
  const host = v.you.isHost;
  return (
    <div className="screen">
      <Header v={v} />
      <div className="card clear stack">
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
          <div className="note anim-rise d1">في انتظار بقية اللاعبين يطالعون فرقهم ويكمّلون.</div>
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
        {v.you.isHost ? (
          <button className="btn anim-rise d3" onClick={() => emit("host:startOperations")}>ابدأ العمليات ←</button>
        ) : (
          <div className="muted anim-rise d3">المضيف بيبدأ العمليات<Dots /></div>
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
      <div className="op-title anim-rise">دور <b style={{ color: "var(--sand)" }}>{t.currentName}</b></div>
      <div className="op-badge anim-pop d1">
        <OpGlyph kind={t.publicKind} size={42} />
        <span className="op-name">{t.publicLabel}</span>
      </div>
      <div className="muted anim-rise d2">{t.publicDesc}</div>
      {t.publicKind === "eteraf" && t.targetName && (
        <div className="note anim-rise">يبلّغ <b style={{ color: "var(--sand)" }}>{t.targetName}</b> برسالة سرّية — بس هم الاثنين يدرون وش فيها</div>
      )}
      {t.publicKind === "sudfa" && t.targetName && (
        <div className="note anim-rise">اختار <b style={{ color: "var(--sand)" }}>{t.targetName}</b> — يشوفون النتيجة مع بعض، وانتم لا</div>
      )}
    </>
  );
}

function MyTurn({ v }: { v: View }) {
  const c = v.myCard!;
  const [opened, setOpened] = useState(false);
  useEffect(() => { sfx.yourTurn(); }, []); // دقّتين: جاء دورك
  const picked = !!c.pickedName;
  const needPick = c.needsPick && !picked;
  const isEteraf = c.type === "eteraf";
  const isSudfa = c.type === "sudfa";

  // 1) cover — you open it yourself before interacting. Show only the PUBLIC label
  //    (e.g. «برقية») so the secret subtype (غرام/خبر/…) stays hidden until you open it.
  if (!opened) {
    return (
      <>
        <div className="muted anim-rise">العملية لك بس، الباقي ما يشوفون محتواها</div>
        <div className="op-badge anim-pop d1">
          <OpGlyph kind={v.turn!.publicKind} size={48} />
          <span className="op-title xl">{v.turn!.publicLabel}</span>
        </div>
        <div className="muted anim-rise d2">{v.turn!.publicDesc}</div>
        <button className="btn anim-rise d3" onClick={() => setOpened(true)}>افتح العملية ←</button>
      </>
    );
  }

  // 2) opened — content + interaction
  return (
    <>
      <div className="op-title anim-pop">{c.title}</div>
      {c.teamLogo && <img className="team-coin team-logo anim-coin" src={coin(c.teamLogo)} width={96} height={96} alt="" />}
      <div className="note anim-rise d1"><BoldNames text={c.body} v={v} /></div>
      {c.advice && <div className="advice anim-rise d2">نصيحة: <BoldNames text={c.advice} v={v} /></div>}

      {needPick && (
        <>
          <div className="grid anim-rise d2">
            {v.players.filter((p) => p.seat !== v.you.seat).map((p) => (
              <button key={p.seat} className="choice" onClick={() => { sfx.tick(); emit("op:pick", { targetSeat: p.seat }); }}>{p.name}</button>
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
          {c.result && <div className="result-line anim-pop"><BoldNames text={c.result} v={v} /></div>}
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
  useEffect(() => { sfx.message(); }, []); // وصلتك رسالة سرّية
  return (
    <>
      <div className="op-title anim-pop">نقطة تفتيش</div>
      {!open ? (
        <>
          <div className="msg-closed anim-pop d1">وصلتك رسالة سرّية من <b>{m.from}</b></div>
          <div className="muted anim-rise d2">الطاولة تعرف إنك انت اللي تفتّش <b>{m.from}</b>.</div>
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

// مواجهة — you + the holder share the same screen; BOTH confirm before the turn moves on
function SharedScreen({ v }: { v: View }) {
  const s = v.sharedResult!;
  return (
    <>
      <div className="op-title anim-pop">مواجهة</div>
      <SudfaPanel withName={s.with} text={s.text} acked={!!s.youAcked} />
    </>
  );
}

function SudfaPanel({ withName, text, acked }: { withName: string; text?: string; acked: boolean }) {
  return (
    <>
      <div className="share-note anim-rise">انت و <b>{withName}</b> تشوفون نفس الشاشة</div>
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
        <div className="op-title xl center anim-pop">المجلس المفتوح</div>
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
            <div className="result-line anim-pop">✓ صوتك تسجّل</div>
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
              <button key={p.seat} className="choice" onClick={() => { sfx.tick(); emit("vote:cast", { targetSeat: p.seat }); }}>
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
    const raf = requestAnimationFrame(() => { setStage(1); sfx.coinSpin(); });
    const land = setTimeout(() => sfx.coinLand(), 4600);
    const flip = landTeam !== finalTeam ? setTimeout(() => { setStage(2); sfx.flip(); }, 4600 + 2200) : null;
    return () => { cancelAnimationFrame(raf); clearTimeout(land); if (flip) clearTimeout(flip); };
  }, [landTeam, finalTeam]);
  const base = landTeam === "agents" ? 2340 : 2160; // odd/even half-turns → back(عملاء)/front(جماعة)
  const rot = stage === 0 ? 0 : stage === 1 ? base : base + 180;
  const trans = stage === 1 ? "transform 4.6s cubic-bezier(.13,.66,.12,1)"
    : stage === 2 ? "transform 1s cubic-bezier(.35,.1,.25,1)" : "none";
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
      ? (isKhain ? [1500, 2000, 5300, 3100, 3200, 1200] : [1500, 2000, 5300, 3000, 1200])
      : [1200]; // ms between steps (slow, cinematic — coin spins 4.6s inside the third beat)
    const timers: ReturnType<typeof setTimeout>[] = [];
    let acc = 0;
    deltas.forEach((d, i) => { acc += d; timers.push(setTimeout(() => setStep(i + 1), acc)); });
    return () => timers.forEach(clearTimeout);
  }, [jailedRow, isKhain]);

  const liftAt = isKhain ? 5 : 4;
  const bodyVisible = jailedRow ? step >= liftAt + 1 : step >= 1;
  useEffect(() => { // sound beats of the ceremony
    if (jailedRow && step === 1) sfx.stamp();
    if (step === (jailedRow ? liftAt + 1 : 1)) (r.winningTeam === "none" ? sfx.burn() : sfx.win());
  }, [step, jailedRow, liftAt, r.winningTeam]);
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
  const delay = (i: number) => ({ animationDelay: `${i * 0.45}s` });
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
      <div className="op-title reveal-row" style={{ color, animationDelay: `${startIdx * 0.45}s` }}>{title}</div>
      {rows.map((x, i) => (
        <div className="result-row reveal-row" key={i} style={{ animationDelay: `${(startIdx + 1 + i) * 0.45}s` }}>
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
