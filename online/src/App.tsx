import { useView, leave } from "./net";
import { Center, Dots, ClaimBar } from "./ui";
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
  const { view, connected, seated } = useView();
  useWakeLock(!!view);
  // the landing screen never waits for the connection (and a blip never wipes a half-typed name)
  if (!view) return seated ? <Returning /> : <Landing />;
  return (
    <>
      {/* mid-game connection drop: socket.io auto-reconnects + net.ts rejoins by
          saved identity — this just tells the player it's happening, not frozen */}
      {!connected && <div className="reconnect-banner">انقطع الاتصال، نحاول نرجّعك<Dots /></div>}
      {view.claims?.map((c) => <ClaimBar key={c.seat} {...c} />)}
      <Screen v={view} />
    </>
  );
}

// this phone has a seat in a room and is on its way back to it
function Returning() {
  return (
    <Center>
      <div className="op-title center anim-pop">نرجّعك لغرفتك<Dots /></div>
      <button className="btn link" onClick={leave}>ابدأ من جديد</button>
    </Center>
  );
}

// key by phase + round → each phase remounts, so its entrance animation plays every
// transition, and a re-deal never shows a new team on a screen left open from the last one
function Screen({ v }: { v: View }) {
  const key = v.phase + v.round;
  switch (v.phase) {
    case "lobby": return <Lobby key={key} v={v} />;
    case "assignments": return <Assignments key={key} v={v} />;
    case "opsIntro": return <OpsIntro key={key} v={v} />;
    case "operations": return <Operations key={key} v={v} />;
    case "discussion": return <Discussion key={key} v={v} />;
    case "voting": return <Voting key={key} v={v} />;
    case "results": return <Results key={key} v={v} />;
  }
}
