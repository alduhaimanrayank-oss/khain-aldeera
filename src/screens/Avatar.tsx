/** Deterministic initial-disc avatar (color derived from the name). */
const AV_COLORS = [
  "#8a3b2e", // maroon
  "#5c6e3a", // palm
  "#a9762f", // gold-brown
  "#46627a", // slate blue
  "#7a4a6a", // plum
  "#386b5f", // teal
  "#9a5a2a", // rust
  "#5a5a8a", // muted purple
];

function colorFor(name: string): string {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AV_COLORS[h % AV_COLORS.length];
}

export function Avatar({ name, size = 38 }: { name: string; size?: number }) {
  const letter = name.trim()[0] || "؟";
  return (
    <span
      className="avatar"
      style={{ width: size, height: size, background: colorFor(name), fontSize: size * 0.44 }}
    >
      {letter}
    </span>
  );
}
