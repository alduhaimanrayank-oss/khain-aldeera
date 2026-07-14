// Top-right folder menu + its three overlay panels (الإعدادات / الأدوار / القوانين).
// RolesPanel + RulesPanel are also opened from the Landing screen.
import { useState } from "react";
import { emit, leave } from "./net";
import { sfx, isMuted, setMuted } from "./sound";
import { Overlay, OpGlyph, FolderIcon, RestartIcon, TeamIcon, GearIcon, RulesIcon, TEAM, coin, useOutsideClose } from "./ui";
import { Onboarding, setOnboarded } from "./Onboarding";
import { APP_VERSION } from "./version";
import type { View } from "../shared/protocol";
import type { PublicCardKind } from "../../src/types";

type Panel = "settings" | "roles" | "rules" | "howto";

export function Header({ v }: { v: View }) {
  const [open, setOpen] = useState(false);
  const [panel, setPanel] = useState<null | Panel>(null);
  const pick = (p: Panel) => { setPanel(p); setOpen(false); };
  const menuRef = useOutsideClose<HTMLDivElement>(open, () => setOpen(false));
  return (
    <div className="header" ref={menuRef}>
      <button className="icon-btn" aria-label="القائمة" onClick={() => setOpen((o) => !o)}><FolderIcon /></button>
      <span className="logo-title">خائن الديرة</span>
      <div className="header-right">
        <span className="code-chip">الكود: <b>{v.code}</b></span>
        <span className="muted">{v.you.name}</span>
      </div>
      {open && (
        <div className="menu-panel">
          <button className="menu-item" onClick={() => pick("howto")}><RulesIcon /><span>كيف نلعب؟</span></button>
          <button className="menu-item" onClick={() => pick("roles")}><TeamIcon /><span>الأدوار</span></button>
          <button className="menu-item" onClick={() => pick("rules")}><RulesIcon /><span>القوانين</span></button>
          <button className="menu-item" onClick={() => pick("settings")}><GearIcon /><span>الإعدادات</span></button>
        </div>
      )}
      {panel === "settings" && <SettingsPanel v={v} onClose={() => setPanel(null)} />}
      {panel === "roles" && <RolesPanel v={v} onClose={() => setPanel(null)} />}
      {panel === "rules" && <RulesPanel onClose={() => setPanel(null)} />}
      {panel === "howto" && <Onboarding onDone={() => { setOnboarded(); setPanel(null); }} />}
    </div>
  );
}

// Landing-screen menu: the same top-corner folder icon as in-game, but only
// الأدوار / القوانين (no game controls before you've joined a room).
export function LandingMenu() {
  const [open, setOpen] = useState(false);
  const [panel, setPanel] = useState<null | "roles" | "rules" | "howto" | "about">(null);
  const pick = (p: NonNullable<typeof panel>) => { setPanel(p); setOpen(false); };
  const menuRef = useOutsideClose<HTMLDivElement>(open, () => setOpen(false));
  return (
    <div className="landing-menu" ref={menuRef}>
      <button className="icon-btn" aria-label="القائمة" onClick={() => setOpen((o) => !o)}><FolderIcon /></button>
      {open && (
        <div className="menu-panel">
          <button className="menu-item" onClick={() => pick("howto")}><RulesIcon /><span>كيف نلعب؟</span></button>
          <button className="menu-item" onClick={() => pick("roles")}><TeamIcon /><span>الأدوار</span></button>
          <button className="menu-item" onClick={() => pick("rules")}><RulesIcon /><span>القوانين</span></button>
          <button className="menu-item" onClick={() => pick("about")}><GearIcon /><span>عن اللعبة</span></button>
        </div>
      )}
      {panel === "roles" && <RolesPanel onClose={() => setPanel(null)} />}
      {panel === "rules" && <RulesPanel onClose={() => setPanel(null)} />}
      {panel === "about" && <AboutPanel onClose={() => setPanel(null)} />}
      {panel === "howto" && <Onboarding onDone={() => { setOnboarded(); setPanel(null); }} />}
    </div>
  );
}

// Privacy + contact + version — the small print. Contact is a clearly-marked
// TODO placeholder to swap before going public.
export function AboutPanel({ onClose }: { onClose: () => void }) {
  return (
    <Overlay title="عن اللعبة" onClose={onClose}>
      <div className="note" style={{ textAlign: "right", lineHeight: 2 }}>
        <b>خائن الديرة</b> — لعبة خداع سعودية، تُلعب مع الأصحاب أونلاين.
      </div>
      <div className="op-title" style={{ fontSize: 20 }}>الخصوصية</div>
      <div className="reason" style={{ lineHeight: 1.9 }}>
        ما نجمع أي بيانات شخصية. اسمك يُحفظ مؤقتًا في ذاكرة الخادم طول الجولة بس، وينمسح لما تنتهي الغرفة. ما فيه حسابات ولا تتبّع.
      </div>
      <div className="op-title" style={{ fontSize: 20 }}>تواصل / أبلغ عن مشكلة</div>
      {/* TODO(before public): replace with a real email or feedback-form URL */}
      <div className="reason">(يُضاف قبل النشر)</div>
      <div className="muted center">النسخة {APP_VERSION}</div>
    </Overlay>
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
      <div className="muted center" style={{ fontSize: 12 }}>خائن الديرة · النسخة {APP_VERSION}</div>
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

export function RolesPanel({ v, onClose }: { v?: View; onClose: () => void }) {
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

export function RulesPanel({ onClose }: { onClose: () => void }) {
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
