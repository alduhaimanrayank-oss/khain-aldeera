import { randomUUID } from "node:crypto";
import { dealRound, agentCountBounds, agentCountFor, MIN_PLAYERS, MAX_PLAYERS, randomSeed } from "../../src/game/distribution";
import { createRng } from "../../src/game/rng";
import { computeResults } from "../../src/game/winComputation";
import { CARD_LABEL, PUBLIC_LABEL, TEAM_LABEL, TEAM_LABEL_LAM, sudfaResult } from "../../src/game/labels";
import { Player, publicKind, isConditionalWin } from "../../src/types";
import type { View, RoomPhase, CardView } from "../shared/protocol";

interface Seat {
  id: string; // stable playerId (survives reconnects)
  name: string;
  socketId: string | null;
  connected: boolean;
}

const ASSIGN_SECONDS = 60;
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
  assignReady = new Set<number>(); // assignments read (simultaneous)
  assignEndsAt: number | null = null; // epoch ms — assignments countdown
  turn = 0; // operations: whose turn (seat); one player at a time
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

  addPlayer(name: string): { ok: boolean; id?: string; error?: string } {
    if (this.phase !== "lobby") return { ok: false, error: "اللعبة بدأت — استنى الجولة الجاية" };
    if (this.seats.length >= MAX_PLAYERS) return { ok: false, error: "الغرفة ممتلئة" };
    const id = randomUUID();
    this.seats.push({ id, name: name.trim().slice(0, 16) || "اللاعب", socketId: null, connected: true });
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
    // in the lobby a disconnect frees the slot (and may pass host)
    if (this.phase === "lobby") {
      this.seats = this.seats.filter((x) => x.id !== s.id);
      if (s.id === this.hostId && this.seats.length) this.hostId = this.seats[0].id;
    }
  }

  setAgents(by: string, count: number) {
    if (!this.isHost(by) || this.phase !== "lobby") return;
    const b = agentCountBounds(Math.max(this.seats.length, MIN_PLAYERS));
    this.agentCount = Math.min(Math.max(Math.round(count), b.min), b.max);
  }

  canStart() { return this.seats.length >= MIN_PLAYERS && this.seats.length <= MAX_PLAYERS; }

  private fresh() { this.picks.clear(); this.assignReady.clear(); this.votes.clear(); this.jailedSeat = null; this.turn = 0; }
  private beginAssignments() { this.fresh(); this.phase = "assignments"; this.assignEndsAt = Date.now() + ASSIGN_SECONDS * 1000; }

  start(by: string): boolean {
    if (!this.isHost(by) || this.phase !== "lobby" || !this.canStart()) return false;
    this.game = dealRound(this.seats.map((s) => s.name), createRng(randomSeed()), this.agentCount);
    this.beginAssignments();
    return true;
  }

  // any player can restart mid-game → re-deal the SAME players/names
  restart(by: string): boolean {
    if (this.phase === "lobby" || !this.game || this.seatOf(by) < 0) return false;
    const keepAgents = this.game.players.filter((p) => p.originalTeam === "agents").length;
    this.game = dealRound(this.seats.map((s) => s.name), createRng(randomSeed()), keepAgents);
    this.beginAssignments();
    return true;
  }

  // simultaneous: everyone reads their assignment, then operations begin
  private toOperations() { this.phase = "operations"; this.turn = 0; this.assignEndsAt = null; }
  assignReadyFor(by: string) {
    if (this.phase !== "assignments") return;
    const seat = this.seatOf(by);
    if (seat < 0) return;
    this.assignReady.add(seat);
    if (this.assignReady.size >= this.seats.length) this.toOperations();
  }
  // server-side timeout when the countdown expires (AFK-safe)
  tickAssign() { if (this.phase === "assignments" && this.assignEndsAt && Date.now() >= this.assignEndsAt) { this.toOperations(); return true; } return false; }

  // operations: ONE player at a time (turn order)
  opPick(by: string, targetSeat: number) {
    if (this.phase !== "operations") return;
    const seat = this.seatOf(by);
    if (seat !== this.turn) return; // only the active player
    const t = this.player(seat).card.type;
    if ((t !== "sudfa" && t !== "eteraf") || targetSeat === seat || targetSeat < 0 || targetSeat >= this.seats.length) return;
    this.picks.set(seat, targetSeat);
  }
  opDone(by: string) {
    if (this.phase !== "operations") return;
    const seat = this.seatOf(by);
    if (seat !== this.turn) return;
    const t = this.player(seat).card.type;
    if ((t === "sudfa" || t === "eteraf") && !this.picks.has(seat)) return; // must pick first
    this.turn += 1;
    if (this.turn >= this.seats.length) this.phase = "discussion";
  }

  startVoting(by: string) {
    if (this.isHost(by) && this.phase === "discussion") { this.phase = "voting"; this.votes.clear(); }
  }
  castVote(by: string, targetSeat: number) {
    if (this.phase !== "voting") return;
    const seat = this.seatOf(by);
    if (seat < 0 || targetSeat < 0 || targetSeat >= this.seats.length) return;
    this.votes.set(seat, targetSeat);
    if (this.votes.size >= this.seats.length) this.tally();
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
    this.game = dealRound(this.seats.map((s) => s.name), createRng(randomSeed()), keepAgents);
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
      minPlayers: MIN_PLAYERS,
      maxPlayers: MAX_PLAYERS,
      you: { seat, name: this.seats[seat]?.name ?? "", isHost: this.isHost(id) },
      players: this.seats.map((s, i) => ({ seat: i, name: s.name, connected: s.connected, isHost: s.id === this.hostId })),
    };

    if (this.phase === "lobby") {
      const b = agentCountBounds(Math.max(this.seats.length, MIN_PLAYERS));
      base.agentBounds = b;
      base.agentCount = Math.min(Math.max(this.agentCount ?? agentCountFor(Math.max(this.seats.length, MIN_PLAYERS)), b.min), b.max);
      base.canStart = this.canStart();
      return base;
    }

    if (this.phase === "assignments" && this.game && seat >= 0) {
      const me = this.player(seat);
      base.myTeam = me.team;
      if (me.team === "agents") {
        base.teammates = this.game.players
          .map((p, i) => ({ p, i }))
          .filter(({ p, i }) => i !== seat && p.originalTeam === "agents")
          .map(({ i }) => this.nameAt(i));
      }
      base.readyCount = this.assignReady.size;
      base.assignEndsAt = this.assignEndsAt ?? undefined;
      return base;
    }

    if (this.phase === "operations" && this.game && seat >= 0) {
      const me = this.player(seat);
      const activeKind = publicKind(this.player(this.turn).card.type);
      base.turn = { currentName: this.nameAt(this.turn), mine: seat === this.turn, index: this.turn, total: this.seats.length, publicLabel: PUBLIC_LABEL[activeKind] };
      if (seat === this.turn) base.myCard = this.describeCard(seat); // only the active player sees content
      // reveals from operations that targeted me (visible whenever they happened)
      const notes: string[] = [];
      for (const [holder, chosen] of this.picks) {
        if (chosen !== seat) continue;
        const h = this.player(holder);
        if (h.card.type === "sudfa") notes.push(`${this.nameAt(holder)} اختارك بصدفة حِرجة → ${sudfaResult(h.team, me.team)}`);
        if (h.card.type === "eteraf") notes.push(`${this.nameAt(holder)} عند نقطة تفتيش — كشف لك إنه ${TEAM_LABEL[h.team]}`);
      }
      base.revealedToYou = notes;
      return base;
    }

    if (this.phase === "discussion" && this.game) {
      base.board = this.game.players.map((p, i) => {
        const k = publicKind(p.card.type);
        return { seat: i, name: this.nameAt(i), publicKind: k, publicLabel: PUBLIC_LABEL[k] };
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
          return { name: this.nameAt(i), team: p.team, cardLabel: CARD_LABEL[p.card.type], won: r.won, reason: isConditionalWin(p.card.type) ? r.reason : "" };
        }),
        tally: Object.entries(counts).map(([name, votes]) => ({ name, votes })).sort((a, b) => b.votes - a.votes),
      };
      return base;
    }
    return base;
  }

  private describeCard(seat: number): CardView {
    const p = this.player(seat);
    const c = p.card as Record<string, unknown>;
    const nm = (id: string) => this.nameAt(this.game!.players.findIndex((x) => x.id === id));
    const title = CARD_LABEL[p.card.type];
    const picked = this.picks.get(seat);
    const pickedName = picked != null ? this.nameAt(picked) : undefined;
    switch (p.card.type) {
      case "khabar": return { type: p.card.type, title, body: `جاك علم من مصدر موثوق — ${nm(c.aboutPlayerId as string)} من ${TEAM_LABEL[c.aboutTeam as "agents" | "loyalists"]}.` };
      case "shakhsana": return { type: p.card.type, title, body: `هدفك الوحيد: ورّط ${nm(c.targetId as string)} بأي طريقة. إذا انسجن هو، تفوز. إذا انسجن غيره، تخسر حتى لو فريقك فاز.`, advice: `قل إنه جاك خبر إن ${nm(c.targetId as string)} من العملاء.` };
      case "habib": return { type: p.card.type, title, body: `فوز مشروط: وقعت في حب ${nm(c.belovedId as string)} — ما تفوز إلا إذا هو فاز.`, advice: `افزع له وقل إن جاك خبر إن ${nm(c.belovedId as string)} من الجماعة.` };
      case "munqalib": return { type: p.card.type, title, body: `جحدت ${TEAM_LABEL[p.originalTeam]} وانضميت ${TEAM_LABEL_LAM[(c.flippedTo as "agents" | "loyalists")]} — تفوز إذا فاز فريقك الجديد.` };
      case "intihari": return { type: p.card.type, title, body: `فوز مشروط: وصلك أمر من الرأس الكبير — ما تفوز إلا إذا انت انسجنت. ولو انسجنت، تحرق الجولة على الفريقين وتكسبها لحالك.`, advice: `اتهم أكثر من شخص بدون أي دليل وخلّك شبهة.` };
      case "sayda": { const pr = c.pair as string[]; return { type: p.card.type, title, body: `صدت ${nm(pr[0])} و ${nm(pr[1])} واكتشفت إنهم في نفس الفريق — بس ما تدري أي فريق.` }; }
      case "khasmain": { const pr = c.pair as string[]; return { type: p.card.type, title, body: `${nm(pr[0])} و ${nm(pr[1])} ضد بعض — بس ما تدري مين مع أي فريق.` }; }
      case "sudfa": return { type: p.card.type, title, body: `اختر لاعب عشان تشوفون إذا واحد منكم عميل — انت واللي تختاره بس تشوفون النتيجة.`, needsPick: true, pickedName, result: picked != null ? `النتيجة: ${sudfaResult(p.team, this.player(picked).team)}` : undefined };
      case "eteraf": return { type: p.card.type, title, body: `عند نقطة التفتيش لازم تكشف فريقك الحقيقي لواحد. اختر مين يفتّشك.`, needsPick: true, pickedName, result: picked != null ? `كشفت فريقك (${TEAM_LABEL[p.team]}) لـ ${pickedName}.` : undefined };
    }
  }
}
