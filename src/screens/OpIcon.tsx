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
  // برقية — a sealed letter closed with a wax stamp
  telegram: (
    <>
      <rect x="3.3" y="6" width="17.4" height="12.6" rx="1.8" />
      <path d="M3.6 7 L12 12.8 L20.4 7" />
      <circle cx="12" cy="15.6" r="2.3" fill="currentColor" stroke="none" opacity="0.85" />
    </>
  ),
  // صِيدَة — a snare loop binding two matching Sadu diamonds (two of the same kind, caught)
  sayda: (
    <>
      <path d="M12 3.2 C6.3 3.2 3.2 7 3.2 11 C3.2 15.8 7 19.4 12 19.4 C17 19.4 20.8 15.8 20.8 11 C20.8 7 17.7 3.2 12 3.2 Z" />
      <path d="M12 19.4 L12 22.4" />
      <path d="M8.6 11 L9.9 9 L11.2 11 L9.9 13 Z" fill="currentColor" stroke="none" opacity="0.55" />
      <path d="M12.8 11 L14.1 9 L15.4 11 L14.1 13 Z" fill="currentColor" stroke="none" opacity="0.55" />
    </>
  ),
  // خصمين — two crossed curved janbiya daggers (opposing sides)
  khasmain: (
    <>
      <path d="M19.6 4.6 C14 6 9.6 9.8 5.2 18.4" />
      <path d="M5.2 18.4 L3.6 20.4" />
      <path d="M4.4 4.6 C10 6 14.4 9.8 18.8 18.4" />
      <path d="M18.8 18.4 L20.4 20.4" />
      <circle cx="3.6" cy="20.6" r="1" fill="currentColor" stroke="none" opacity="0.8" />
      <circle cx="20.4" cy="20.6" r="1" fill="currentColor" stroke="none" opacity="0.8" />
    </>
  ),
  // صدفة حِرجة — a watchful eye that uncovers the truth
  sudfa: (
    <>
      <path d="M2.4 12 C6 6.6 18 6.6 21.6 12 C18 17.4 6 17.4 2.4 12 Z" />
      <circle cx="12" cy="12" r="3.1" />
      <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  // اعتراف — a speech bubble: confessing your side to someone
  eteraf: (
    <>
      <path d="M4 5.6 H20 A1.9 1.9 0 0 1 21.9 7.5 V14.5 A1.9 1.9 0 0 1 20 16.4 H11.4 L7 20.4 V16.4 H4 A1.9 1.9 0 0 1 2.1 14.5 V7.5 A1.9 1.9 0 0 1 4 5.6 Z" />
      <path d="M7.4 10 H16.6" opacity="0.7" />
      <path d="M7.4 13 H12.6" opacity="0.7" />
    </>
  ),
};
