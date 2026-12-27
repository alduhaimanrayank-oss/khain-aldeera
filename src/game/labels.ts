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
  shakhsana: "حقد",
  habib: "غرام",
  munqalib: "خائن",
  intihari: "انتحاري",
  sayda: "صِيدَة",
  khasmain: "خصمين",
  sudfa: "مواجهة",
  eteraf: "نقطة تفتيش",
};

/** What the table publicly sees the card as. */
export const PUBLIC_LABEL: Record<PublicCardKind, string> = {
  telegram: "برقية",
  sayda: "صِيدَة",
  khasmain: "خصمين",
  sudfa: "مواجهة",
  eteraf: "نقطة تفتيش",
};

/**
 * What each operation does, in the three lengths the screens need. Never the secret content.
 *  table: told to everyone while it is being played · guide: the «العمليات» list ·
 *  cover: on the closed card, before its holder opens it (pass-around build)
 */
export const PUBLIC_ABOUT: Record<PublicCardKind, { table: string; guide: string; cover: string }> = {
  telegram: {
    table: "برقية: عند صاحبها معلومة عن فريق لاعب.",
    guide: "توصلك معلومة عن وظيفة أحد اللاعبين.",
    cover: "جتك برقية من الراس الكبير 📨",
  },
  sayda: {
    table: "صِيدَة: صاحبها صاد لاعبين في نفس الفريق (لكن ما يدري أي فريق).",
    guide: "تعرف إن لاعبين اثنين (غيرك) بنفس الفريق بدون ما تعرف أي فريق.",
    cover: "تصيد لاعبين وتكتشف إنهم بنفس الفريق.",
  },
  khasmain: {
    table: "خصمين: صاحبها يعرف لاعبين على طرفين مختلفين.",
    guide: "تعرف إن لاعبين اثنين (غيرك) ضد بعض.",
    cover: "تكتشف لاعبين على طرفين مختلفين.",
  },
  sudfa: {
    table: "مواجهة: يختار لاعب، والاثنين بس يشوفون إذا واحد منهم عميل.",
    guide: "تختار لاعب وتشوفون سوا إذا أحدكم عميل.",
    cover: "تختار لاعب وتشوفون إذا واحد منكم عميل.",
  },
  eteraf: {
    table: "نقطة تفتيش: يكشف فريقه الحقيقي لواحد، والطاولة تعرف مين بلّغ مين.",
    guide: "تكشف فريقك للاعب واحد برسالة سرّية، والطاولة تعرف مين بلّغت.",
    cover: "توقفك نقطة تفتيش وتكشف فريقك لواحد من اللاعبين.",
  },
};

/** A small glyph the table sees next to each public operation. */
export const PUBLIC_ICON: Record<PublicCardKind, string> = {
  telegram: "📨",
  sayda: "🪤",
  khasmain: "⚔️",
  sudfa: "👁️",
  eteraf: "🗣️",
};

/** Two-way result for مواجهة based on the two teams involved. */
export function sudfaResult(a: Team, b: Team): string {
  if (a === "loyalists" && b === "loyalists") return "اثنينكم جماعة";
  if (a === "agents" && b === "agents") return "اثنينكم عملاء";
  return "واحد منكم عميل";
}
