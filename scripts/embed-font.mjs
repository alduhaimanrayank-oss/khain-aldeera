// Embed the display/logo font as a base64 @font-face into both the app CSS and the
// standalone HTML — works offline with no network request (also avoids the font-load
// hang in the preview). Falls back to a system Arabic serif stack.
import { readFileSync, writeFileSync } from "fs";

const FAMILY = "Rakkas";
const FILE = "fonts/rakkas.woff2";

const woff2 = readFileSync(FILE);
const FACE =
  `@font-face{font-family:'${FAMILY}';font-style:normal;font-weight:400;font-display:swap;` +
  `src:url(data:font/woff2;base64,${woff2.toString("base64")}) format('woff2');}`;
// Remove any previously-embedded display @font-face (Rakkas or Aref Ruqaa).
const RM = /@font-face\{font-family:'(Rakkas|Aref Ruqaa)';[\s\S]*?\}\n?/g;

let css = readFileSync("src/index.css", "utf8").replace(RM, "");
writeFileSync("src/index.css", FACE + "\n" + css);

let html = readFileSync("khain-aldeera.html", "utf8").replace(RM, "");
html = html.replace("<style>", "<style>\n" + FACE);
writeFileSync("khain-aldeera.html", html);

console.log(`embedded ${FAMILY} (${Math.round(woff2.length / 1024)} KB) into index.css + standalone`);
