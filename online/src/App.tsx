import { useView } from "./net";
import { Center } from "./ui";
import { Landing } from "./screens/Landing";
import { Lobby } from "./screens/Lobby";
import { Assignments } from "./screens/Assignments";
import { OpsIntro } from "./screens/OpsIntro";
import { Operations } from "./screens/Operations";
import { Discussion } from "./screens/Discussion";
import { Voting } from "./screens/Voting";
import { Results } from "./screens/Results";

export function App() {
  const { view, connected } = useView();
  if (!connected && !view) return <Center><div className="muted">…جاري الاتصال بالخادم</div></Center>;
  if (!view) return <Landing />;
  // key by phase → each phase remounts, so its entrance animation plays every transition
  switch (view.phase) {
    case "lobby": return <Lobby key="lobby" v={view} />;
    case "assignments": return <Assignments key="assignments" v={view} />;
    case "opsIntro": return <OpsIntro key="opsIntro" v={view} />;
    case "operations": return <Operations key="operations" v={view} />;
    case "discussion": return <Discussion key="discussion" v={view} />;
    case "voting": return <Voting key="voting" v={view} />;
    case "results": return <Results key="results" v={view} />;
  }
}
