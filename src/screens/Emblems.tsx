import { Team } from "../types";

export const TEAM_COIN_SRC: Record<Team, string> = {
  agents: "/logo-agents.png",
  loyalists: "/logo-loyalists.png",
};
const TEAM_NAME: Record<Team, string> = {
  agents: "العملاء",
  loyalists: "الجماعة",
};

/** One team's medallion coin (the real artwork). Reused everywhere. */
export function TeamEmblem({ team, size = 64 }: { team: Team; size?: number }) {
  return (
    <img
      className="team-coin"
      src={TEAM_COIN_SRC[team]}
      width={size}
      height={size}
      alt={TEAM_NAME[team]}
      draggable={false}
    />
  );
}

/** Both team coins with names beneath (used on the briefing screen). */
export function Emblems() {
  return (
    <div className="emblems">
      <div className="emblem">
        <TeamEmblem team="loyalists" size={76} />
        <div className="emblem-name loyal">الجماعة</div>
      </div>
      <div className="emblem">
        <TeamEmblem team="agents" size={76} />
        <div className="emblem-name agent">العملاء</div>
      </div>
    </div>
  );
}
