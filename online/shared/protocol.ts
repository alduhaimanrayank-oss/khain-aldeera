// Wire types shared by client + server. Secret roles never appear in a View
// except the receiving player's OWN private info (and full reveal at results).
import type { Team, CardType, PublicCardKind } from "../../src/types";

export type RoomPhase = "lobby" | "briefing" | "discussion" | "voting" | "results";

export interface PublicPlayer {
  seat: number;
  name: string;
  connected: boolean;
  isHost: boolean;
}

export interface CardView {
  type: CardType;
  title: string; // e.g. «خبر», «نقطة تفتيش»
  body: string; // resolved Saudi-dialect description
  advice?: string;
  needsPick?: boolean; // صدفة / نقطة تفتيش
  pickedName?: string;
  result?: string; // private result after picking (or being targeted)
}

export interface ResultsView {
  jailedName: string | null;
  winningTeam: "loyalists" | "agents" | "none";
  rows: { name: string; team: Team; cardLabel: string; won: boolean; reason: string }[];
  tally: { name: string; votes: number }[];
}

export interface View {
  phase: RoomPhase;
  code: string;
  minPlayers: number;
  maxPlayers: number;
  you: { seat: number; name: string; isHost: boolean };
  players: PublicPlayer[];

  // lobby
  agentCount?: number;
  agentBounds?: { min: number; max: number };
  canStart?: boolean;

  // briefing (private)
  myTeam?: Team;
  teammates?: string[]; // agent teammates (names) — agents only
  myCard?: CardView;
  revealedToYou?: string[]; // private notes others' operations revealed to you (صدفة/تفتيش)
  readyCount?: number; // how many finished briefing

  // discussion (public board)
  board?: { seat: number; name: string; publicKind: PublicCardKind; publicLabel: string }[];

  // voting
  iVoted?: boolean;
  votedCount?: number;

  // results
  result?: ResultsView;
}

// client → server
export interface C2S {
  "host:create": (p: { name: string }, cb: (r: { code: string; playerId: string }) => void) => void;
  "room:join": (p: { code: string; name: string }, cb: (r: { ok: boolean; playerId?: string; error?: string }) => void) => void;
  "room:reconnect": (p: { code: string; playerId: string }, cb: (r: { ok: boolean; error?: string }) => void) => void;
  "host:setAgents": (p: { count: number }) => void;
  "host:start": () => void;
  "op:pick": (p: { targetSeat: number }) => void;
  "op:ready": () => void;
  "host:startVoting": () => void;
  "vote:cast": (p: { targetSeat: number }) => void;
  "host:playAgain": () => void;
  "host:toLobby": () => void;
}

// server → client
export interface S2C {
  view: (v: View) => void;
  toast: (msg: string) => void;
  kicked: (reason: string) => void;
}
