// If the page breaks on somebody's phone, we hear about it: the error, the version and the
// kind of phone. No player names, no room code.
import { BUILD } from "./update";

const sent = new Set<string>();
export function report(server: string, err: unknown, names: string[]) {
  const e = err as Partial<Error> | undefined;
  const stack = String(e?.stack ?? "");
  if (stack && !stack.includes(location.origin)) return; // someone else's script (WhatsApp's browser adds its own)
  let text = `${e?.name ?? "Error"}: ${e?.message ?? String(err)} · ${stack.split("\n").filter((l) => l.includes(location.origin)).slice(0, 3).join(" ")}`;
  for (const n of names) if (n) text = text.replaceAll(n, "•");
  text = text.replaceAll(location.origin, "").replace(/code=\w+/g, "").slice(0, 400);
  if (sent.has(text) || sent.size >= 3) return;
  sent.add(text);
  const phone = /iPhone OS \d+|iPad|Android \d+|Windows|Mac OS X/.exec(navigator.userAgent)?.[0] ?? "?";
  try { navigator.sendBeacon(`${server}/crash`, JSON.stringify({ build: BUILD, phone, text })); } catch { /* never mind */ }
}
