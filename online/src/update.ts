// A tab can stay open on a phone for days. When it comes back to life it may be running last
// week's page, so it asks which version is out now and reloads if it isn't the one.
declare const __BUILD__: string;
export const BUILD = __BUILD__;
const TRIED = "khain-refreshed";

/** Once per version, so a reload that doesn't help can never turn into a loop. */
export async function refreshIfOld() {
  try {
    const { build } = await (await fetch("/version.json", { cache: "no-store" })).json() as { build?: string };
    if (!build || build === BUILD || sessionStorage.getItem(TRIED) === build) return;
    sessionStorage.setItem(TRIED, build);
    location.reload();
  } catch { /* offline, or storage blocked: carry on as we are */ }
}
