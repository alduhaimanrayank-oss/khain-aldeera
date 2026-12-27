import { randomUUID } from "node:crypto";
import { dealRound, agentCountFor, MIN_PLAYERS, MAX_PLAYERS, randomSeed } from "../../src/game/distribution";
import { createRng } from "../../src/game/rng";
import { computeResults } from "../../src/game/winComputation";
import { CARD_LABEL, PUBLIC_LABEL, TEAM_LABEL, TEAM_LABEL_LAM, sudfaResult } from "../../src/game/labels";
import { Player, publicKind, isConditionalWin } from "../../src/types";
import type { PublicCardKind, Team } from "../../src/types";
import type { View, RoomPhase, CardView } from "../shared/protocol";
import { cleanName, nameKey } from "../shared/names";
import { lock } from "./copy.ts";

// What the table is told (on hover) about each public operation — never the secret content.
const PUBLIC_DESC: Record<PublicCardKind, string> = {
  telegram: "برقية: عند صاحبها معلومة عن فريق لاعب.",
  sayda: "صِيدَة: صاحبها صاد لاعبين في نفس الفريق (لكن ما يدري أي فريق).",
  khasmain: "خصمين: صاحبها يعرف لاعبين على طرفين مختلفين.",
  sudfa: "مواجهة: يختار لاعب، والاثنين بس يشوفون إذا واحد منهم عميل.",
  eteraf: "نقطة تفتيش: يكشف فريقه الحقيقي لواحد، والطاولة تعرف مين بلّغ مين.",
};

function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// DEMO_DEAL=1 → every room deals this fixed review hand (منقلب + انتحاري + نقطة تفتيش).
// Cards follow JOIN ORDER: 1st مواجهة · 2nd انتحاري · 3rd نقطة تفتيش · 4th المنقلب (جماعة→عملاء) · 5th صِيدَة.
// Original teams: ٣ جماعة (1st,3rd,4th) · ٢ عملاء (2nd,5th); بعد الانقلاب: ٣ع/٢ج.
function demoDeal(): { players: Player[] } {
  const P = (i: number, team: Player["team"], originalTeam: Player["team"], card: Player["card"]): Player =>
    ({ id: `p${i}`, name: `p${i}`, team, originalTeam, card });
  return {
    players: [
      P(0, "loyalists", "loyalists", { type: "sudfa", chosenId: null }),
      P(1, "agents", "agents", { type: "intihari" }),
      P(2, "loyalists", "loyalists", { type: "eteraf", chosenId: null }),
      P(3, "agents", "loyalists", { type: "munqalib", flippedTo: "agents" }),
      P(4, "agents", "agents", { type: "sayda", pair: ["p1", "p3"], sharedTeam: "agents" }),
    ],
  };
}

interface Seat {
  id: string; // the phone's secret key to this seat (survives reconnects, never shown to others)
  name: string;
  socketId: string | null;
  connected: boolean;
  left: boolean; // pressed «خروج» mid-round: the cards stay dealt, but they're out of the next deal
}

/** Everything a round needs to go on after the server restarted (who is connected isn't part of it). */
export type SavedRoom = ReturnType<Room["state"]> & { rev: number; hostId: string; at: number };

// 5–10 players. العملاء ≈ الثلث (the engine's agentCountFor) unless the host picks 1–3
const MAX_AGENTS = 3;

// Legal phase transitions — the state machine is enforced here, not by scattered
// guards. «assignments» is reachable from every in-game phase (إعادة اللعبة), and so
// is «lobby»: that re-deal lands there when too few players are left.
const NEXT: Record<RoomPhase, RoomPhase[]> = {
  lobby: ["assignments"],
  assignments: ["opsIntro", "assignments", "lobby"],
  opsIntro: ["operations", "assignments", "lobby"],
  operations: ["discussion", "assignments", "lobby"],
  discussion: ["voting", "assignments", "lobby"],
  voting: ["results", "assignments", "lobby"],
  results: ["assignments", "lobby"],
};

