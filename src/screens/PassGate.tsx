import { HoldButton } from "./HoldButton";

interface Props {
  name: string;
  note?: string;
  onReady: () => void;
}

/** Pass-the-phone privacy gate so the previous player can't peek. */
export function PassGate({ name, note, onReady }: Props) {
  return (
    <div className="col" style={{ flex: 1, justifyContent: "center" }}>
      <div className="card center col">
        <div className="muted">مرّروا الجوال إلى</div>
        <div className="huge" style={{ color: "var(--accent)" }}>
          {name}
        </div>
        {note && <div className="note">{note}</div>}
      </div>
      <HoldButton onComplete={onReady}>جاهز</HoldButton>
    </div>
  );
}
