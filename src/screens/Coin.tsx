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
}: {
  team: Team;
  size?: number;
  onSettle?: () => void;
}) {
  const coinRef = useRef<HTMLDivElement>(null);
  const onSettleRef = useRef(onSettle);
  onSettleRef.current = onSettle;

  useEffect(() => {
    const el = coinRef.current;
    if (!el) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const finalDeg = 360 * 5 + (team === "loyalists" ? 180 : 0);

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
    el.style.transition = "transform 2.9s cubic-bezier(.11,.74,.16,1)";
    el.style.transform = `rotateY(${finalDeg}deg)`;
    el.addEventListener("transitionend", settle, { once: true });
    const fallback = window.setTimeout(settle, 3200); // safety if transitionend misfires
    return () => {
      el.removeEventListener("transitionend", settle);
      clearTimeout(fallback);
    };
  }, [team]);

  return (
    <div className="coin-scene" style={{ width: size, height: size }}>
      <div className="coin" ref={coinRef}>
        <img className="coin-face" src={TEAM_COIN_SRC.agents} alt="" aria-hidden="true" draggable={false} />
        <img className="coin-face back" src={TEAM_COIN_SRC.loyalists} alt="" aria-hidden="true" draggable={false} />
      </div>
    </div>
  );
}