function makeCode(taken: Set<string>): string {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let c = "";
  do {
    c = Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join("");
  } while (taken.has(c));
  return c;
}

export class Room {
  uid: string = randomUUID(); // tells this room from a later one that happens to get the same code
  code: string;
  hostId: string;
  ownerId: string; // who created the room — the host role returns to them (see settleHost)
  seats: Seat[] = [];
  claims = new Map<string, string>(); // seat id → the other phone (socket) asking to take it over
  phase: RoomPhase = "lobby";
  round = 0; // counts the deals, so every screen starts fresh when the cards are dealt again
  agentPick: number | null = null; // how many عملاء the host asked for; null = the usual third
  lastActivity = Date.now(); // touched on every event — lets the server sweep dead rooms
  emptySince: number | null = null; // epoch ms since nobody has been connected (null = someone is here)
  game: { players: Player[] } | null = null;
  picks = new Map<number, number>(); // operations: holder seat -> chosen seat (مواجهة/تفتيش)
  opAcks = new Set<number>(); // operations: who confirmed the active interactive op (مواجهة needs both sides)
  assignReady = new Set<number>(); // assignments continued (own pace)
  order: number[] = []; // operations: randomized turn order (seats) — NOT join order
  turn = 0; // operations: index into `order`; one player at a time
  votes = new Map<number, number>(); // voter seat -> target seat (secret)
  jailedSeat: number | null = null;
  discussionEndsAt: number | null = null; // host discussion timer deadline (epoch ms)
  settling = false; // just back from a copy: the phones are still on their way
  private rev = 0; // counts the changes, so the newest copy wins
  private saved = ""; private copy = "";

  constructor(taken: Set<string>, hostName: string) {
    this.code = makeCode(taken);
    const host: Seat = { id: randomUUID(), name: cleanName(hostName) || "اللاعب", socketId: null, connected: true, left: false };
    this.hostId = this.ownerId = host.id;
    this.seats.push(host);
  }

  // ---- surviving a server restart (see copy.ts) ----
  state() {
    return {
      uid: this.uid, code: this.code, ownerId: this.ownerId, phase: this.phase, round: this.round, agentPick: this.agentPick,
      seats: this.seats.map(({ id, name, left }) => ({ id, name, left })), players: this.game?.players ?? null,
      picks: [...this.picks], opAcks: [...this.opAcks], assignReady: [...this.assignReady], votes: [...this.votes],
      order: this.order, turn: this.turn, jailedSeat: this.jailedSeat, discussionEndsAt: this.discussionEndsAt,
    };
  }
  /** The copy phones carry. A new one is made only when something in the round changed. */
  lockedCopy(): string {
    const state = this.state(), now = JSON.stringify(state);
    if (now !== this.saved) { this.saved = now; this.copy = lock({ ...state, rev: ++this.rev, hostId: this.hostId, at: Date.now() }); }
    return this.copy;
  }
  /** Is this copy a later moment of this very room? */
  isBehind(s: SavedRoom) { return s.uid === this.uid && s.rev > this.rev; }
  static from({ rev, at: _at, seats, players, picks, opAcks, assignReady, votes, ...rest }: SavedRoom, copy: string): Room {
    const r = Object.assign(new Room(new Set(), ""), rest);
    r.seats = seats.map((s) => ({ ...s, socketId: null, connected: false }));
    r.game = players && { players };
    r.picks = new Map(picks); r.opAcks = new Set(opAcks); r.assignReady = new Set(assignReady); r.votes = new Map(votes);
    r.settling = true;
    // same moment, same number: a phone holding a later one must still win
    r.rev = rev; r.saved = JSON.stringify(r.state()); r.copy = copy;
    return r;
  }
  /** Everyone had time to come back: whoever isn't here is treated as away again. */
  settled() { this.settling = false; this.settleHost(); }

  seatOf(id: string) { return this.seats.findIndex((s) => s.id === id); }
  isHost(id: string) { return id === this.hostId; }
  player(seat: number): Player { return this.game!.players[seat]; }
  nameAt(seat: number) { return this.seats[seat].name; }
  currentSeat() { return this.order[this.turn]; } // active operator (operations phase)

