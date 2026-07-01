import { randomUUID } from "node:crypto";
import { dealRound, agentCountBounds, agentCountFor, MIN_PLAYERS, MAX_PLAYERS, randomSeed } from "../../src/game/distribution";
import { createRng } from "../../src/game/rng";
import { computeResults } from "../../src/game/winComputation";
import { CARD_LABEL, PUBLIC_LABEL, TEAM_LABEL, TEAM_LABEL_LAM, sudfaResult } from "../../src/game/labels";
import { Player, publicKind, isConditionalWin } from "../../src/types";
import type { PublicCardKind, Team } from "../../src/types";
import type { View, RoomPhase, CardView } from "../shared/protocol";

// What the table is told (on hover) about each public operation — never the secret content.
const PUBLIC_DESC: Record<PublicCardKind, string> = {
  telegram: "برقية سرّية — نوعها مخفي عن الطاولة، صاحبها بس يدري وش فيها.",
  sayda: "صِيدَة — صاحبها صاد لاعبين في نفس الفريق (لكن ما يدري أي فريق).",
  khasmain: "خصمين — صاحبها يعرف لاعبين على طرفين مختلفين.",
  sudfa: "صدفة حِرجة — يختار لاعب، والاثنين بس يشوفون إذا واحد منهم عميل.",
  eteraf: "نقطة تفتيش — يكشف فريقه الحقيقي لواحد، والطاولة تعرف مين بلّغ مين.",
};

function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// DEMO_DEAL=1 → every room deals this fixed review hand (منقلب + انتحاري + نقطة تفتيش).
// Cards follow JOIN ORDER: 1st صدفة حِرجة · 2nd انتحاري · 3rd نقطة تفتيش · 4th المنقلب (جماعة→عملاء) · 5th صِيدَة.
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
  id: string; // stable playerId (survives reconnects)
  name: string;
  socketId: string | null;
  connected: boolean;
}

const PLAYERS = 5; // online game is fixed to exactly 5 players (2 عملاء · 3 جماعة)
const ADJ = ["نمر", "صقر", "بدر", "ليث", "ريم", "غيم", "رعد", "سيف", "ورد", "نخل"];
function makeCode(taken: Set<string>): string {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let c = "";
  do {
    c = Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join("");
  } while (taken.has(c));
  return c;
}

export class Room {
  code: string;
  hostId: string;
  seats: Seat[] = [];
  phase: RoomPhase = "lobby";
  agentCount?: number; // host override; undefined = default round(n/3)
  game: { players: Player[] } | null = null;
  picks = new Map<number, number>(); // operations: holder seat -> chosen seat (صدفة/تفتيش)
  opAcks = new Set<number>(); // operations: who confirmed the active interactive op (صدفة needs both sides)
  assignReady = new Set<number>(); // assignments continued (own pace)
  order: number[] = []; // operations: randomized turn order (seats) — NOT join order
  turn = 0; // operations: index into `order`; one player at a time
  votes = new Map<number, number>(); // voter seat -> target seat (secret)
  jailedSeat: number | null = null;

  constructor(taken: Set<string>, hostName: string) {
    this.code = makeCode(taken);
    const host: Seat = { id: randomUUID(), name: hostName.trim().slice(0, 16) || "اللاعب", socketId: null, connected: true };
    this.hostId = host.id;
    this.seats.push(host);
  }

  seatOf(id: string) { return this.seats.findIndex((s) => s.id === id); }
  isHost(id: string) { return id === this.hostId; }
  player(seat: number): Player { return this.game!.players[seat]; }
  nameAt(seat: number) { return this.seats[seat].name; }
  currentSeat() { return this.order[this.turn]; } // active operator (operations phase)

