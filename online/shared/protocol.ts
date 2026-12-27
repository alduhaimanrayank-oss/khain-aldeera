// Wire types shared by client + server. Secret roles never appear in a View
// except the receiving player's OWN private info (and full reveal at results).
import type { Team, CardType, PublicCardKind } from "../../src/types";

export type RoomPhase = "lobby" | "assignments" | "opsIntro" | "operations" | "discussion" | "voting" | "results";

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
  needsPick?: boolean; // مواجهة / نقطة تفتيش
  pickedName?: string;
  result?: string; // private result after picking (or being targeted)
  acked?: boolean; // مواجهة: this player already confirmed the shared screen
  teamLogo?: Team; // show this team's coin when the content reveals a team (خبر / منقلب)
}

export interface ResultsView {
  jailedName: string | null;
  winningTeam: "loyalists" | "agents" | "none";
  // originalTeam ≠ team ⇔ خائن (منقلب) — drives the coin's double reveal
  rows: { name: string; team: Team; originalTeam: Team; cardLabel: string; won: boolean; reason: string }[];
  tally: { name: string; votes: number }[];
}

export interface View {
  phase: RoomPhase;
  round: number; // counts the deals: screens restart when it changes
  code: string;
  minPlayers: number;
  maxPlayers: number;
  you: { seat: number; name: string; isHost: boolean };
  players: PublicPlayer[];
  // host only: other phones asking to take over a disconnected player's seat
  claims?: { seat: number; name: string }[];

  // lobby + council: how many عملاء are at the table (public — everyone reasons with it)
  agentCount?: number;
  // lobby
  agentMax?: number; // the most the host may pick for this many players
  canStart?: boolean;

  // private, present in EVERY in-game phase: your team + agent teammates
  // (assignments screen + the «اعرض فريقي» peek in the menu).
  // For a منقلب whose flip has taken effect, myTeam becomes the NEW team,
  // flipped=true, and teammates is omitted (he doesn't know his new comrades).
  myTeam?: Team;
  teammates?: string[];
  flipped?: boolean;
  readyCount?: number;
  readySeats?: number[]; // seats that have continued (for the waiting screen)

  // operations (one player at a time, randomized order)
  turn?: { currentName: string; mine: boolean; index: number; total: number; publicKind: PublicCardKind; publicLabel: string; publicDesc: string; targetName?: string };
  myCard?: CardView; // present only on YOUR turn
  incomingMessage?: { from: string; team: Team }; // نقطة تفتيش: a private message to you (open → close)
  sharedResult?: { with: string; text: string; youAcked?: boolean }; // مواجهة: you + the holder see the same result (both confirm)

  // discussion (public board)
  board?: { seat: number; name: string; publicKind: PublicCardKind; publicLabel: string; detail?: string }[]; // detail: e.g. نقطة تفتيش «بلّغ فلان» (public)
  discussionSecondsLeft?: number; // host-started discussion timer (auto-advances to voting at 0)

  // voting
  iVoted?: boolean;
  votedCount?: number;

  // host skip-valve: true only for the host when the phase is waiting on a
  // DISCONNECTED player (so a rage-quit can't deadlock the room)
  canSkip?: boolean;

  // results
  result?: ResultsView;
}

// client → server
// key: my seat. The phone makes it up, so a request sent twice still gets one seat.
// seen: when this tab was last looked at. Two tabs of one phone share a seat, and the latest has it.
export interface C2S {
  "host:create": (p: { name: string; key?: string; seen?: number }, cb: (r: { code?: string; playerId?: string; error?: string }) => void) => void;
  // key: the seat this phone already had in the room, or a new one. ask: that name is seated from another
  // phone, so the host was asked — the answer arrives as «seat»
  "room:join": (p: { code: string; name: string; key?: string; seen?: number }, cb: (r: { ok: boolean; playerId?: string; ask?: boolean; error?: string }) => void) => void;
  // copy: the locked copy of the room this phone carries (server/copy.ts), in case the server restarted
  "room:reconnect": (p: { code: string; playerId: string; copy?: string; seen?: number }, cb: (r: { ok: boolean; moved?: boolean; error?: string }) => void) => void; // moved: the room is on, but not my seat
  "room:leave": () => void; // «خروج» — give up my seat (lobby) / out from the next deal (mid-game); also withdraws a claim
  "host:answer": (p: { seat: number; yes: boolean }) => void; // may that other phone take the seat?
  "host:setAgents": (p: { count: number }) => void; // lobby only: how many عملاء (1–3)
  "host:start": () => void;
  "assign:ready": () => void; // continued past my assignment (simultaneous)
  "host:startOperations": () => void; // host advances from the ops-intro screen
  "op:pick": (p: { targetSeat: number }) => void; // on my operation turn
  "op:done": () => void; // end my operation turn
  "op:ack": () => void; // نقطة تفتيش: chosen player closed the private message
  "host:startVoting": () => void;
  "host:startTimer": (p: { seconds: number }) => void; // host starts the discussion countdown
  "vote:cast": (p: { targetSeat: number }) => void;
  "host:showResults": () => void; // host reveals the result once all votes are in
  "host:playAgain": () => void;
  "host:toLobby": () => void;
  "host:skip": () => void; // host force-advances past a disconnected player
  "host:kick": (p: { targetSeat: number }) => void; // host removes a player (lobby only)
  "room:restart": () => void; // host only — re-deal same players mid-game
}

// server → client
export interface S2C {
  view: (v: View, copy?: string) => void; // copy: keep it, and send it back with room:reconnect
  kicked: (why: string) => void; // you're out of the room (the host removed you, your seat has a new phone, or the room is over)
  seat: (r: { ok: boolean; playerId?: string; error?: string }) => void; // the host answered your claim
}
