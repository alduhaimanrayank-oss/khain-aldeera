import { ReactNode, useState } from "react";
import { GameState, Player, PlayerId, isTelegram } from "../types";
import { Action } from "../game/gameReducer";
import { CARD_LABEL, TEAM_LABEL, TEAM_LABEL_LAM, sudfaResult } from "../game/labels";
import { PassGate } from "./PassGate";
import { HoldButton } from "./HoldButton";
import { activatable } from "./a11y";

interface Props {
  state: GameState;
  dispatch: (a: Action) => void;
}

type Interaction = null | "sudfaResult" | "eterafPass" | "eterafReveal";

/** Short "what this card does" line shown on the cover for revealed-type cards. */
const REVEALED_BRIEF: Record<string, string> = {
  sayda: "تصيد لاعبين وتكتشف إنهم بنفس الفريق.",
  khasmain: "تكتشف لاعبين على طرفين مختلفين.",
  sudfa: "تختار لاعب وتشوفون إذا واحد منكم عميل.",
  eteraf: "توقفك نقطة تفتيش وتكشف فريقك لواحد من اللاعبين.",
};

export function OperationsScreen({ state, dispatch }: Props) {
  const [opened, setOpened] = useState(false);
  const [interaction, setInteraction] = useState<Interaction>(null);

  const player = state.players[state.revealIndex];
  const isLast = state.revealIndex === state.players.length - 1;
  const nameOf = (id: PlayerId) => state.players.find((p) => p.id === id)?.name ?? "";
  const others = state.players.filter((p) => p.id !== player.id);
  const telegram = isTelegram(player.card.type);

  const advance = () => {
    setOpened(false);
    setInteraction(null);
    dispatch({ kind: "nextOp" });
  };

  const NextBtn = () => (
    <>
      <div className="spacer" />
      <HoldButton onComplete={advance}>
        {isLast ? "خلّصنا — للمجلس" : "خلّصت، مرّر للتالي"}
      </HoldButton>
    </>
  );

  // ---- Pass + cover on ONE screen: hand off, see the operation type, then open ----
  if (!opened) {
    return (
      <div className="col" style={{ flex: 1, justifyContent: "center" }}>
        <div className="center muted">
          العمليات — لاعب {state.revealIndex + 1} من {state.players.length}
        </div>
        <div className="card center col">
          <div className="muted">مرّروا الجوال إلى</div>
          <div className="huge" style={{ color: "var(--accent)" }}>{player.name}</div>
          <div className="divider" />
          <div className="muted">عمليتك</div>
          <div className="big" style={{ color: "var(--accent)" }}>
            {telegram ? "برقية" : CARD_LABEL[player.card.type]}
          </div>
          <div className="note">
            {telegram ? "جتك برقية من الراس الكبير 📨" : REVEALED_BRIEF[player.card.type]}
          </div>
        </div>
        <HoldButton onComplete={() => setOpened(true)}>افتح العملية</HoldButton>
      </div>
    );
  }

  // ---- Step 3: opened — the private content ----
  const nameLine = (
    <div className="center muted" style={{ marginBottom: 4 }}>
      {player.name}
    </div>
  );

  const ChooseGrid = ({ onPick }: { onPick: (id: PlayerId) => void }) => (
    <div className="choice-grid">
      {others.map((o) => (
        <div
          className="choice"
          key={o.id}
          onClick={() => onPick(o.id)}
          aria-label={o.name}
          {...activatable(() => onPick(o.id))}
        >
          <span>{o.name}</span>
        </div>
      ))}
    </div>
  );

  // صدفة حِرجة
  if (player.card.type === "sudfa") {
    if (interaction !== "sudfaResult") {
      return (
        <div className="col" style={{ flex: 1 }}>
          {nameLine}
          <div className="card col">
            <div className="big">صدفة حِرجة</div>
            <div className="note">
              اختر لاعب من اللاعبين عشان تشوفون إذا واحد منكم عميل. انت واللي تختاره بس اللي تشوفون
              الشاشة.
            </div>
          </div>
          <ChooseGrid
            onPick={(id) => {
              dispatch({ kind: "setSudfa", playerId: player.id, chosenId: id });
              setInteraction("sudfaResult");
            }}
          />
        </div>
      );
    }
    const chosenId = player.card.chosenId!;
    const chosen = state.players.find((p) => p.id === chosenId) as Player;
    return (
      <div className="col" style={{ flex: 1 }}>
        {nameLine}
        <Scroll>
          <div className="note" style={{ textAlign: "center" }}>
            اعرضوا الجوال لـ {player.name} و {chosen.name} — شوفوها اثنينكم
          </div>
          <div className="big" style={{ textAlign: "center", fontSize: 26, marginTop: 8 }}>
            {sudfaResult(player.team, chosen.team)}
          </div>
        </Scroll>
        <NextBtn />
      </div>
    );
  }

  // اعتراف
  if (player.card.type === "eteraf") {
    if (interaction === null) {
      return (
        <div className="col" style={{ flex: 1 }}>
          {nameLine}
          <div className="card col">
            <div className="big">نقطة تفتيش</div>
            <div className="note">
              عند نقطة التفتيش لازم تكشف فريقك الحقيقي لواحد. اختر مين يفتّشك ومرّر له الجوال.
            </div>
          </div>
          <ChooseGrid
            onPick={(id) => {
              dispatch({ kind: "setEteraf", playerId: player.id, chosenId: id });
              setInteraction("eterafPass");
            }}
          />
        </div>
      );
    }
    const chosenName = nameOf(player.card.chosenId!);
    if (interaction === "eterafPass") {
      return (
        <PassGate
          name={chosenName}
          note={`${player.name} عند نقطة تفتيش — بيكشف لك فريقه الحقيقي.`}
          onReady={() => setInteraction("eterafReveal")}
        />
      );
    }
    return (
      <div className="col" style={{ flex: 1 }}>
        <div className="center muted">{player.name} فريقه الحقيقي:</div>
        <div className={`team-banner ${player.team === "loyalists" ? "loyal" : "agent"}`}>
          {TEAM_LABEL[player.team]}
        </div>
        <div className="card note center">
          يا {chosenName}، بلّغ الطاولة بفريق {player.name}… وانت بالخيار تصدق أو تكذب.
        </div>
        <NextBtn />
      </div>
    );
  }

  // برقية + صِيدَة/خصمين — unrolls as a scroll
  return (
    <div className="col" style={{ flex: 1 }}>
      {nameLine}
      <Scroll>{renderPrivateCard(player, nameOf)}</Scroll>
      <NextBtn />
    </div>
  );
}

