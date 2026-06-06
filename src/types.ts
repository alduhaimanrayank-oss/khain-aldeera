// ===== خاين الديره — Core domain types =====
// Source of truth for the game model: one player = one team + one card.
//
// From the table's point of view a player's card is exactly ONE of 5 kinds:
//   برقية (sealed telegram), صِيدَة, خصمين, صدفة حِرجة, اعتراف
// A برقية hides one of the telegram subtypes below; only the holder sees it.

export type PlayerId = string;

/** Hidden affiliation. After المنقلب flips, `team` holds the NEW (effective) team. */
export type Team = "loyalists" | "agents"; // الجماعة | العملاء

// ---- Card taxonomy ----------------------------------------------------------

/** Telegrams (برقية): sealed — the table does NOT know the subtype or content. */
export type TelegramCardType =
  | "khabar" // خبر — true info, most common, keeps team goal
  | "shakhsana" // شخصنة — conditional: win if your assigned target is jailed
  | "habib" // حبيب — conditional: win if your assigned beloved wins
  | "munqalib" // المنقلب — flips affiliation; becomes ordinary player of new team
  | "intihari"; // انتحاري — conditional: win if YOU are the jailed one

/** Revealed-type: the table KNOWS the type, but not the content. */
export type RevealedCardType =
  | "sayda" // صِيدَة — privately learn two other players share a team
  | "khasmain" // خصمين — learn two players are on opposite teams
  | "sudfa" // صدفة حِرجة — pick a player; both privately see a two-way result
  | "eteraf"; // اعتراف — pick someone to confess your real team to

export type CardType = TelegramCardType | RevealedCardType;

/** What the table publicly sees a card as. */
export type PublicCardKind = "telegram" | RevealedCardType;

export const TELEGRAM_TYPES: TelegramCardType[] = [
  "khabar",
  "shakhsana",
  "habib",
  "munqalib",
  "intihari",
];

export const REVEALED_TYPES: RevealedCardType[] = [
  "sayda",
  "khasmain",
  "sudfa",
  "eteraf",
];

/** Conditional-win cards: holder is measured ONLY by the card, not the team. */
export const CONDITIONAL_WIN_TYPES: CardType[] = ["shakhsana", "habib", "intihari"];

export function isTelegram(t: CardType): t is TelegramCardType {
  return (TELEGRAM_TYPES as CardType[]).includes(t);
}
export function isRevealed(t: CardType): t is RevealedCardType {
  return (REVEALED_TYPES as CardType[]).includes(t);
}
export function isConditionalWin(t: CardType): boolean {
  return CONDITIONAL_WIN_TYPES.includes(t);
}
export function publicKind(t: CardType): PublicCardKind {
  return isTelegram(t) ? "telegram" : t;
}

// ---- Card content -----------------------------------------------------------
// Discriminated union of card data. Each holds whatever that card needs.

export interface KhabarCard {
  type: "khabar";
  /** A true fact: the real team of one other player. */
  aboutPlayerId: PlayerId;
  aboutTeam: Team;
}
export interface ShakhsanaCard {
  type: "shakhsana";
  /** System-random target. Holder wins iff this player is jailed. */
  targetId: PlayerId;
}
export interface HabibCard {
  type: "habib";
  /** System-random beloved. Holder wins iff the beloved wins. */
  belovedId: PlayerId;
}
export interface MunqalibCard {
  type: "munqalib";
  /** The team this player flipped INTO (already reflected in player.team). */
  flippedTo: Team;
}
export interface IntihariCard {
  type: "intihari";
}
export interface SaydaCard {
  type: "sayda";
  /** Two other players who genuinely share a team. */
  pair: [PlayerId, PlayerId];
  sharedTeam: Team;
}
export interface KhasmainCard {
  type: "khasmain";
  /** Two players genuinely on opposite teams. */
  pair: [PlayerId, PlayerId];
}
export interface SudfaCard {
  type: "sudfa";
  /** Chosen on-device during the operations phase; null until chosen. */
  chosenId: PlayerId | null;
}
export interface EterafCard {
  type: "eteraf";
  /** Chosen on-device during the operations phase; null until chosen. */
  chosenId: PlayerId | null;
}

export type Card =
  | KhabarCard
  | ShakhsanaCard
  | HabibCard
  | MunqalibCard
  | IntihariCard
  | SaydaCard
  | KhasmainCard
  | SudfaCard
  | EterafCard;

// ---- Player & game state ----------------------------------------------------

export interface Player {
  id: PlayerId;
  name: string;
  /** Effective team (post-flip). Used for all win logic. */
  team: Team;
  /** Original team before any المنقلب flip — kept for debugging/results. */
  originalTeam: Team;
  card: Card;
}

export type Phase =
  | "names" // إدخال الأسماء
  | "teamReveal" // كشف الفرق (pass-and-play: each player sees their team only)
  | "opsIntro" // شاشة انتقالية: «ندخل مرحلة العمليات»
  | "operations" // مرحلة العمليات (pass-and-play: card + its operation)
  | "discussion" // النقاش
  | "voting" // التصويت
  | "results"; // النتائج

export interface GameState {
  phase: Phase;
  players: Player[];
  agentCount: number;
  /** Index used by the pass-and-play screens (team reveal + operations). */
  revealIndex: number;
  /** null = tie / no one jailed. undefined = not voted yet. */
  jailedId: PlayerId | null | undefined;
  /** Votes received per player (anonymous tally), set after voting. */
  voteCounts?: Record<PlayerId, number>;
}

// ---- Win results ------------------------------------------------------------

export type WinningTeam = Team;

export interface PlayerResult {
  playerId: PlayerId;
  won: boolean;
  /** Saudi-dialect explanation, shown especially for conditional-win cards. */
  reason: string;
}

export interface RoundResult {
  jailedId: PlayerId | null;
  /**
   * Team that wins the round outcome (drives ordinary players).
   * "none" = the jailed player was an انتحاري (spoiler): no team wins the round.
   */
  winningTeam: WinningTeam | "none";
  results: PlayerResult[];
}