  /** خائن flip timing: the منقلب flips the moment they open their برقية (their own
   *  turn). مواجهة is a LIVE comparison, so it reads a player's team AS OF the
   *  current turn — before the flip they still count as their original team.
   *  (خبر deliberately does NOT use this: الخبر يعطي الفريق النهائي دايمًا.) */
  private teamAsRead(seat: number): Team {
    const p = this.player(seat);
    if (p.card.type !== "munqalib") return p.team;
    const flipPos = this.order.indexOf(seat); // they flip at their own turn
    return flipPos >= 0 && this.turn >= flipPos ? p.team : p.originalTeam;
  }

  /** Has this player's منقلب flip already happened on-screen? (strictly after
   *  their operations turn, or once operations are over) — drives the peek. */
  private flipTakenFor(seat: number): boolean {
    if (this.player(seat).card.type !== "munqalib") return false;
    if (this.phase === "operations") {
      const pos = this.order.indexOf(seat);
      return pos >= 0 && this.turn > pos;
    }
    return this.phase === "discussion" || this.phase === "voting" || this.phase === "results";
  }

  /** Someone typed a name. The phone that already owns a seat here shows its key and is
   *  simply back. Any OTHER phone typing a seated player's name is only claiming to be
   *  them — a seat shows its owner's secret team — so the host has to say yes first. */
  addPlayer(name: string, phone = "", key?: string): { id?: string; ask?: boolean; error?: string } {
    if (key && this.seatOf(key) >= 0) return { id: key };
    const clean = cleanName(name);
    if (!clean) return { error: "اكتب اسم واضح بحروف أو أرقام" };
    // names must be unique, or nobody knows who the table is talking about
    const twin = this.seats.find((s) => nameKey(s.name) === nameKey(clean));
    if (twin) {
      if (twin.connected || (this.claims.get(twin.id) ?? phone) !== phone) return { error: "الاسم مأخوذ، اختر اسم ثاني" };
      this.claims.set(twin.id, phone);
      return { ask: true };
    }
    if (this.phase !== "lobby") return { error: "اللعبة بدأت. إذا كنت معهم، اكتب اسمك نفسه ويوافق المضيف على رجوعك." };
    if (this.seats.length >= MAX_PLAYERS) return { error: "الغرفة ممتلئة، الحد الأقصى ١٠ لاعبين" };
    const id = randomUUID();
    this.seats.push({ id, name: clean, socketId: null, connected: true, left: false });
    this.settleHost();
    return { id };
  }
  /** The host's answer to a claim. «Yes» hands the seat over under a NEW key, so
   *  the phone that had it before is out for good. */
  answerClaim(by: string, seat: number, yes: boolean): { phone: string; id?: string } | null {
    const s = this.seats[seat];
    const phone = s && this.claims.get(s.id);
    if (!phone || !this.isHost(by)) return null;
    this.claims.delete(s.id);
    if (!yes) return { phone };
    const id = randomUUID();
    if (this.ownerId === s.id) this.ownerId = id;
    s.id = id;
    return { phone, id };
  }
  dropClaim(phone: string) { for (const [id, p] of this.claims) if (p === phone) this.claims.delete(id); }
  /** Claims nobody needs to answer any more: the seat's owner is back, or the seat is gone. */
  staleClaims(): string[] {
    const over = [...this.claims].filter(([id]) => this.seats.find((s) => s.id === id)?.connected !== false);
    for (const [id] of over) this.claims.delete(id);
    return over.map(([, phone]) => phone);
  }