  /** خائن flip timing: the منقلب flips the moment they open their برقية (their own
   *  turn). صدفة حِرجة is a LIVE comparison, so it reads a player's team AS OF the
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

  addPlayer(name: string): { ok: boolean; id?: string; error?: string } {
    const norm = name.trim().slice(0, 16) || "اللاعب";
    // rejoin: a crashed/closed tab reclaims its seat by joining with the SAME name
    // (sessionStorage identity dies with the tab, so this is the recovery path)
    const lost = this.seats.find((s) => !s.connected && s.name === norm);
    if (lost) { lost.connected = true; return { ok: true, id: lost.id }; }
    if (this.phase !== "lobby") return { ok: false, error: "اللعبة بدأت — إذا طاح اتصالك، ادخل بنفس اسمك بالضبط يرجع لك مقعدك" };
    if (this.seats.length >= PLAYERS) return { ok: false, error: "الغرفة ممتلئة — اللعبة لـ ٥ لاعبين بس" };
    // names must be unique: they're the rejoin key (and ambiguity kills deduction talk)
    if (this.seats.some((s) => s.name === norm)) return { ok: false, error: "الاسم مأخوذ — اختر اسم ثاني" };
    const id = randomUUID();
    this.seats.push({ id, name: norm, socketId: null, connected: true });
    return { ok: true, id };
  }

  reconnect(id: string, socketId: string): boolean {
    const s = this.seats.find((x) => x.id === id);
    if (!s) return false;
    s.socketId = socketId; s.connected = true;
    return true;
  }
  disconnect(socketId: string) {
    const s = this.seats.find((x) => x.socketId === socketId);
    if (!s) return;
    s.connected = false; s.socketId = null;
    // keep the seat so a refresh/blip can reconnect by playerId; just hand off host if needed
    if (s.id === this.hostId) {
      const next = this.seats.find((x) => x.connected);
      if (next) this.hostId = next.id;
    }
  }

  setAgents(by: string, count: number) {
    if (!this.isHost(by) || this.phase !== "lobby") return;
    const b = agentCountBounds(Math.max(this.seats.length, MIN_PLAYERS));
    this.agentCount = Math.min(Math.max(Math.round(count), b.min), b.max);
  }

  canStart() { return this.seats.length === PLAYERS; }

  private fresh() { this.picks.clear(); this.opAcks.clear(); this.assignReady.clear(); this.votes.clear(); this.jailedSeat = null; this.turn = 0; this.order = []; }
  private beginAssignments() { this.fresh(); this.phase = "assignments"; }
  private deal(agentCount?: number): { players: Player[] } {
    if (process.env.DEMO_DEAL) return demoDeal(); // review mode: fixed hand every round
    return dealRound(this.seats.map((s) => s.name), createRng(randomSeed()), agentCount);
  }

  start(by: string): boolean {
    if (!this.isHost(by) || this.phase !== "lobby" || !this.canStart()) return false;
    this.game = this.deal(this.agentCount);
    this.beginAssignments();
    return true;
  }

  // any player can restart mid-game → re-deal the SAME players/names
  restart(by: string): boolean {
    if (this.phase === "lobby" || !this.game || this.seatOf(by) < 0) return false;
    const keepAgents = this.game.players.filter((p) => p.originalTeam === "agents").length;
    this.game = this.deal(keepAgents);
    this.beginAssignments();
    return true;
  }

  // simultaneous: everyone continues past their assignment → ops-intro screen
  assignReadyFor(by: string) {
    if (this.phase !== "assignments") return;
    const seat = this.seatOf(by);
    if (seat < 0) return;
    this.assignReady.add(seat);
    if (this.assignReady.size >= this.seats.length) this.phase = "opsIntro";
  }
  // host advances from the ops-intro explanation into the turn-based operations
  startOperations(by: string) {
    if (this.isHost(by) && this.phase === "opsIntro") {
      this.phase = "operations";
      this.order = shuffle(this.seats.map((_, i) => i)); // randomized — not join order
      this.turn = 0;
    }
  }

  // operations: ONE player at a time (randomized turn order)
  opPick(by: string, targetSeat: number) {
    if (this.phase !== "operations") return;
    const seat = this.seatOf(by);
    if (seat !== this.currentSeat()) return; // only the active player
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
  //   صدفة حِرجة → BOTH the holder and the chosen player must confirm the shared screen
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
    if (this.turn >= this.order.length) this.phase = "discussion";
  }

  startVoting(by: string) {
    if (this.isHost(by) && this.phase === "discussion") { this.phase = "voting"; this.votes.clear(); }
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
    this.phase = "results";
  }

  playAgain(by: string) {
    if (!this.isHost(by) || this.phase !== "results") return;
    const keepAgents = this.game ? this.game.players.filter((p) => p.originalTeam === "agents").length : undefined;
    this.game = this.deal(keepAgents);
    this.beginAssignments();
  }
  toLobby(by: string) {
    if (!this.isHost(by) || this.phase !== "results") return;
    this.game = null; this.fresh(); this.phase = "lobby";
  }

  // ---- build the private view for a given player ----
  viewFor(id: string): View {
    const seat = this.seatOf(id);
    const base: View = {
      phase: this.phase,
      code: this.code,
      minPlayers: PLAYERS,
      maxPlayers: PLAYERS,
      you: { seat, name: this.seats[seat]?.name ?? "", isHost: this.isHost(id) },
      players: this.seats.map((s, i) => ({ seat: i, name: s.name, connected: s.connected, isHost: s.id === this.hostId })),
    };

    if (this.phase === "lobby") {
      base.agentCount = agentCountFor(PLAYERS); // fixed: 2 عملاء · 3 جماعة (no agentBounds → client hides the stepper)
      base.canStart = this.canStart();
      return base;
    }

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
      // صدفة حِرجة: you + the holder look at the same shared result; BOTH confirm to advance
      if (holder.card.type === "sudfa" && target === seat) base.sharedResult = { with: this.nameAt(cur), text: `النتيجة: ${sudfaResult(holder.team, this.teamAsRead(seat))}`, youAcked: this.opAcks.has(seat) };
      return base;
    }

    if (this.phase === "discussion" && this.game) {
      base.board = this.game.players.map((p, i) => {
        const k = publicKind(p.card.type);
        const picked = this.picks.get(i);
        // picks are public knowledge: everyone saw who confessed to whom / who shared a صدفة
        const detail = picked == null ? undefined
          : p.card.type === "eteraf" ? `بلّغ ${this.nameAt(picked)}`
          : p.card.type === "sudfa" ? `صدفة مع ${this.nameAt(picked)}`
          : undefined;
        return { seat: i, name: this.nameAt(i), publicKind: k, publicLabel: PUBLIC_LABEL[k], detail };
      });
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
    const c = p.card as unknown as Record<string, unknown>;
    const nm = (id: string) => this.nameAt(this.game!.players.findIndex((x) => x.id === id));
    const title = CARD_LABEL[p.card.type];
    const picked = this.picks.get(seat);
    const pickedName = picked != null ? this.nameAt(picked) : undefined;
    switch (p.card.type) {
      case "khabar": {
        // ALWAYS the effective (post-flip) team — «الخبر ما يكذب» even across a منقلب,
        // regardless of turn order. (صدفة stays time-aware; it's a live comparison.)
        const aboutTeam = c.aboutTeam as Team;
        return { type: p.card.type, title, body: `جاك علم من مصدر موثوق — ${nm(c.aboutPlayerId as string)} من ${TEAM_LABEL[aboutTeam]}.`, teamLogo: aboutTeam };
      }
      case "shakhsana": return { type: p.card.type, title, body: `هدفك الوحيد: ورّط ${nm(c.targetId as string)} بأي طريقة. إذا انسجن هو، تفوز. إذا انسجن غيره، تخسر حتى لو فريقك فاز.`, advice: `قل إنه جاك خبر إن ${nm(c.targetId as string)} من العملاء.` };
      case "habib": return { type: p.card.type, title, body: `فوز مشروط: وقعت في حب ${nm(c.belovedId as string)} — ما تفوز إلا إذا هو فاز.`, advice: `افزع له وقل إن جاك خبر إن ${nm(c.belovedId as string)} من الجماعة.` };
      case "munqalib": return { type: p.card.type, title, body: `جحدت ${TEAM_LABEL[p.originalTeam]} وانضميت ${TEAM_LABEL_LAM[(c.flippedTo as "agents" | "loyalists")]} — تفوز إذا فاز فريقك الجديد.`, teamLogo: c.flippedTo as Team };
      case "intihari": return { type: p.card.type, title, body: `فوز مشروط: وصلك أمر من الرأس الكبير — ما تفوز إلا إذا انت انسجنت. ولو انسجنت، تحرق الجولة على الفريقين وتكسبها لحالك.`, advice: `اتهم أكثر من شخص بدون أي دليل وخلّك شبهة.` };
      case "sayda": { const pr = c.pair as string[]; return { type: p.card.type, title, body: `صدت ${nm(pr[0])} و ${nm(pr[1])} واكتشفت إنهم في نفس الفريق — بس ما تدري أي فريق.` }; }
      case "khasmain": { const pr = c.pair as string[]; return { type: p.card.type, title, body: `${nm(pr[0])} و ${nm(pr[1])} ضد بعض — بس ما تدري مين مع أي فريق.` }; }
      case "sudfa": return { type: p.card.type, title, body: `اختر لاعب عشان تشوفون إذا واحد منكم عميل — انت واللي تختاره بس تشوفون النتيجة.`, needsPick: true, pickedName, result: picked != null ? `النتيجة: ${sudfaResult(p.team, this.teamAsRead(picked))}` : undefined, acked: this.opAcks.has(seat) };
      case "eteraf": return { type: p.card.type, title, body: `عند نقطة التفتيش لازم تكشف فريقك الحقيقي لواحد. اختر مين تبلّغه — بتوصله رسالة سرّية إنك ${TEAM_LABEL[p.team]}.`, needsPick: true, pickedName, result: picked != null ? `أرسلت رسالتك لـ ${pickedName} — بانتظاره يفتحها ويسكّرها.` : undefined };
    }
  }
}
