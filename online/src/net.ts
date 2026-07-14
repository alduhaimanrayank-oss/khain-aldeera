import { useEffect, useState } from "react";
import { io } from "socket.io-client";
import type { View, C2S } from "../shared/protocol";

const URL =
  (import.meta as { env?: Record<string, string> }).env?.VITE_SERVER ||
  ((import.meta as { env?: Record<string, boolean> }).env?.DEV ? "http://localhost:3001" : window.location.origin);

export const socket = io(URL, { transports: ["websocket"] });

let lastView: View | null = null;
let connected = false;
let notice = ""; // one-shot message shown on the landing screen (e.g. after a kick)
const subs = new Set<() => void>();
const fire = () => subs.forEach((f) => f());

export const takeNotice = () => { const n = notice; notice = ""; return n; };

socket.on("view", (v: View) => { lastView = v; fire(); });
socket.on("kicked", () => { notice = "طردك المضيف من الغرفة."; leave(); });
socket.on("connect", () => {
  connected = true;
  const saved = JSON.parse(sessionStorage.getItem("khain") || "null");
  if (saved?.code && saved?.playerId) {
    socket.emit("room:reconnect", saved, (r: { ok: boolean }) => { if (!r.ok) { sessionStorage.removeItem("khain"); lastView = null; fire(); } });
  }
  fire();
});
socket.on("disconnect", () => { connected = false; fire(); });

function save(code: string, playerId: string) { sessionStorage.setItem("khain", JSON.stringify({ code, playerId })); }
export function leave() { sessionStorage.removeItem("khain"); lastView = null; fire(); }

export function useView() {
  const [, setN] = useState(0);
  useEffect(() => { const f = () => setN((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return { view: lastView, connected };
}

export function createRoom(name: string, cb?: (code: string) => void) {
  socket.emit("host:create", { name }, ({ code, playerId }: { code: string; playerId: string }) => { save(code, playerId); cb?.(code); });
}
export function joinRoom(code: string, name: string, cb: (r: { ok: boolean; error?: string }) => void) {
  socket.emit("room:join", { code: code.toUpperCase().trim(), name }, (r: { ok: boolean; playerId?: string; error?: string }) => {
    if (r.ok && r.playerId) save(code.toUpperCase().trim(), r.playerId);
    cb(r);
  });
}
// typed against the protocol: a mistyped event name or wrong payload shape is a
// COMPILE error, not a silent no-op. (Covers the fire-and-forget events; the
// three ack-based ones go through createRoom/joinRoom/reconnect above.)
export function emit<E extends keyof C2S>(ev: E, payload?: Parameters<C2S[E]>[0]): void {
  socket.emit(ev, payload);
}
