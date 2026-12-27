import { useView } from "./net";
import { Center, Dots } from "./ui";
import { useWakeLock } from "./device";
import { Landing } from "./screens/Landing";
import { Lobby } from "./screens/Lobby";
import { Assignments } from "./screens/Assignments";
import { OpsIntro } from "./screens/OpsIntro";
import { Operations } from "./screens/Operations";
import { Discussion } from "./screens/Discussion";
import { Voting } from "./screens/Voting";
import { Results } from "./screens/Results";
import type { View } from "../shared/protocol";

export function App() {
  const { view, connected } = useView();
  useWakeLock(!!view);
  if (!connected && !view) return <Center><div className="muted">…جاري الاتصال بالخادم</div></Center>;
  if (!view) return <Landing />;
  return (
    <>
      {/* mid-game connection drop: socket.io auto-reconnects + net.ts rejoins by
          saved identity — this just tells the player it's happening, not frozen */}
      {!connected && <div className="reconnect-banner">انقطع الاتصال، نحاول نرجّعك<Dots /></div>}
      <Screen v={view} />
    </>
  );
}

// key by phase → each phase remounts, so its entrance animation plays every transition
function Screen({ v }: { v: View }) {
  switch (v.phase) {
    case "lobby": return <Lobby key="lobby" v={v} />;
    case "assignments": return <Assignments key="assignments" v={v} />;
    case "opsIntro": return <OpsIntro key="opsIntro" v={v} />;
    case "operations": return <Operations key="operations" v={v} />;
    case "discussion": return <Discussion key="discussion" v={v} />;
    case "voting": return <Voting key="voting" v={v} />;
    case "results": return <Results key="results" v={v} />;
  }
}