  /** Put a phone in its seat. The newest one wins: returns the socket that had the
   *  seat until now (the same phone's other tab), so the server can let it go. */
  sit(id: string, socketId: string): string | null {
    const s = this.seats[this.seatOf(id)];
    const before = s.socketId;
    s.socketId = socketId; s.connected = true; s.left = false;
    this.settleHost();
    return before === socketId ? null : before;
  }
  disconnect(socketId: string) {
    const s = this.seats.find((x) => x.socketId === socketId);
    if (!s) return;
    s.connected = false; s.socketId = null;
    // keep the seat so a refresh/blip can reconnect by playerId; just hand off host if needed
    this.settleHost();
  }
  /** «خروج» — a deliberate exit, unlike a dropped connection. In the lobby the seat
   *  is freed; mid-game it stays (removing it would desync the deal) and reads as gone. */
  leave(id: string) {
    const i = this.seatOf(id);
    if (i < 0) return;
    if (this.phase === "lobby") this.seats.splice(i, 1);
    else { this.seats[i].connected = false; this.seats[i].socketId = null; this.seats[i].left = true; }
    if (id === this.ownerId) this.ownerId = this.seats.find((s) => s.connected)?.id ?? this.ownerId;
    this.settleHost();
  }
  /** Keep the host role on someone who is actually here, and give it back to the
   *  creator the moment they return: on a phone "disconnected" usually just means
   *  a locked screen or a quick trip to WhatsApp to send the code. */
  private settleHost() {
    const here = (id: string) => this.seats.some((s) => s.id === id && s.connected);
    if (here(this.ownerId)) this.hostId = this.ownerId;
    else if (!here(this.hostId) && !this.settling) this.hostId = this.seats.find((s) => s.connected)?.id ?? this.hostId;
  }

  // before five have joined, the lobby previews a table of five
  private tableSize() { return Math.max(this.seats.length, MIN_PLAYERS); }
  /** الجماعة must outnumber العملاء: a tie already goes to العملاء, so with 3 of 5 or
   *  3 of 6 الجماعة could never win a vote. */
  private agentMax() { return Math.min(MAX_AGENTS, Math.ceil(this.tableSize() / 2) - 1); }
  private agentCount() { return Math.min(this.agentPick ?? agentCountFor(this.tableSize()), this.agentMax()); }
  setAgents(by: string, count: number) {
    if (!this.isHost(by) || this.phase !== "lobby") return;
    if (Number.isInteger(count) && count >= 1 && count <= MAX_AGENTS) this.agentPick = count;
  }

  canStart() { return this.seats.length >= MIN_PLAYERS && this.seats.length <= MAX_PLAYERS; }

  /** Single choke point for phase changes: an illegal transition is a BUG —
   *  refuse it loudly instead of corrupting the round. */
  private setPhase(to: RoomPhase): boolean {
    if (!NEXT[this.phase].includes(to)) {
      console.error(`[room ${this.code}] illegal transition ${this.phase} → ${to}`);
      return false;
    }
    this.phase = to;
    return true;
  }

  private fresh() { this.picks.clear(); this.opAcks.clear(); this.assignReady.clear(); this.votes.clear(); this.jailedSeat = null; this.turn = 0; this.order = []; this.discussionEndsAt = null; }
  private beginAssignments() { this.fresh(); this.round++; this.setPhase("assignments"); }
  private deal(): { players: Player[] } {
    // review-only backdoor: never active in production, even if the env leaks in
    if (process.env.DEMO_DEAL && process.env.NODE_ENV !== "production" && this.seats.length === 5) return demoDeal();
    // BASE game: برقية is a plain خبر tip + the four revealed ops. The «توسعة»
    // expansion (حقد/غرام/خائن/انتحاري) is a later toggle → pass "full" then.
    return dealRound(this.seats.map((s) => s.name), createRng(randomSeed()), this.agentCount(), "base");
  }

  start(by: string): boolean {
    if (!this.isHost(by) || this.phase !== "lobby" || !this.canStart()) return false;
    this.game = this.deal();
    this.beginAssignments();
    return true;
  }

  // whoever pressed «خروج» doesn't come along (a locked phone does: they're still at the table)
  private dropLeavers() { this.seats = this.seats.filter((s) => s.connected || !s.left); }
  /** Deal again to everyone who is still playing — or, with too few left, wait in the lobby. */
  private dealAgain() {
    this.dropLeavers();
    if (!this.canStart()) { this.backToLobby(); return; }
    this.game = this.deal();
    this.beginAssignments();
  }
  private backToLobby() { this.dropLeavers(); this.game = null; this.fresh(); this.setPhase("lobby"); }

