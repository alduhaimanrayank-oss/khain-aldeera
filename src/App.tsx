import { useReducer } from "react";
import { initialState, reducer } from "./game/gameReducer";
import { NamesScreen } from "./screens/NamesScreen";
import { TeamRevealScreen } from "./screens/TeamRevealScreen";
import { OperationsScreen } from "./screens/OperationsScreen";
import { DiscussionScreen } from "./screens/DiscussionScreen";
import { VotingScreen } from "./screens/VotingScreen";
import { ResultsScreen } from "./screens/ResultsScreen";
import { HoldButton } from "./screens/HoldButton";

export function App() {
  const [state, dispatch] = useReducer(reducer, undefined, initialState);

  // The titled alley artwork stays as the background through the whole game.
  return (
    <div className={`app menu-bg${state.phase === "names" ? "" : " ingame"}`}>
      <div className="appHeader" />

      {/* key by phase so each phase change replays the entrance animation */}
      <div className="phase" key={state.phase}>
        {state.phase === "names" && <NamesScreen dispatch={dispatch} />}
        {state.phase === "teamReveal" && <TeamRevealScreen state={state} dispatch={dispatch} />}
        {state.phase === "opsIntro" && (
          <div className="col" style={{ flex: 1, justifyContent: "center", textAlign: "center" }}>
            <div className="huge" style={{ color: "var(--sand)" }}>ندخل مرحلة العمليات</div>
            <div className="note">مرّروا الجوال بالدور — كل واحد ينفّذ عمليته بسرّية.</div>
            <div className="spacer" />
            <HoldButton onComplete={() => dispatch({ kind: "goOperations" })}>ابدأ</HoldButton>
          </div>
        )}
        {state.phase === "operations" && <OperationsScreen state={state} dispatch={dispatch} />}
        {state.phase === "discussion" && <DiscussionScreen state={state} dispatch={dispatch} />}
        {state.phase === "voting" && <VotingScreen state={state} dispatch={dispatch} />}
        {state.phase === "results" && <ResultsScreen state={state} dispatch={dispatch} />}
      </div>
    </div>
  );
}
