// Shared UI primitives, constants, icons, and the reveal-ceremony timing —
// everything used across more than one screen lives here.
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { emit } from "./net";
import type { ReactNode } from "react";
import type { View } from "../shared/protocol";
import type { PublicCardKind } from "../../src/types";
import agentsCoin from "./assets/logo-agents.webp";
import loyalistsCoin from "./assets/logo-loyalists.webp";

// host-only «تخطّي» — the server sets v.canSkip only when the phase is genuinely
// stuck on a DISCONNECTED player, so this stays hidden in normal play.
export function SkipButton({ v }: { v: View }) {
  if (!v.canSkip) return null;
  const label = v.phase === "assignments" ? "تخطّي المتأخرين"
    : v.phase === "operations" ? `تخطّي دور ${v.turn?.currentName ?? ""}`
    : "اكشف بدون انتظار الكل";
  return <button className="btn ghost sm skip-btn" onClick={() => emit("host:skip")}>⤼ {label}</button>;
}

// host only: another phone typed a disconnected player's name. A seat shows its owner's
// secret team, so the host looks up, sees who is asking, and answers.
export function ClaimBar({ seat, name }: { seat: number; name: string }) {
  const answer = (yes: boolean) => emit("host:answer", { seat, yes });
  return (
    <div className="claim-bar" role="alert">
      <div>جوال ثاني يبي يدخل باسم <b>{name}</b>. تأكد إنه صاحب الاسم، لأن فريقه بيطلع له.</div>
      <div className="row">
        <button className="btn sm" onClick={() => answer(true)}>صح، دخّله</button>
        <button className="btn ghost sm" onClick={() => answer(false)}>لا</button>
      </div>
    </div>
  );
}

// Close a popup on any click outside `ref`. Replaces a rendered full-screen
// backdrop — which, portalled to <body>, painted OVER menus trapped inside a
// backdrop-filter card (the phones-only «can't tap the menu» bug).
export function useOutsideClose<T extends HTMLElement>(active: boolean, onClose: () => void) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!active) return;
    const h = (e: Event) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    document.addEventListener("pointerdown", h);
    return () => document.removeEventListener("pointerdown", h);
  }, [active, onClose]);
  return ref;
}

export const TEAM: Record<string, string> = { agents: "العملاء", loyalists: "الجماعة" };
export const TEAM_LAM: Record<string, string> = { agents: "للعملاء", loyalists: "للجماعة" };
/** Arabic counts one and two without a number: «عميل واحد» · «عميلين» · «3 عملاء». */
export const agentsWord = (n: number) => (n === 1 ? "عميل واحد" : n === 2 ? "عميلين" : `${n} عملاء`);
/** An agent's private line: who is with them. */
export function Mates({ names }: { names: string[] }) {
  if (!names.length) return <b>انت العميل الوحيد</b>;
  return <>{names.length === 1 ? "العميل اللي معك" : "العملاء اللي معك"}: <b>{names.join("، ")}</b></>;
}
export const coin = (team: string) => (team === "agents" ? agentsCoin : loyalistsCoin);

// Single source of truth for the results ceremony timing. The coin-spin duration
// and the «كان من…» reveal beat are coupled: steps[2] MUST outlast coinSpinMs so
// the line lands after the coin settles.
export const CEREMONY = {
  coinSpinMs: 4600,
  khainHoldMs: 2200, // pause on the landed coin before the betrayal flip
  rowStaggerS: 0.45, // winner/loser one-by-one
  spinEase: "cubic-bezier(.13,.66,.12,1)",
  flipTrans: "transform 1s cubic-bezier(.35,.1,.25,1)",
  steps: {
    tie: [1200],
    jailed: [1500, 2000, 5300, 3000, 1200],
    khain: [1500, 2000, 5300, 3100, 3200, 1200],
  },
} as const;
export const spinTrans = `transform ${CEREMONY.coinSpinMs}ms ${CEREMONY.spinEase}`;

// animated waiting ellipsis (replaces static «…» on waiting lines)
export function Dots() {
  return <span className="dots-anim"><span>.</span><span>.</span><span>.</span></span>;
}

export function Center({ children }: { children: ReactNode }) {
  return <div className="screen"><div className="card stack" style={{ maxWidth: 460, margin: "auto" }}>{children}</div></div>;
}

export function Overlay({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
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

// bold every player name inside server-built copy (operations bodies/results)
function escapeRe(s: string) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
export function BoldNames({ text, v }: { text: string; v: View }) {
  const names = v.players.map((p) => p.name).filter(Boolean);
  if (!names.length || !text) return <>{text}</>;
  const re = new RegExp(`(${[...names].sort((a, b) => b.length - a.length).map(escapeRe).join("|")})`, "g");
  return <>{text.split(re).map((part, i) => (names.includes(part) ? <b key={i}>{part}</b> : part))}</>;
}

export function FolderIcon() {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>;
}
export function ScanIcon() {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8V5.6A1.6 1.6 0 0 1 5.6 4H8M16 4h2.4A1.6 1.6 0 0 1 20 5.6V8M20 16v2.4a1.6 1.6 0 0 1-1.6 1.6H16M8 20H5.6A1.6 1.6 0 0 1 4 18.4V16" /><path d="M8.4 8.4h2.6v2.6H8.4zM13 8.4h2.6v2.6H13zM8.4 13h2.6v2.6H8.4z" /><path d="M13.2 13.2h.01M15.4 13.2h.01M13.2 15.4h.01M15.4 15.4h.01" strokeWidth="2.2" /></svg>;
}
export function RestartIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5" /></svg>;
}
export function TeamIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="8" r="3.2" /><path d="M3.5 19c.6-3 2.8-4.6 5.5-4.6s4.9 1.6 5.5 4.6" /><path d="M15.5 5.6a3.2 3.2 0 1 1 1.2 6.2" /><path d="M16.6 14.6c2.3.3 3.9 1.8 4.4 4.4" /></svg>;
}
export function GearIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3.1" /><path d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2M5.2 5.2l1.6 1.6M17.2 17.2l1.6 1.6M18.8 5.2l-1.6 1.6M6.8 17.2l-1.6 1.6" /></svg>;
}
export function RulesIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" /><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M9 7h7" opacity="0.7" /><path d="M9 11h5" opacity="0.7" /></svg>;
}

// monoline glyphs for the public operations — each drawn to match its NAME:
// برقية = wax-sealed letter · صِيدَة = camera (لقطتهم) · خصمين = crossed janbiya
// daggers · مواجهة = two arrows colliding by chance · نقطة تفتيش = police
// badge (shield + star). Single color (currentColor) throughout; depth comes
// only from low-opacity fills of the same color.
export function OpGlyph({ kind, size = 34 }: { kind: PublicCardKind; size?: number }) {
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