  // the host can restart mid-game (host only: anyone about to be caught could wipe the round)
  restart(by: string): boolean {
    if (!this.isHost(by) || this.phase === "lobby" || !this.game) return false;
    this.dealAgain();
    return true;
  }

  // simultaneous: everyone continues past their assignment → ops-intro screen
  assignReadyFor(by: string) {
    if (this.phase !== "assignments") return;
    const seat = this.seatOf(by);
    if (seat < 0) return;
    this.assignReady.add(seat);
    if (this.assignReady.size >= this.seats.length) this.setPhase("opsIntro");
  }
  // host advances from the ops-intro explanation into the turn-based operations
  startOperations(by: string) {
    if (this.isHost(by) && this.setPhaseFrom("opsIntro", "operations")) {
      this.order = shuffle(this.seats.map((_, i) => i)); // randomized — not join order
      this.turn = 0;
    }
  }
  private setPhaseFrom(from: RoomPhase, to: RoomPhase): boolean {
    return this.phase === from && this.setPhase(to);
  }

  // operations: ONE player at a time (randomized turn order)
  opPick(by: string, targetSeat: number) {
    if (this.phase !== "operations") return;
    const seat = this.seatOf(by);
    if (seat !== this.currentSeat()) return; // only the active player
    if (this.picks.has(seat)) return; // first pick is FINAL — re-picking would milk extra reveals
    const t = this.player(seat).card.type;
    if ((t !== "sudfa" && t !== "eteraf") || targetSeat === seat || targetSeat < 0 || targetSeat >= this.seats.length) return;
    this.picks.set(seat, targetSeat);
  }
  opDone(by: string) {
    if (this.phase !== "operations") return;
    const seat = this.seatOf(by);
    if (seat !== this.currentSeat()) return;
    const t = this.player(seat).card.type;
    if (t === "eteraf" || t === "sudfa") return; // interactive — advance via op:ack (both sides)
    this.advanceTurn();
  }
  // both interactive ops advance via acknowledgement:
  //   نقطة تفتيش → only the CHOSEN player closes the confession
  //   مواجهة → BOTH the holder and the chosen player must confirm the shared screen
  opAckBy(by: string) {
    if (this.phase !== "operations") return;
    const cur = this.currentSeat();
    const t = this.player(cur).card.type;
    const target = this.picks.get(cur);
    const seat = this.seatOf(by);
    if (seat < 0 || target == null) return;
    if (t === "eteraf") {
      if (seat !== target) return; // only the chosen player closes it
      this.advanceTurn();
    } else if (t === "sudfa") {
      if (seat !== cur && seat !== target) return; // only the two who share the screen
      this.opAcks.add(seat);
      if (this.opAcks.has(cur) && this.opAcks.has(target)) this.advanceTurn();
    }
  }
  private advanceTurn() {
    this.opAcks.clear();
    this.turn += 1;
    if (this.turn >= this.order.length) this.setPhase("discussion");
  }

