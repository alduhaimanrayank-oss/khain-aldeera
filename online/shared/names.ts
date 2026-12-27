// Names are how players tell each other apart, so two rules hold everywhere: a name must be
// visible, and no two may read the same («سعد» with a hidden character in it is still «سعد»).

export const NAME_MAX = 16;

// characters that draw nothing: zero-width, direction marks, fillers, line breaks, blank braille
const HIDDEN = /[\p{Default_Ignorable_Code_Point}\p{Cc}\p{Zl}\p{Zp}\u2800]/gu;
const VISIBLE = /[\p{L}\p{N}\p{Extended_Pictographic}\p{Regional_Indicator}]/u;

/** The name as we show it, or "" when nothing readable is left of it. */
export function cleanName(raw: string): string {
  const tidy = raw.normalize("NFC").replace(/\s+/g, " ").replace(HIDDEN, "").replace(/(\p{M}{2})\p{M}+/gu, "$1").trim();
  const name = [...tidy].slice(0, NAME_MAX).join("").trim();
  return VISIBLE.test(name) ? name : "";
}

const SAME: Record<string, string> = { "ٱ": "ا", "ى": "ي", "ی": "ي", "ة": "ه", "ہ": "ه", "ە": "ه", "ھ": "ه", "ک": "ك" };

/** The name as we compare it: equal for names people would read as the same
 *  («أحمد» = «احمد», «سارة» = «ساره», «سعد1» = «سعد١»). */
export function nameKey(name: string): string {
  return cleanName(name).normalize("NFKD")
    .replace(/[\p{M}\u0640\s]/gu, "") // harakat, hamza marks, tatweel, spaces
    .replace(/[ٱىیةہەھک]/g, (c) => SAME[c])
    .replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 15))
    .toLowerCase();
}
