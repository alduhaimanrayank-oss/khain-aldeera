import { useEffect, useState } from "react";
import { connectTo } from "./link";
import { isTouch } from "./device";
import { inviteCode } from "./invite";
import { refreshIfOld } from "./update";
import { report } from "./report";
import type { View, C2S } from "../shared/protocol";

const SERVER: string = import.meta.env.VITE_SERVER || (import.meta.env.DEV ? "http://localhost:3001" : location.origin);
const socket = connectTo(SERVER);

// ---- my seat ---------------------------------------------------------------
// The key to my seat (playerId). Remembered per TAB, so several people can share one
// computer (a tab each). A phone is one player, so there it outlives the tab: re-opening
// the invite from WhatsApp puts you back in your own seat instead of asking for a new name.
interface Me {
  code: string; playerId: string;
  copy?: string; // the whole room, locked: only the server can read it, and needs it if it restarts
  at?: number; // when the room last changed
  left?: boolean; // I pressed «خروج», so don't walk back in by yourself
}
const KEY = "khain";
const STALE_MS = 3 * 60 * 60 * 1000; // that room is long over: open the first screen, don't wait for an answer
const stores = (): Storage[] => { try { return isTouch() ? [sessionStorage, localStorage] : [sessionStorage]; } catch { return []; } };
function stored(fits: (m: Me) => boolean, places = stores()): Me | null {
  for (const s of places) {
    try {
      const m = JSON.parse(s.getItem(KEY) || "null") as Me | null;
      if (!m?.code || !m.playerId) continue;
      if (Date.now() - (m.at ?? 0) > STALE_MS) s.removeItem(KEY);
      else if (fits(m)) return m;
    } catch { /* unreadable entry */ }
  }
  return null;
}
function store(m: Me | null) {
  for (const s of stores()) { try { m ? s.setItem(KEY, JSON.stringify(m)) : s.removeItem(KEY); } catch { /* storage blocked */ } }
}
function recall(): Me | null {
  const invite = inviteCode(); // opened for a DIFFERENT room → the invite wins
  return stored((m) => !m.left && (!invite || invite === m.code));
}
function remember(code: string, playerId: string) {
  me = { code, playerId, at: Date.now() }; store(me);
  if (location.search) history.replaceState(null, "", location.pathname); // the invite is used up
}
function forget(keep: Me | null = null) { me = null; lastView = null; store(keep); }

let me = recall();
let lastView: View | null = null;
let connected = false;
let notice = ""; // one-shot message shown on the landing screen (e.g. after a kick)
let want: Want | null = null; // the request to get into a room that is still waiting for its answer
const hidden = () => document.visibilityState === "hidden";
let seen = hidden() ? 0 : Date.now(); // when this tab was last looked at: that's how the server picks between two tabs of one phone
const subs = new Set<() => void>();
const fire = () => { rest(); subs.forEach((f) => f()); };
// A page nobody is looking at, with no seat and nothing left to say, lets go of its line: an open
// line keeps the free server awake, and its hours for the month are limited.
function rest() { if (hidden() && !me && !want && !socket.sendBuffer.length) socket.disconnect(); }

export const takeNotice = () => { const n = notice; notice = ""; return n; };

// Claim my seat again. While offline this waits at the FRONT of the queue, so a tap
// made as the phone wakes up reaches the server after it knows whose tap it is.
function rejoin() {
  const who = me;
  if (!who) return;
  // «خروج» in this phone's other tab counts here too, or this one would walk back in by itself
  if (stored((m) => m.playerId === who.playerId && !!m.left, stores().slice(1))) { forget({ ...who, left: true }); return fire(); }
  socket.emit("room:reconnect", { ...who, seen }, (r: { ok: boolean; moved?: boolean; error?: string }) => {
    if (r.ok || me !== who) return;
    if (lastView || r.moved) notice = r.error ?? "";
    forget(); fire();
  });
}
rejoin();
// back from another app, a locked screen or another tab (this is also what makes the client
// notice a connection that quietly died while it slept)
const looked = () => { seen = Date.now(); rejoin(); };
document.addEventListener("visibilitychange", () => {
  if (hidden()) return rest();
  socket.connect(); looked(); freshen();
});
window.addEventListener("focus", looked); // two windows side by side: the one being used
// an old tab moves to the new page, but never in the middle of a round or a request
function freshen() { if ((!lastView || lastView.phase === "lobby") && !want) void refreshIfOld(); }

