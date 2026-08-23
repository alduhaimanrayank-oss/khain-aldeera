import { GameState, PlayerId } from "../types";
import { dealRound, randomSeed } from "./distribution";
import { createRng } from "./rng";

export type Action =
  | { kind: "deal"; names: string[]; agentCount?: number }
  | { kind: "nextReveal" }
  | { kind: "goOperations" }
  | { kind: "nextOp" }
  | { kind: "setSudfa"; playerId: PlayerId; chosenId: PlayerId }
  | { kind: "setEteraf"; playerId: PlayerId; chosenId: PlayerId }
  | { kind: "goVoting" }
  | { kind: "castVote"; jailedId: PlayerId | null; voteCounts: Record<PlayerId, number> }
  | { kind: "playAgainSameNames" }
  | { kind: "newGame" };

export function initialState(): GameState {
  return { phase: "names", players: [], agentCount: 0, revealIndex: 0, jailedId: undefined };
}

function deal(names: string[], agentCount?: number): GameState {
  // BASE game (برقية = خبر tip + revealed ops); expansion cards are a later toggle
  const dealt = dealRound(names, createRng(randomSeed()), agentCount, "base");
  return {
    phase: "teamReveal",
    players: dealt.players,
    agentCount: dealt.agentCount,
    revealIndex: 0,
    jailedId: undefined,
  };
}

export function reducer(state: GameState, action: Action): GameState {
  switch (action.kind) {
    case "deal":
      return deal(action.names, action.agentCount);

    case "nextReveal": {
      const last = state.revealIndex >= state.players.length - 1;
      return last
        ? { ...state, phase: "opsIntro" }
        : { ...state, revealIndex: state.revealIndex + 1 };
    }

    case "goOperations":
      return { ...state, phase: "operations", revealIndex: 0 };

    case "nextOp": {
      const last = state.revealIndex >= state.players.length - 1;
      return last
        ? { ...state, phase: "discussion" }
        : { ...state, revealIndex: state.revealIndex + 1 };
    }

    case "setSudfa":
      return {
        ...state,
        players: state.players.map((p) =>
          p.id === action.playerId && p.card.type === "sudfa"
            ? { ...p, card: { ...p.card, chosenId: action.chosenId } }
            : p,
        ),
      };

    case "setEteraf":
      return {
        ...state,
        players: state.players.map((p) =>
          p.id === action.playerId && p.card.type === "eteraf"
            ? { ...p, card: { ...p.card, chosenId: action.chosenId } }
            : p,
        ),
      };

    case "goVoting":
      return { ...state, phase: "voting" };

    case "castVote":
      return {
        ...state,
        phase: "results",
        jailedId: action.jailedId,
        voteCounts: action.voteCounts,
      };

    case "playAgainSameNames":
      // keep the same number of عملاء the host chose for this game
      return deal(state.players.map((p) => p.name), state.agentCount);

    case "newGame":
      return initialState();
  }
}
