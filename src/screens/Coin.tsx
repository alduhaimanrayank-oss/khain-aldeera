import { useEffect, useRef } from "react";
import { Team } from "../types";
import { TEAM_COIN_SRC } from "./Emblems";

/**
 * A two-faced medallion that spins like a tossed coin (العملاء on one face,
 * الجماعة on the other), decelerates, and lands on `team`. Calls onSettle once
 * it stops. Front face = العملاء (visible at 0°), back face = الجماعة (at 180°).
 */
export function CoinFlip({
  team,
  size = 200,
  onSettle,
  spins = 5,
  durationMs = 2900,
}: {
  team: Team;
  size?: number;
  onSettle?: () => void;
  spins?: number;
  durationMs?: number;
}) {
  const coinRef = useRef<HTMLDivElement>(null);
  const onSettleRef = useRef(onSettle);
  onSettleRef.current = onSettle;

  useEffect(() => {
    const el = coinRef.current;
    if (!el) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const finalDeg = 360 * spins + (team === "loyalists" ? 180 : 0);

    let done = false;
    const settle = () => {
      if (done) return;
      done = true;
      onSettleRef.current?.();
    };

    if (reduce) {
      el.style.transform = `rotateY(${team === "loyalists" ? 180 : 0}deg)`;
      const t = window.setTimeout(settle, 400);
      return () => clearTimeout(t);
    }

    el.style.transform = "rotateY(0deg)";
    void el.offsetWidth; // commit start state
    el.style.transition = `transform ${durationMs}ms cubic-bezier(.12,.7,.13,1)`;
    el.style.transform = `rotateY(${finalDeg}deg)`;
    el.addEventListener("transitionend", settle, { once: true });
    const fallback = window.setTimeout(settle, durationMs + 400); // safety if transitionend misfires
    return () => {
      el.removeEventListener("transitionend", settle);
      clearTimeout(fallback);
    };
  }, [team, spins, durationMs]);

  return (
    <div className="coin-scene" style={{ width: size, height: size }}>
      <div className="coin" ref={coinRef}>
        <img className="coin-face" src={TEAM_COIN_SRC.agents} alt="" aria-hidden="true" draggable={false} />
        <img className="coin-face back" src={TEAM_COIN_SRC.loyalists} alt="" aria-hidden="true" draggable={false} />
      </div>
    </div>
  );
}