socket.on("view", (v: View, copy?: string) => {
  if (!me) return; // a room I've left
  if (copy) { me = { ...me, copy, at: Date.now() }; store(me); }
  lastView = v; fire();
});
socket.on("kicked", (why: string) => { notice = why; forget(); fire(); });
let before = false; // connected again = maybe to a newer server
socket.on("connect", () => { connected = true; knock(); if (before) freshen(); before = true; fire(); });
socket.on("disconnect", () => { connected = false; rejoin(); fire(); });

// ---- getting into a room ------------------------------------------------------
// One request at a time. It waits here until the server can be reached, and goes out
// again if the line drops before the answer, so a tap on «ادخل» is never lost.
// "asking" = my name is seated from another phone, and the host was asked about me.
interface Entry { state: "idle" | "sending" | "asking"; error: string }
interface Reply { ok?: boolean; code?: string; playerId?: string; ask?: boolean; error?: string }
// key: my seat to be. Made here, so a request that goes out twice still gets one seat, and one room.
interface Want { ev: "host:create" | "room:join"; p: { name: string; code?: string; key: string } }
const newKey = () => Array.from(crypto.getRandomValues(new Uint32Array(5)), (n) => n.toString(36)).join("");
let entry: Entry = { state: "idle", error: "" };
function enter(w: Want) { want = w; entry = { state: "sending", error: "" }; socket.connect(); knock(); fire(); }
function knock() {
  const w = want;
  if (w && socket.connected) socket.emit(w.ev, { ...w.p, seen }, (r: Reply) => { if (want === w) answered(w.p.code, r); });
}
function answered(code: string | undefined, r: Reply) {
  if (r.ask) entry = { state: "asking", error: "" };
  else {
    want = null;
    if (r.playerId) remember((r.code ?? code)!, r.playerId);
    entry = { state: "idle", error: r.playerId ? "" : r.error || "ما ضبطت، جرّب مرة ثانية" };
  }
  fire();
}
socket.on("seat", (r: Reply) => { if (want) answered(want.p.code, r); });

export const createRoom = (name: string) => enter({ ev: "host:create", p: { name, key: newKey() } });
export function joinRoom(typed: string, name: string) {
  const code = typed.toUpperCase().trim();
  enter({ ev: "room:join", p: { code, name, key: stored((m) => m.code === code)?.playerId ?? newKey() } });
}
export function cancelEntry() {
  want = null; entry = { state: "idle", error: "" };
  if (socket.connected) socket.emit("room:leave"); // withdraws the claim
  fire();
}
/** «خروج». The key stays on this phone, so whoever left by mistake walks back in without asking anyone. */
export function leave() { socket.emit("room:leave"); forget(me && { ...me, left: true }); fire(); }

export const now = () => ({ view: lastView, connected, entry, seated: !!me });
export function useView() {
  const [, setN] = useState(0);
  useEffect(() => { const f = () => setN((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return now();
}
export const crashed = (err: unknown) => report(SERVER, err, lastView?.players.map((p) => p.name) ?? []);

// typed against the protocol: a mistyped event name or wrong payload shape is a
// COMPILE error, not a silent no-op. (Covers the fire-and-forget events; the
// three that get an answer go through createRoom/joinRoom/rejoin above.)
export function emit<E extends keyof C2S>(ev: E, payload?: Parameters<C2S[E]>[0]): void {
  socket.emit(ev, payload);
}
