import { useEffect, useState } from "react";
import { io } from "socket.io-client";
import { isTouch } from "./device";
import { inviteCode } from "./invite";
import type { View, C2S } from "../shared/protocol";

const URL =
  (import.meta as { env?: Record<string, string> }).env?.VITE_SERVER ||
  ((import.meta as { env?: Record<string, boolean> }).env?.DEV ? "http://localhost:3001" : window.location.origin);

// phones drop and wake all the time: retry briskly instead of backing off to 5s
export const socket = io(URL, { transports: ["websocket"], reconnectionDelay: 400, reconnectionDelayMax: 2000 });

// ---- my seat ---------------------------------------------------------------
// Remembered per TAB, so several people can share one computer (a tab each). A
// phone is one player, so there it outlives the tab: re-opening the invite from
// WhatsApp puts you back in your own seat instead of asking for a new name.
interface Me { code: string; playerId: string }
const KEY = "khain";
const stores = (): Storage[] => { try { return isTouch() ? [sessionStorage, localStorage] : [sessionStorage]; } catch { return []; } };
function recall(): Me | null {
  const invite = inviteCode(); // opened for a DIFFERENT room → the invite wins
  for (const s of stores()) {
    try {
      const m = JSON.parse(s.getItem(KEY) || "null") as Me | null;
      if (m?.code && m.playerId && (!invite || invite === m.code)) return m;
    } catch { /* unreadable entry */ }
  }
  return null;
}
function remember(code: string, playerId: string) {
  me = { code, playerId };
  for (const s of stores()) { try { s.setItem(KEY, JSON.stringify(me)); } catch { /* storage blocked */ } }
  if (location.search) history.replaceState(null, "", location.pathname); // the invite is used up
}
function forget() {
  me = null; lastView = null;
  for (const s of stores()) s.removeItem(KEY);
}

let me = recall();
let lastView: View | null = null;
let connected = false;
let notice = ""; // one-shot message shown on the landing screen (e.g. after a kick)
const subs = new Set<() => void>();
const fire = () => subs.forEach((f) => f());

export const takeNotice = () => { const n = notice; notice = ""; return n; };

// Claim my seat again. While offline this waits at the FRONT of the queue, so a tap
// made as the phone wakes up reaches the server after it knows whose tap it is.
function rejoin() {
  const who = me;
  if (!who) return;
  socket.emit("room:reconnect", who, (r: { ok: boolean }) => {
    if (r.ok || me !== who) return;
    if (lastView) notice = "الغرفة انتهت. أنشئ غرفة جديدة أو ادخل بكود ثاني.";
    forget(); fire();
  });
}
rejoin();
// back from another app or a locked screen (this is also what makes the client
// notice a connection that quietly died while it slept)
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") rejoin(); });

socket.on("view", (v: View) => { if (me) { lastView = v; fire(); } }); // ignore a room I've left
socket.on("kicked", () => { notice = "طردك المضيف من الغرفة."; forget(); fire(); });
socket.on("connect", () => { connected = true; fire(); });
socket.on("disconnect", () => { connected = false; rejoin(); fire(); });

export function leave() { socket.emit("room:leave"); forget(); fire(); }

export function useView() {
  const [, setN] = useState(0);
  useEffect(() => { const f = () => setN((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return { view: lastView, connected };
}

export function createRoom(name: string, onError: (msg: string) => void) {
  socket.emit("host:create", { name }, (r: { code?: string; playerId?: string; error?: string }) => {
    if (r.code && r.playerId) remember(r.code, r.playerId); else onError(r.error || "خطأ");
  });
}
export function joinRoom(code: string, name: string, cb: (r: { ok: boolean; error?: string }) => void) {
  socket.emit("room:join", { code: code.toUpperCase().trim(), name }, (r: { ok: boolean; playerId?: string; error?: string }) => {
    if (r.ok && r.playerId) remember(code.toUpperCase().trim(), r.playerId);
    cb(r);
  });
}
// typed against the protocol: a mistyped event name or wrong payload shape is a
// COMPILE error, not a silent no-op. (Covers the fire-and-forget events; the
// three ack-based ones go through createRoom/joinRoom/reconnect above.)
export function emit<E extends keyof C2S>(ev: E, payload?: Parameters<C2S[E]>[0]): void {
  socket.emit(ev, payload);
}