/** An old scroll (parchment) that unrolls to reveal its content. */
function Scroll({ children }: { children: ReactNode }) {
  return (
    <div className="scroll">
      <div className="rod" />
      <div className="paper">{children}</div>
      <div className="rod" />
    </div>
  );
}

function Advice({ text }: { text: string }) {
  return (
    <div className="note" style={{ color: "var(--accent)" }}>
      نصيحة: {text}
    </div>
  );
}

function renderPrivateCard(player: Player, nameOf: (id: PlayerId) => string) {
  const c = player.card;
  switch (c.type) {
    case "khabar":
      return (
        <>
          <div className="big">خبر</div>
          <div className="note">
            جاك علم من مصدر موثوق — <b>{nameOf(c.aboutPlayerId)}</b> من <b>{TEAM_LABEL[c.aboutTeam]}</b>.
          </div>
        </>
      );
    case "shakhsana":
      return (
        <>
          <div className="big">شخصنة</div>
          <div className="note">
            هدفك الوحيد: ورّط <b>{nameOf(c.targetId)}</b> بأي طريقة. إذا انسجن هو، تفوز. إذا انسجن
            غيره، تخسر حتى لو فريقك فاز.
          </div>
          <Advice text={`قل إنه جاك خبر إن ${nameOf(c.targetId)} من العملاء.`} />
        </>
      );
    case "habib": // «غرام»
      return (
        <>
          <div className="big">غرام</div>
          <div className="note">
            فوز مشروط: وقعت في حب <b>{nameOf(c.belovedId)}</b> — ما تفوز إلا إذا هو فاز.
          </div>
          <Advice text={`افزع له وقل إن جاك خبر إن ${nameOf(c.belovedId)} من الجماعة.`} />
        </>
      );
    case "munqalib": // «خائن»
      return (
        <>
          <div className="big">خائن</div>
          <div className="note">
            جحدت {TEAM_LABEL[player.originalTeam]} وانضميت {TEAM_LABEL_LAM[c.flippedTo]} — تفوز إذا
            فاز فريقك الجديد.
          </div>
        </>
      );
    case "intihari":
      return (
        <>
          <div className="big">انتحاري</div>
          <div className="note">
            فوز مشروط: وصلك أمر من الرأس الكبير — ما تفوز إلا إذا انت انسجنت. ولو انسجنت، تحرق الجولة
            على الفريقين وتكسبها لحالك.
          </div>
          <Advice text="اتهم أكثر من شخص بدون أي دليل وخلّك شبهة." />
        </>
      );
    case "sayda":
      return (
        <>
          <div className="big">صِيدَة</div>
          <div className="note">
            صدت <b>{nameOf(c.pair[0])}</b> و <b>{nameOf(c.pair[1])}</b> واكتشفت إنهم في نفس الفريق —
            بس ما تدري أي فريق.
          </div>
        </>
      );
    case "khasmain":
      return (
        <>
          <div className="big">خصمين</div>
          <div className="note">
            <b>{nameOf(c.pair[0])}</b> و <b>{nameOf(c.pair[1])}</b> ضد بعض — بس ما تدري مين مع أي فريق.
          </div>
        </>
      );
    default:
      return null;
  }
}