  startVoting(by: string) {
    if (this.isHost(by) && this.setPhaseFrom("discussion", "voting")) { this.votes.clear(); this.discussionEndsAt = null; }
  }
  // host starts a discussion countdown; main.ts schedules the auto-advance
  startDiscussionTimer(by: string, seconds: number) {
    if (!this.isHost(by) || this.phase !== "discussion") return;
    this.discussionEndsAt = Date.now() + Math.min(Math.max(seconds, 15), 600) * 1000;
  }
  // called by the scheduled timeout: advance to voting if the deadline has passed
  discussionTimeUp(): boolean {
    if (this.phase !== "discussion" || this.discussionEndsAt == null || Date.now() < this.discussionEndsAt) return false;
    this.discussionEndsAt = null;
    this.votes.clear();
    return this.setPhase("voting");
  }
  castVote(by: string, targetSeat: number) {
    if (this.phase !== "voting") return;
    const seat = this.seatOf(by);
    if (seat < 0 || targetSeat < 0 || targetSeat >= this.seats.length) return;
    this.votes.set(seat, targetSeat);
  }
  // host reveals once everyone has voted → tally + move to results (every client animates together)
  showResults(by: string) {
    if (!this.isHost(by) || this.phase !== "voting" || this.votes.size < this.seats.length) return;
    this.tally();
  }
  private tally() {
    const counts = new Map<number, number>();
    for (const t of this.votes.values()) counts.set(t, (counts.get(t) ?? 0) + 1);
    let max = 0, leaders: number[] = [];
    for (const [s, n] of counts) { if (n > max) { max = n; leaders = [s]; } else if (n === max) leaders.push(s); }
    this.jailedSeat = leaders.length === 1 ? leaders[0] : null;
    this.setPhase("results");
  }

  playAgain(by: string) {
    if (this.isHost(by) && this.phase === "results") this.dealAgain();
  }
  toLobby(by: string) {
    if (this.isHost(by) && this.phase === "results") this.backToLobby();
  }

  // host removes a player — LOBBY only (mid-game seat removal would desync the deal).
  // Returns the kicked socketId so main.ts can notify + evict that socket.
  kick(by: string, targetSeat: number): string | null {
    if (!this.isHost(by) || this.phase !== "lobby") return null;
    if (targetSeat < 0 || targetSeat >= this.seats.length) return null;
    if (this.seats[targetSeat].id === this.hostId) return null; // host can't kick self
    const [removed] = this.seats.splice(targetSeat, 1);
    return removed.socketId;
  }

  // host force-advances past a DISCONNECTED player so a rage-quit can't deadlock the
  // room. Phase-aware; each branch mirrors the normal advance. Checked again here, not
  // only on the button: a double tap must never skip the next player, who is present.
  hostSkip(by: string) {
    if (!this.isHost(by) || !this.stuck()) return;
    if (this.phase === "assignments") { this.seats.forEach((_, i) => this.assignReady.add(i)); this.setPhase("opsIntro"); }
    else if (this.phase === "operations") { this.advanceTurn(); }
    else if (this.phase === "voting") { this.tally(); }
  }

  /** The seats this phase still needs something from. */
  private waitingFor(): number[] {
    const seats = this.seats.map((_, i) => i);
    if (this.phase === "assignments") return seats.filter((i) => !this.assignReady.has(i));
    if (this.phase === "voting") return seats.filter((i) => !this.votes.has(i));
    if (this.phase !== "operations") return [];
    const cur = this.currentSeat(), target = this.picks.get(cur);
    if (target == null) return [cur];
    // نقطة تفتيش waits for the chosen player to close it; مواجهة for whichever of the two hasn't confirmed
    return this.player(cur).card.type === "eteraf" ? [target] : [cur, target].filter((i) => !this.opAcks.has(i));
  }
  /** Stuck = everyone we're still waiting for is DISCONNECTED (drives the host's
   *  «تخطّي»). While someone present still has to act, a skip would cut them off. */
  private stuck(): boolean {
    const waiting = this.waitingFor();
    return !this.settling && waiting.length > 0 && waiting.every((i) => !this.seats[i].connected);
  }

