import { ReactNode, useEffect, useRef, useState } from "react";

/**
 * Hold-to-continue button: the player must press and hold for `holdMs` while a
 * fill sweeps left→right inside the button; releasing early cancels.
 */
export function HoldButton({
  children,
  onComplete,
  className = "btn",
  holdMs = 1000,
  disabled = false,
}: {
  children: ReactNode;
  onComplete: () => void;
  className?: string;
  holdMs?: number;
  disabled?: boolean;
}) {
  const [holding, setHolding] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  const clear = () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = undefined;
    }
  };
  useEffect(() => clear, []);

  const start = () => {
    if (disabled) return;
    setHolding(true);
    timer.current = window.setTimeout(() => {
      clear();
      setHolding(false);
      onComplete();
    }, holdMs);
  };
  const cancel = () => {
    clear();
    setHolding(false);
  };

  return (
    <button
      className={`${className} hold`}
      disabled={disabled}
      onPointerDown={start}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span
        className="hold-fill"
        style={{
          width: holding ? "100%" : "0%",
          transition: holding ? `width ${holdMs}ms linear` : "width 120ms ease",
        }}
      />
      <span className="hold-label">{children}</span>
    </button>
  );
}
