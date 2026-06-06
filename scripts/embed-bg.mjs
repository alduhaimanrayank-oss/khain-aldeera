// Optimize the menu background and embed it into the standalone HTML as a
// base64 data URI (so khain-aldeera.html stays a single offline file).
import sharp from "sharp";
import { readFileSync, writeFileSync } from "fs";

const SRC = "public/menu-bg.jpg"; // high-res source (titled menu art)
const OUT_JPG = "public/menu-bg.jpg";
const HTML = "khain-aldeera.html";

const buf = await sharp(SRC).resize({ width: 1000 }).jpeg({ quality: 72 }).toBuffer();
writeFileSync(OUT_JPG, buf);

const dataUri = `url("data:image/jpeg;base64,${buf.toString("base64")}")`;
let html = readFileSync(HTML, "utf8");
if (html.includes("var(--menu-img,none)")) {
  html = html.replace("var(--menu-img,none)", dataUri);
} else {
  // already embedded: swap the existing data URI for the fresh one
  html = html.replace(/url\("data:image\/jpeg;base64,[^"]*"\)/, dataUri);
}
writeFileSync(HTML, html, "utf8");

console.log(`menu-bg.jpg = ${Math.round(buf.length / 1024)} KB`);
console.log(`standalone embedded: ${html.includes("data:image/jpeg")}`);