  // ---- build the private view for a given player ----
  viewFor(id: string): View {
    const seat = this.seatOf(id);
    const base: View = {
      phase: this.phase,
      round: this.round,
      code: this.code,
      minPlayers: MIN_PLAYERS,
      maxPlayers: MAX_PLAYERS,
      you: { seat, name: this.seats[seat]?.name ?? "", isHost: this.isHost(id) },
      players: this.seats.map((s, i) => ({ seat: i, name: s.name, connected: s.connected, isHost: s.id === this.hostId })),
    };

    if (this.isHost(id) && this.claims.size) {
      base.claims = this.seats.flatMap((s, i) => (this.claims.has(s.id) ? [{ seat: i, name: s.name }] : []));
    }

    if (this.phase === "lobby") {
      base.agentCount = this.agentCount();
      base.agentMax = this.agentMax();
      base.canStart = this.canStart();
      return base;
    }

    // host skip-valve: offered only when genuinely stuck on a disconnected player
    if (this.isHost(id) && this.stuck()) base.canSkip = true;

    // your OWN team rides along in every in-game phase (private to you) so the menu's
    // «اعرض فريقي» peek can always show it. Shows the ORIGINAL team until a منقلب's
    // flip happens on-screen — after that the peek tells the truth: new team, flipped
    // flag, and NO teammates (he doesn't know who his new comrades are).
    if (this.game && seat >= 0) {
      const me = this.player(seat);
      const flipDone = this.flipTakenFor(seat);
      base.myTeam = flipDone ? me.team : me.originalTeam;
      if (flipDone) base.flipped = true;
      if (!flipDone && me.originalTeam === "agents") {
        base.teammates = this.game.players
          .map((p, i) => ({ p, i }))
          .filter(({ p, i }) => i !== seat && p.originalTeam === "agents")
          .map(({ i }) => this.nameAt(i));
      }
    }

    if (this.phase === "assignments" && this.game && seat >= 0) {
      base.readyCount = this.assignReady.size;
      base.readySeats = [...this.assignReady];
      return base;
    }

    if (this.phase === "operations" && this.game && seat >= 0) {
      const cur = this.currentSeat();
      const holder = this.player(cur);
      const kind = publicKind(holder.card.type);
      const target = this.picks.get(cur);
      base.turn = {
        currentName: this.nameAt(cur),
        mine: seat === cur,
        index: this.turn,
        total: this.order.length,
        publicKind: kind,
        publicLabel: PUBLIC_LABEL[kind],
        publicDesc: PUBLIC_DESC[kind],
        targetName: target != null ? this.nameAt(target) : undefined, // public: who they chose
      };
      if (seat === cur) base.myCard = this.describeCard(cur); // only the active player sees content
      // نقطة تفتيش: a private confession lands on the chosen player (they open → close it)
      if (holder.card.type === "eteraf" && target === seat) base.incomingMessage = { from: this.nameAt(cur), team: holder.team };
      // مواجهة: you + the holder look at the same shared result; BOTH confirm to advance
      if (holder.card.type === "sudfa" && target === seat) base.sharedResult = { with: this.nameAt(cur), text: `النتيجة: ${sudfaResult(holder.team, this.teamAsRead(seat))}`, youAcked: this.opAcks.has(seat) };
      return base;
    }

    if (this.phase === "discussion" && this.game) {
      // as DEALT, so an expansion flip could never leak through this number
      base.agentCount = this.game.players.filter((p) => p.originalTeam === "agents").length;
      base.board = this.game.players.map((p, i) => {
        const k = publicKind(p.card.type);
        const picked = this.picks.get(i);
        // picks are public knowledge: everyone saw who confessed to whom / who shared a مواجهة
        const detail = picked == null ? undefined
          : p.card.type === "eteraf" ? `بلّغ ${this.nameAt(picked)}`
          : p.card.type === "sudfa" ? `مواجهة مع ${this.nameAt(picked)}`
          : undefined;
        return { seat: i, name: this.nameAt(i), publicKind: k, publicLabel: PUBLIC_LABEL[k], detail };
      });
      if (this.discussionEndsAt != null) base.discussionSecondsLeft = Math.max(0, Math.round((this.discussionEndsAt - Date.now()) / 1000));
      return base;
    }

    if (this.phase === "voting") {
      base.iVoted = this.votes.has(seat);
      base.votedCount = this.votes.size;
      return base;
    }

    if (this.phase === "results" && this.game) {
      const jailedId = this.jailedSeat == null ? null : this.player(this.jailedSeat).id;
      const round = computeResults(this.game.players, jailedId);
      const counts: Record<string, number> = {};
      for (const t of this.votes.values()) counts[this.nameAt(t)] = (counts[this.nameAt(t)] ?? 0) + 1;
      base.result = {
        jailedName: this.jailedSeat == null ? null : this.nameAt(this.jailedSeat),
        winningTeam: round.winningTeam,
        rows: round.results.map((r) => {
          const i = this.game!.players.findIndex((p) => p.id === r.playerId);
          const p = this.game!.players[i];
          return { name: this.nameAt(i), team: p.team, originalTeam: p.originalTeam, cardLabel: CARD_LABEL[p.card.type], won: r.won, reason: isConditionalWin(p.card.type) ? r.reason : "" };
        }),
        tally: Object.entries(counts).map(([name, votes]) => ({ name, votes })).sort((a, b) => b.votes - a.votes),
      };
      return base;
    }
    return base;
  }

