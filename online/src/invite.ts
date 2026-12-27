// The invite link and the room code inside it — one place, so what the host's QR
// says and what a scanning phone understands can't drift apart.

export const joinLink = (code: string) => `${location.origin}/?code=${code}`;

/** Text read from a QR («…/?code=K7PQ», or a bare K7PQ) → the room code, else null.
 *  The text is only ever read for a code, never opened, so a stray QR can't send
 *  anyone to another site. */
export function codeFromScan(text: string): string | null {
  let raw = text.trim();
  try { raw = new URL(raw).searchParams.get("code") ?? ""; } catch { /* plain text, not a link */ }
  raw = raw.toUpperCase();
  return /^[A-Z0-9]{4}$/.test(raw) ? raw : null;
}

/** The room this page was opened for (scanned QR / tapped invite link), if any. */
export const inviteCode = () => codeFromScan(location.href);
