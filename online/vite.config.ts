import { defineConfig, type HtmlTagDescriptor, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// Which build this is. An open tab compares it with /version.json to learn it is old.
const BUILD = process.env.RENDER_GIT_COMMIT?.slice(0, 7) ?? `local-${Date.now().toString(36)}`;
// The page's own address (Render sets it while building): link previews need full addresses.
const SITE = process.env.SITE_URL ?? process.env.RENDER_EXTERNAL_URL ?? "";
// Where the game server lives, when it isn't the address the page came from.
const SERVER = process.env.VITE_SERVER;

const page = (): Plugin => ({
  name: "khain-page",
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ build: BUILD }) });
  },
  // what every visitor needs is requested straight away, not after the script and styles arrive
  transformIndexHtml: {
    order: "post",
    handler(html, { bundle }) {
      const early = (like: RegExp, attrs: Record<string, string>): HtmlTagDescriptor[] =>
        Object.keys(bundle ?? {}).filter((f) => like.test(f)).map((f) => ({ tag: "link", attrs: { rel: "preload", href: `/${f}`, ...attrs }, injectTo: "head" }));
      return {
        html: html.replaceAll("%SITE%", SITE),
        tags: [
          ...(SERVER ? [{ tag: "link", attrs: { rel: "preconnect", href: SERVER, crossorigin: "" }, injectTo: "head" as const }] : []),
          ...early(/rakkas-arabic.*woff2$/, { as: "font", type: "font/woff2", crossorigin: "" }),
          ...early(/menu-bg-portrait.*webp$/, { as: "image", media: "(max-width: 640px)" }),
          ...early(/menu-bg-(?!portrait).*webp$/, { as: "image", media: "(min-width: 641px)" }),
        ],
      };
    },
  },
});

export default defineConfig({
  plugins: [react(), page()],
  define: { __BUILD__: JSON.stringify(BUILD) },
  server: { port: 5174 },
});
