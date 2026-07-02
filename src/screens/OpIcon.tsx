import { ReactNode } from "react";
import { PublicCardKind } from "../types";

/**
 * Hand-drawn monoline glyphs for each public operation, in the Najdi-heritage
 * spirit. They inherit the surrounding text color (currentColor) so they sit
 * cleanly inside the discussion pills, with subtle depth from low-opacity fills.
 */
export function OpIcon({ kind, size = 18 }: { kind: PublicCardKind; size?: number }) {
  return (
    <svg
      className="op-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {GLYPH[kind]}
    </svg>
  );
}

const GLYPH: Record<PublicCardKind, ReactNode> = {
  // برقية — a letter closed with a star-impressed wax seal
  telegram: (
    <>
      <rect x="2.8" y="5" width="18.4" height="14" rx="1.8" />
      <path d="M3.2 6.4 L12 13 L20.8 6.4" />
      <circle cx="12" cy="14.4" r="2.8" fill="currentColor" opacity="0.22" />
      <circle cx="12" cy="14.4" r="2.8" />
      <path d="M12 12.9 L12.45 13.95 L13.5 14.4 L12.45 14.85 L12 15.9 L11.55 14.85 L10.5 14.4 L11.55 13.95 Z" fill="currentColor" stroke="none" opacity="0.9" />
    </>
  ),
  // صِيدَة — a hanging snare (rope + knot) with two matching Sadu diamonds caught inside
  sayda: (
    <>
      <path d="M12 1.6 V4.4" />
      <path d="M12 4.4 C10.4 4.7 10.4 6.5 12 6.7 C13.6 6.9 13.6 4.7 12 4.4" />
      <circle cx="12" cy="13.6" r="6.9" />
      <path d="M8.3 13.6 L9.85 11.5 L11.4 13.6 L9.85 15.7 Z" fill="currentColor" stroke="none" opacity="0.55" />
      <path d="M12.6 13.6 L14.15 11.5 L15.7 13.6 L14.15 15.7 Z" fill="currentColor" stroke="none" opacity="0.55" />
    </>
  ),
  // خصمين — two crossed janbiya daggers, each with crossguard, handle and pommel
  khasmain: (
    <>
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
    </>
  ),
  // صدفة حِرجة — two arrows colliding head-on in a spark: a critical chance encounter
  sudfa: (
    <>
      <path d="M2.2 12 H7.6" />
      <path d="M5.8 9.9 L8 12 L5.8 14.1" />
      <path d="M21.8 12 H16.4" />
      <path d="M18.2 9.9 L16 12 L18.2 14.1" />
      <path d="M12 6.6 L13.15 10.3 L16.6 12 L13.15 13.7 L12 17.4 L10.85 13.7 L7.4 12 L10.85 10.3 Z" fill="currentColor" opacity="0.28" />
      <path d="M12 6.6 L13.15 10.3 L16.6 12 L13.15 13.7 L12 17.4 L10.85 13.7 L7.4 12 L10.85 10.3 Z" />
    </>
  ),
  // نقطة تفتيش — a checkpoint boom barrier: striped arm on a pivot post
  eteraf: (
    <>
      <rect x="5.8" y="7.3" width="15.6" height="2.1" rx="1.05" />
      <path d="M8.6 7.3 L10.3 9.4" />
      <path d="M12.5 7.3 L14.2 9.4" />
      <path d="M16.4 7.3 L18.1 9.4" />
      <path d="M4.5 21.4 V8.6" />
      <circle cx="4.5" cy="8.35" r="1.5" fill="currentColor" opacity="0.3" />
      <circle cx="4.5" cy="8.35" r="1.5" />
      <path d="M2.4 21.4 H6.6" />
      <path d="M20 9.4 V11.6" />
    </>
  ),
};
