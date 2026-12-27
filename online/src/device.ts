// What the page can do because it is running on a phone.
import { useEffect } from "react";

/** A phone or tablet, in either orientation (a sideways phone is "wide"). */
export const isTouch = () => window.matchMedia("(pointer: coarse)").matches;

/** Keep the screen on while you're in a room. During the council nobody touches
 *  their phone, so it would lock and drop them out mid-game. The browser releases
 *  the lock whenever you leave the tab, and iPhones only grant it right after a tap
 *  — hence re-asking on both. Unsupported or refused → the phone just locks as usual. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let done = false;
    const grab = async () => {
      if (done || document.visibilityState !== "visible" || (lock && !lock.released)) return;
      try {
        const l = await navigator.wakeLock.request("screen");
        if (done) void l.release(); else lock = l;
      } catch { /* low battery / not allowed yet — the next tap asks again */ }
    };
    void grab();
    document.addEventListener("visibilitychange", grab);
    document.addEventListener("click", grab);
    return () => {
      done = true;
      document.removeEventListener("visibilitychange", grab);
      document.removeEventListener("click", grab);
      void lock?.release().catch(() => {});
    };
  }, [active]);
}
