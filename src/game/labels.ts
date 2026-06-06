import { CardType, PublicCardKind, Team } from "../types";

export const TEAM_LABEL: Record<Team, string> = {
  loyalists: "الجماعة",
  agents: "العملاء",
};

/** Team name with the "لـ" preposition merged (لِـ + ال → لل). */
export const TEAM_LABEL_LAM: Record<Team, string> = {
  loyalists: "للجماعة",
  agents: "للعملاء",
};

export const TEAM_GOAL: Record<Team, string> = {
  loyalists: "تبون تسجنون عميل",
  agents: "تبون ينسجن بريء",
};

/**
 * Private card-type names (seen by the holder). Internal ids are kept stable;
 * only the Arabic display changed: habib → «غرام», munqalib → «خائن».
 */
export const CARD_LABEL: Record<CardType, string> = {
  khabar: "خبر",
  shakhsana: "شخصنة",
  habib: "غرام",
  munqalib: "خائن",
  intihari: "انتحاري",
  sayda: "صِيدَة",
  khasmain: "خصمين",
  sudfa: "صدفة حِرجة",
  eteraf: "نقطة تفتيش",
};

/** What the table publicly sees the card as. */
export const PUBLIC_LABEL: Record<PublicCardKind, string> = {
  telegram: "برقية",
  sayda: "صِيدَة",
  khasmain: "خصمين",
  sudfa: "صدفة حِرجة",
  eteraf: "نقطة تفتيش",
};

/** A small glyph the table sees next to each public operation. */
export const PUBLIC_ICON: Record<PublicCardKind, string> = {
  telegram: "📨",
  sayda: "🪤",
  khasmain: "⚔️",
  sudfa: "👁️",
  eteraf: "🗣️",
};

/** Two-way result for صدفة حِرجة based on the two teams involved. */
export function sudfaResult(a: Team, b: Team): string {
  if (a === "loyalists" && b === "loyalists") return "اثنينكم جماعة";
  if (a === "agents" && b === "agents") return "اثنينكم عملاء";
  return "واحد منكم عميل";
}
