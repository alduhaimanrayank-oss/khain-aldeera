import { Team } from "../types";

/** One team's badge (shield = الجماعة, mask = العملاء). Reused on results. */
export function TeamEmblem({ team, size = 42 }: { team: Team; size?: number }) {
  const loyal = team === "loyalists";
  return (
    <div className={`emblem-badge ${loyal ? "loyal" : "agent"}`}>
      <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
        {loyal ? (
          <path d="M24 3l17 6v11c0 11-7.5 19-17 23C14.5 39 7 31 7 20V9z" fill="#eaf6cf" />
        ) : (
          <>
            <path
              d="M5 17c0-3 3-5 9-5 5 0 7 2 10 2s5-2 10-2c6 0 9 2 9 5 0 7-6 13-12 13-4 0-5-3-7-3s-3 3-7 3C11 30 5 24 5 17z"
              fill="#ffe2db"
            />
            <circle cx="16" cy="20" r="3.2" fill="#6e2c22" />
            <circle cx="32" cy="20" r="3.2" fill="#6e2c22" />
          </>
        )}
      </svg>
    </div>
  );
}

/** Both team logos with names beneath (used on the briefing screen). */
export function Emblems() {
  return (
    <div className="emblems">
      <div className="emblem">
        <TeamEmblem team="loyalists" />
        <div className="emblem-name loyal">الجماعة</div>
      </div>
      <div className="emblem">
        <TeamEmblem team="agents" />
        <div className="emblem-name agent">العملاء</div>
      </div>
    </div>
  );
}