  private describeCard(seat: number): CardView {
    const p = this.player(seat);
    const card = p.card; // discriminated union — each case below gets the typed card
    const nm = (id: string) => this.nameAt(this.game!.players.findIndex((x) => x.id === id));
    const title = CARD_LABEL[card.type];
    const picked = this.picks.get(seat);
    const pickedName = picked != null ? this.nameAt(picked) : undefined;
    switch (card.type) {
      case "khabar":
        // ALWAYS the effective (post-flip) team — «الخبر ما يكذب» even across a منقلب,
        // regardless of turn order. (مواجهة stays time-aware; it's a live comparison.)
        return { type: card.type, title, body: `جاك علم من مصدر موثوق: ${nm(card.aboutPlayerId)} من ${TEAM_LABEL[card.aboutTeam]}.`, teamLogo: card.aboutTeam };
      case "shakhsana": return { type: card.type, title, body: `هدفك الوحيد: ورّط ${nm(card.targetId)} بأي طريقة. إذا انسجن هو، تفوز. إذا انسجن غيره، تخسر حتى لو فريقك فاز.`, advice: `قل إنه جاك خبر إن ${nm(card.targetId)} من العملاء.` };
      case "habib": return { type: card.type, title, body: `فوز مشروط: وقعت في حب ${nm(card.belovedId)}، ما تفوز إلا إذا هو فاز.`, advice: `افزع له وقل إن جاك خبر إن ${nm(card.belovedId)} من الجماعة.` };
      case "munqalib": return { type: card.type, title, body: `جحدت ${TEAM_LABEL[p.originalTeam]} وانضميت ${TEAM_LABEL_LAM[card.flippedTo]}، تفوز إذا فاز فريقك الجديد.`, teamLogo: card.flippedTo };
      case "intihari": return { type: card.type, title, body: `فوز مشروط: وصلك أمر من الرأس الكبير، ما تفوز إلا إذا انت انسجنت. ولو انسجنت، تحرق الجولة على الفريقين وتكسبها لحالك.`, advice: `اتهم أكثر من شخص بدون أي دليل وخلّك شبهة.` };
      case "sayda": return { type: card.type, title, body: `صدت ${nm(card.pair[0])} و ${nm(card.pair[1])} واكتشفت إنهم في نفس الفريق بس ما تدري أي فريق.` };
      case "khasmain": return { type: card.type, title, body: `${nm(card.pair[0])} و ${nm(card.pair[1])} ضد بعض بس ما تدري مين مع أي فريق.` };
      case "sudfa": return { type: card.type, title, body: `اختر لاعب عشان تشوفون إذا واحد منكم عميل، انت واللي تختاره بس تشوفون النتيجة.`, needsPick: true, pickedName, result: picked != null ? `النتيجة: ${sudfaResult(p.team, this.teamAsRead(picked))}` : undefined, acked: this.opAcks.has(seat) };
      case "eteraf": return { type: card.type, title, body: `عند نقطة التفتيش لازم تكشف فريقك لواحد. اختر مين تبلّغه وبتوصله رسالة سرّية.`, needsPick: true, pickedName, result: picked != null ? `أرسلت رسالتك لـ ${pickedName}، بانتظاره يفتحها ويسكّرها.` : undefined };
    }
  }
}
