# خائن الديرة — Single-File Master Spec & Reference

> **What this file is:** the ONE self-contained source of truth for the game. Hand it to any
> AI/developer and instruct **"build this as a website"** or **"build this as an App Store / Play Store
> app"** — everything needed is inside: design, rules, balance/probabilities, validation, game flow,
> win logic, reference pseudocode, and the full reference implementation.
>
> This file supersedes any earlier scattered files. If the live code and this file ever disagree,
> **this file wins** — regenerate the code from it.

---

## 0. Decisions log (read first)

These were confirmed during design. Anything marked **(ASSUMPTION)** can be flipped if wrong.

- Agents ≈ one-third (round-to-nearest): 5→2, 6→2, 7→2, 8→3, 9→3, 10→3.
- Card type is **independent of team** (fair random; agents are no likelier to hold any card).
- **No card repeats in a round EXCEPT برقية; and the only برقية that repeats is خبر.** Concretely:
  each of the 4 revealed types (صِيدَة/خصمين/صدفة حِرجة/اعتراف) ≤1; each special telegram
  (شخصنة/غرام/خائن/انتحاري) ≤1; **خبر** is unlimited (the filler برقية).
- Telegram subtype weights (decide WHICH special appears when telegrams are few): خبر 35 · شخصنة 21.5 ·
  غرام 21.5 · خائن 12 · انتحاري 10.
- **scapegoat = انتحاري (confirmed).** The انتحاري wins by getting *himself* jailed — i.e. he willingly
  takes the blame. **It is a SPOILER:** when the انتحاري is the jailed player, NO team wins the round
  (`winningTeam = "none"`). Only the انتحاري wins — plus any conditional card whose own condition is
  met (a حبيب in love with him, or a شخصنة that targeted him). Every ordinary/team player loses.
- **المنقلب reveal sequencing:** a player first sees their **original** team in كشف الفرق, then the
  **المنقلب** card in العمليات is the moment they *experience* the flip. Win logic and info-cards use
  the **effective** (post-flip) team.
- **Blank/whitespace-only names are invalid** — the game cannot start unless every name slot is filled.
- Voting is **secret pass-and-play**; results show an **anonymous tally** (counts only).
- Tie vote → no one jailed → العملاء win.
- **العملاء know each other:** in كشف الفرق an agent additionally sees the list of fellow (original)
  agents («العملاء اللي معك …»). Loyalists do **not** see teammates. (Based on `originalTeam`, so a
  flipped خائن's betrayal stays hidden.)
- **A خائن (sleeper) never learns his NEW teammates** (confirmed). When he flips he's on his own: the
  teammate list is shown once in كشف الفرق from `originalTeam`, and the operations flip reveal does not
  show a new-team roster. So a loyalist→agent خائن doesn't know the other agents, and they don't know him.
- **Operations is two-tap:** each player first sees a **cover** with the card TYPE and a one-line «what
  it does» (telegrams show «برقية» + «جتك برقية من الراس الكبير» without leaking the subtype), then taps
  «افتح البطاقة» to see the private content.

---

## 1. Overview

**خائن الديرة** ("Traitor of the Town") — a **pass-and-play, single-device** social-deduction party
game. Mobile-first, **Arabic RTL, Saudi-dialect** copy. Players: **5–10**. One phone is passed by turn.

- **No elimination.** Each round exactly **one player is jailed** by majority vote; their hidden
  affiliation is revealed and decides the winners.
- **Two hidden teams:** **الجماعة** (loyalists) and **العملاء** (agents / traitors).
- **الجماعة win** if an agent is jailed. **العملاء win** if an innocent (loyalist) is jailed.
  **Tie → no one jailed → العملاء win.**
- Every player has exactly **one card** and **one goal**.

---

## 2. Rules (authoritative)

### 2.1 Teams & win
- Agent count per player count: 5→2, 6→2, 7→2, 8→3, 9→3, 10→3 (`round(n/3)`).
- الجماعة win when an **agent** is jailed; العملاء win when a **loyalist** is jailed; tie → العملاء.

### 2.2 The one-goal rule
- **Ordinary players** (including **المنقلب** with his new team) win by **their team's** condition.
- Holders of a **conditional-win card** are measured **ONLY by that card** (team irrelevant):
  **شخصنة**, **حبيب**, **انتحاري**.

### 2.3 Cards (each player gets exactly one)
From the table's view a card is one of 5 kinds: **برقية, صِيدَة, خصمين, صدفة حِرجة, نقطة تفتيش**.

> **UI terminology:** the player-facing word for a card is **«عملية»** (operation), not «بطاقة» —
> e.g. «عمليتك», «افتح العملية», «عمليات الطاولة». Internal code keeps the `card` model name.

**A) برقية / Telegrams (sealed — table knows neither type nor content):**
| Subtype | Arabic | Effect | Cap/round |
|---|---|---|---|
| khabar | خبر | TRUE info: learn the real team of one other player. Keeps team goal. | **uncapped** (filler) |
| shakhsana | شخصنة | Conditional: win iff your **system-random target** is jailed. | **≤1** |
| habib | **غرام** | Conditional (infatuation): win iff your **system-random beloved** wins (any team). | **≤1** |
| munqalib | **خائن** | Sleeper agent: flips your affiliation; you become an **ordinary** player of the new team. | **≤1** |
| intihari | انتحاري | Scapegoat/**spoiler**: win iff **YOU** are the jailed one; jailing him → no team wins (`winningTeam="none"`). | **≤1** |

> Display-name note: internal ids `habib`/`munqalib` are kept stable, but the player-facing names are
> **«غرام»** and **«خائن»**. Every telegram opens with the flavor line **«جتك برقية من الراس الكبير»**.
> Final Saudi-dialect copy for each card is in §9.7.
> **No-duplicate rule:** خبر is the ONLY card that can repeat in a round; every other card (the 4 below
> and شخصنة/غرام/خائن/انتحاري) appears **at most once**.

**B) Revealed-type (table knows the TYPE, not the content). Each appears at most once per round:**
| Type | Arabic | Effect |
|---|---|---|
| sayda | صِيدَة | Privately learn two **other** players share a team (true, but not which team). |
| khasmain | خصمين | Privately learn two players are on **opposite** teams (true, but not which is which). |
| sudfa | صدفة حِرجة | Pick a player on-device; **both** privately see a two-way result. |
| eteraf | نقطة تفتيش | Pick someone; device shows them your real team; they relay it verbally and **may lie**. |

**صدفة حِرجة result** (middle case hides "which"):
both loyalists → «اثنينكم جماعة» · both agents → «اثنينكم عملاء» · mixed → «واحد منكم عميل».

### 2.4 Choice rules
- **شخصنة / حبيب** targets are **system-random**.
- **صدفة حِرجة / اعتراف** — the holder **chooses** the other player **on-device during العمليات**;
  for اعتراف the phone is handed to the chosen player to view, then passed on.

### 2.5 خائن (المنقلب) reveal sequencing (important UX)
The data model stores both `originalTeam` (pre-flip) and `team` (effective, post-flip).
- **كشف الفرق** shows each player their **original** team (so a sleeper sees e.g. «الجماعة»).
- **العمليات** the **خائن** card is the *reveal*: «جحدت [الفريق الأصلي] وانضميت [لـالفريق الجديد] — تفوز إذا فاز فريقك الجديد».
- All **info-cards (خبر/صِيدَة/خصمين)** and **win computation** use the **effective** team, so
  information stays true and the sleeper actually plays for the new side.

### 2.6 Validation
- Player count 5–10. **No blank/whitespace-only names** — cannot start until every slot is filled.

---

## 3. Parameters & probabilities

- **Revealed count:** `revealedCount = clamp(round(n×frac), 2, min(4, n−1))`, `frac ∈ [0.55,0.75]`.
  Capped at 4 because only 4 distinct revealed types exist and **none may repeat**; the remaining
  `n − revealedCount` cards are برقيات. (For large n برقيات become the majority — that's fine, برقية is
  the repeatable filler.)
- **Revealed cards** are drawn **without replacement** (distinct) from the 4 types.
- **Telegram subtypes:** weighted draw (خبر 35 · شخصنة 21.5 · غرام 21.5 · خائن 12 · انتحاري 10), but each
  of شخصنة/غرام/خائن/انتحاري is **capped at 1** (a duplicate is re-rolled). **خبر is uncapped** and fills
  the rest, so it's the only card that can repeat in a round.

---

## 4. Phases / UI flow

1. **الأسماء (main menu)** — Najdi-alley background, big «خائن الديرة» logo title. Three steps in the one
   component: (a) **intro** — background only + a solid **«ابدأ»**; (b) **slots** — player slots (5 by
   default, centered) + «+ أضف لاعب» up to 10 + **«ابدأ»** enabled only when **≥5** filled; (c) **explain**
   — the briefing «جانا بلاغ إن بينكم خونة… {agents} من أصل {n} عملاء…» with the **two team emblems**
   (الجماعة shield / العملاء mask) at the bottom and a final **«ابدأ»** that deals the round.
1b. **opsIntro** — after team reveal finishes, a transition screen «ندخل مرحلة العمليات» + «ابدأ».
2. **كشف الفرق** — pass-and-play (no «لاعب X من Y» header); each player privately sees ONLY their
   **original** team. Agents also see «العملاء اللي معك …» (fellow original agents); loyalists don't.
3. **العمليات** — pass-and-play, **two-tap**: (a) a **cover** shows the card TYPE + a one-line «what it
   does» (telegrams show «برقية» + «جتك برقية من الراس الكبير»), then (b) «افتح البطاقة» reveals the
   private content and runs the operation (a sleeper *discovers* the flip here).
4. **المجلس المفتوح** (phase key `discussion`) — board shows each player's PUBLIC card kind (telegrams all show «برقية»).
5. **التصويت** — secret pass-and-play; each privately votes whom to jail (self-vote allowed); strict
   plurality decides; tie at top → no one jailed.
6. **النتائج** — jailed player + affiliation, winning team, anonymous vote tally, then **winners
   («الفايزين») on top and losers («الخسرانين») below** — name only, with a «why» reason shown **only
   for conditional-win holders**.

A "pass the phone to X" gate precedes each private screen.

---

## 5. Win computation

`winningTeamFor`: tie/`null` → agents; jailed agent → loyalists; jailed loyalist → agents.

**انتحاري spoiler:** if the jailed player holds انتحاري, `computeResults` overrides `winningTeam` to
`"none"` — no team wins. Ordinary players all lose (`team == "none"` is always false); conditional
cards still resolve by their own condition.

`computeResults` order (matters):
1. **شخصنة** — win iff `jailed != null && target == jailed`.
2. **انتحاري** — win iff `jailed != null && self == jailed`.
3. **Ordinary/team** (khabar, munqalib, sayda, khasmain, sudfa, eteraf) — win iff `team == winningTeam`
   (effective, post-flip team; always loses in a spoiler round since `winningTeam == "none"`).
4. **حبيب** LAST — win == beloved's win (iterative; pure love-cycle → beloved's team outcome).

---

## 6. Implementation quirks (code-accurate notes)

1. **No card repeats except خبر.** The 4 revealed types are drawn distinct; شخصنة/غرام/خائن/انتحاري are
   each capped at 1 (re-roll on duplicate); خبر is the uncapped filler برقية. `revealedCount` is capped at 4.
2. **Self-voting allowed** (voting grid includes the voter, labeled «أنا»).
3. **A tie makes شخصنة AND انتحاري lose** (`jailed == null` forces their flag false). On a tie only
   ordinary العملاء (and حبيب whose beloved is an agent) win.
4. **خصمين may include the holder** if a team has only the holder after a flip (prefers two OTHERS first).
5. **حبيب is never judged by team** in pass 1; even a love-cycle uses the beloved's team outcome.
6. **`agentCount` is the ORIGINAL count**; `player.team` is effective, so post-flip the count of
   `team=="agents"` can differ from `agentCount`.
7. **كشف الفرق shows `originalTeam`; everything else uses effective `team`.**

---

## 7. Pseudocode (reference)

```
CONSTANTS
  MIN=5, MAX=10
  TELEGRAM_WEIGHTS = khabar35, shakhsana21.5, habib21.5, munqalib12, intihari10
  CAPPED_ONCE = [munqalib, intihari, habib, shakhsana]   # ≤1 each; only خبر repeats
  REVEALED = [sayda, khasmain, sudfa, eteraf]
  agentCountFor(n) = round(n/3)
  opposite(t) = (t=="agents") ? "loyalists" : "agents"

DEAL ROUND (names):
  n=len(names); require 5<=n<=10 and no blank names
  teams = shuffle([agents×round(n/3)] ++ [loyalists×(n-round(n/3))])
  r = clamp(round(n*(0.55+rand*0.20)), 2, min(4, n-1))   # revealed capped at 4 (no dup types)
  telegrams = buildTelegramTypes(n-r)         # weighted, every subtype ≤1 except خبر
  revealed  = first r of shuffle(REVEALED)    # distinct, no duplicates
  types = shuffle(telegrams ++ revealed)
  effective[i] = (types[i]=="munqalib") ? opposite(teams[i]) : teams[i]   # flip BEFORE info cards
  player[i] = { originalTeam:teams[i], team:effective[i], card:buildCard(types[i], effective) }

buildTelegramTypes(count):
  out=[]; usedCap={}
  repeat count times:
     do  t = pickWeighted(TELEGRAM_WEIGHTS)
     while t in CAPPED_ONCE and t in usedCap         # re-roll duplicates of capped
     if t in CAPPED_ONCE: usedCap.add(t)
     out.push(t)
  return out

buildCard(type, self, effTeam):
  others = ids != self
  khabar    -> {aboutPlayerId:x=pick(others), aboutTeam:effTeam[x]}     # TRUE
  shakhsana -> {targetId: pick(others)}
  habib     -> {belovedId: pick(others)}
  munqalib  -> {flippedTo: effTeam[self]}
  intihari  -> {}
  sayda     -> team with >=2 others; pair=two of them; {pair, sharedTeam}
  khasmain  -> {pair:[preferOther(agents), preferOther(loyalists)]}     # may include self if forced
  sudfa/eteraf -> {chosenId:null}                                       # chosen on-device

PHASES: names -> teamReveal(show ORIGINAL team) -> operations -> discussion -> voting -> results

VOTING: votes{voter->target}; counts[target]++; leaders=max; jailed = (len(leaders)==1)?leaders[0]:null

WIN:
  spoiled     = jailed!=null && jailed.card.type==intihari        # انتحاري jailed -> spoiler
  winningTeam = spoiled ? "none"
                : jailed==null ? agents : (jailed.team==agents ? loyalists : agents)
  shakhsana win = jailed!=null && target==jailed
  intihari  win = jailed!=null && self==jailed
  ordinary  win = team==winningTeam            # effective team
  habib     win = beloved's win                # resolved last; cycle -> beloved.team==winningTeam
```

---

## 8. Build targets

This spec is platform-agnostic. The **engine** (Section 9) is pure TS/JS and reusable as-is.

### 8.1 As a website (fastest)
- Implement the UI in **React + TypeScript + Vite** (reference screens in Section 9), or any web stack.
- `npm run build` → static `dist/` → host free on **Netlify / Vercel / Cloudflare Pages / GitHub Pages**.
- Add a **web manifest + service worker (PWA)** so users can "Add to Home Screen" and play offline —
  the game is 100% local, so a PWA works fully offline. This is the cheapest "feels like an app" path.

### 8.2 As an App Store / Play Store app
- Wrap the web build with **Capacitor** (`@capacitor/ios`, `@capacitor/android`): the same code becomes
  a native shell.
- **iOS:** requires a **Mac + Xcode + Apple Developer Program ($99/yr)** + App Review (days).
- **Android:** requires a **Google Play Developer account ($25 one-time)** + review; or sideload an APK.
- For a native-feel rewrite, reimplement the **screens** from Sections 2/4 using **SwiftUI** (iOS) or
  **Jetpack Compose** (Android), keeping the **engine** logic identical to Section 9.

### 8.3 As a single offline file
- A dependency-free single `index.html` (vanilla JS port of the engine + same CSS) runs by opening it,
  works offline, and can be hosted as a website or wrapped as an app. (Equivalent to the React build.)

---

## 9. Reference implementation (TypeScript engine + React screens)

> Pure engine first (framework-agnostic), then the React UI. All copy is Saudi dialect.

### 9.1 `types.ts`
```ts
export type PlayerId = string;
export type Team = "loyalists" | "agents"; // الجماعة | العملاء

export type TelegramCardType = "khabar" | "shakhsana" | "habib" | "munqalib" | "intihari";
export type RevealedCardType = "sayda" | "khasmain" | "sudfa" | "eteraf";
export type CardType = TelegramCardType | RevealedCardType;
export type PublicCardKind = "telegram" | RevealedCardType;

export const TELEGRAM_TYPES: TelegramCardType[] = ["khabar","shakhsana","habib","munqalib","intihari"];
export const REVEALED_TYPES: RevealedCardType[] = ["sayda","khasmain","sudfa","eteraf"];
export const CONDITIONAL_WIN_TYPES: CardType[] = ["shakhsana","habib","intihari"];

export function isTelegram(t: CardType): t is TelegramCardType { return (TELEGRAM_TYPES as CardType[]).includes(t); }
export function isRevealed(t: CardType): t is RevealedCardType { return (REVEALED_TYPES as CardType[]).includes(t); }
export function isConditionalWin(t: CardType): boolean { return CONDITIONAL_WIN_TYPES.includes(t); }
export function publicKind(t: CardType): PublicCardKind { return isTelegram(t) ? "telegram" : t; }

export interface KhabarCard { type:"khabar"; aboutPlayerId:PlayerId; aboutTeam:Team; }
export interface ShakhsanaCard { type:"shakhsana"; targetId:PlayerId; }
export interface HabibCard { type:"habib"; belovedId:PlayerId; }
export interface MunqalibCard { type:"munqalib"; flippedTo:Team; }
export interface IntihariCard { type:"intihari"; }
export interface SaydaCard { type:"sayda"; pair:[PlayerId,PlayerId]; sharedTeam:Team; }
export interface KhasmainCard { type:"khasmain"; pair:[PlayerId,PlayerId]; }
export interface SudfaCard { type:"sudfa"; chosenId:PlayerId|null; }
export interface EterafCard { type:"eteraf"; chosenId:PlayerId|null; }
export type Card = KhabarCard|ShakhsanaCard|HabibCard|MunqalibCard|IntihariCard|SaydaCard|KhasmainCard|SudfaCard|EterafCard;

export interface Player { id:PlayerId; name:string; team:Team; originalTeam:Team; card:Card; }
export type Phase = "names"|"teamReveal"|"operations"|"discussion"|"voting"|"results";
export interface GameState { phase:Phase; players:Player[]; agentCount:number; revealIndex:number; jailedId:PlayerId|null|undefined; voteCounts?:Record<PlayerId,number>; }

export type WinningTeam = Team;
export interface PlayerResult { playerId:PlayerId; won:boolean; reason:string; }
export interface RoundResult { jailedId:PlayerId|null; winningTeam:WinningTeam|"none"; results:PlayerResult[]; } // "none" = انتحاري spoiler
```

### 9.2 `rng.ts`
```ts
export type Rng = () => number;
export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => { a|=0; a=(a+0x6d2b79f5)|0; let t=Math.imul(a^(a>>>15),1|a); t=(t+Math.imul(t^(t>>>7),61|t))^t; return ((t^(t>>>14))>>>0)/4294967296; };
}
export function randInt(rng: Rng, m: number){ return Math.floor(rng()*m); }
export function shuffle<T>(arr: readonly T[], rng: Rng): T[] { const o=arr.slice(); for(let i=o.length-1;i>0;i--){const j=randInt(rng,i+1);[o[i],o[j]]=[o[j],o[i]];} return o; }
export function pick<T>(arr: readonly T[], rng: Rng): T { return arr[randInt(rng,arr.length)]; }
export function pickWeighted<T>(entries: readonly [T,number][], rng: Rng): T { const tot=entries.reduce((s,[,w])=>s+w,0); let r=rng()*tot; for(const [v,w] of entries){ r-=w; if(r<0) return v; } return entries[entries.length-1][0]; }
export function clamp(n:number,lo:number,hi:number){ return Math.max(lo,Math.min(hi,n)); }
```

### 9.3 `distribution.ts`  (includes the per-round caps)
```ts
import { Card, CardType, Player, RevealedCardType, REVEALED_TYPES, Team, TelegramCardType } from "./types";
import { Rng, clamp, pick, pickWeighted, shuffle } from "./rng";

export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 10;
export function agentCountFor(n: number){ return Math.round(n/3); }

// خبر 35 · شخصنة 21.5 · حبيب 21.5 · المنقلب 12 · انتحاري 10
const TELEGRAM_WEIGHTS: [TelegramCardType, number][] = [
  ["khabar",35],["shakhsana",21.5],["habib",21.5],["munqalib",12],["intihari",10],
];
// No card repeats except برقية; the only برقية that repeats is خبر (so every telegram subtype
// is capped at 1 except خبر).
const CAPPED_ONCE: TelegramCardType[] = ["munqalib","intihari","habib","shakhsana"];
const opposite = (t: Team): Team => (t==="agents" ? "loyalists" : "agents");

// Only 4 distinct revealed types exist and none may repeat → cap at 4.
function revealedCount(n: number, rng: Rng){ const f=0.55+rng()*0.2; return clamp(Math.round(n*f), 2, Math.min(4, n-1)); }

function buildTelegramTypes(count: number, rng: Rng): TelegramCardType[] {
  const out: TelegramCardType[] = [];
  const usedCap = new Set<TelegramCardType>();
  for (let i=0;i<count;i++){
    let t: TelegramCardType;
    do { t = pickWeighted(TELEGRAM_WEIGHTS, rng); } while (CAPPED_ONCE.includes(t) && usedCap.has(t));
    if (CAPPED_ONCE.includes(t)) usedCap.add(t);
    out.push(t);
  }
  return out;
}
// distinct revealed types (no duplicates)
function buildRevealedTypes(count: number, rng: Rng): RevealedCardType[] {
  return shuffle(REVEALED_TYPES, rng).slice(0, count);
}
export function dealCardTypes(n: number, rng: Rng): CardType[] {
  const r=revealedCount(n,rng); const t=n-r;
  return shuffle([...buildTelegramTypes(t,rng), ...buildRevealedTypes(r,rng)], rng);
}

interface Skeleton { id:string; name:string; team:Team; }
const otherIds = (players: Skeleton[], self: string) => players.filter(p=>p.id!==self).map(p=>p.id);

function buildCard(type: CardType, selfId: string, players: Skeleton[], teamOf: Map<string,Team>, rng: Rng): Card {
  const others = otherIds(players, selfId);
  switch(type){
    case "khabar": { const a=pick(others,rng); return { type, aboutPlayerId:a, aboutTeam:teamOf.get(a)! }; }
    case "shakhsana": return { type, targetId:pick(others,rng) };
    case "habib": return { type, belovedId:pick(others,rng) };
    case "munqalib": return { type, flippedTo:teamOf.get(selfId)! };
    case "intihari": return { type };
    case "sayda": {
      const byTeam: Record<Team,string[]> = { loyalists:[], agents:[] };
      for(const id of others) byTeam[teamOf.get(id)!].push(id);
      const cand = (["agents","loyalists"] as Team[]).filter(t=>byTeam[t].length>=2);
      const team = pick(cand,rng); const sh = shuffle(byTeam[team],rng);
      return { type, pair:[sh[0],sh[1]], sharedTeam:team };
    }
    case "khasmain": {
      const all = players.map(p=>p.id);
      const bt = (t: Team) => all.filter(id=>teamOf.get(id)===t);
      const po = (ids: string[]) => { const o=ids.filter(id=>id!==selfId); return pick(o.length?o:ids, rng); };
      return { type, pair:[po(bt("agents")), po(bt("loyalists"))] };
    }
    case "sudfa": return { type, chosenId:null };
    case "eteraf": return { type, chosenId:null };
  }
}

export interface DealResult { players: Player[]; agentCount: number; }
export function dealRound(names: string[], rng: Rng): DealResult {
  const n = names.length;
  if (n<MIN_PLAYERS || n>MAX_PLAYERS) throw new Error(`عدد اللاعبين لازم بين ${MIN_PLAYERS} و ${MAX_PLAYERS}`);
  const agentCount = agentCountFor(n);
  const pool: Team[] = [...Array<Team>(agentCount).fill("agents"), ...Array<Team>(n-agentCount).fill("loyalists")];
  const teams = shuffle(pool, rng);
  const skeletons: Skeleton[] = names.map((name,i)=>({ id:`p${i}`, name, team:teams[i] }));
  const cardTypes = dealCardTypes(n, rng);
  const effective = new Map<string,Team>();
  skeletons.forEach((s,i)=>{ effective.set(s.id, cardTypes[i]==="munqalib" ? opposite(s.team) : s.team); });
  const effSkeletons = skeletons.map(s=>({ ...s, team:effective.get(s.id)! }));
  const players: Player[] = skeletons.map((s,i)=>({
    id:s.id, name:s.name, team:effective.get(s.id)!, originalTeam:s.team,
    card: buildCard(cardTypes[i], s.id, effSkeletons, effective, rng),
  }));
  return { players, agentCount };
}
export function randomSeed(){ return (Math.random()*2**32)>>>0; }
```

### 9.4 `winComputation.ts`
```ts
import { Player, PlayerId, PlayerResult, RoundResult, Team, WinningTeam } from "./types";
const TEAM_AR: Record<Team,string> = { loyalists:"الجماعة", agents:"العملاء" };

export function winningTeamFor(players: Player[], jailedId: PlayerId|null): WinningTeam {
  if (jailedId==null) return "agents";
  const j = players.find(p=>p.id===jailedId); if(!j) return "agents";
  return j.team==="agents" ? "loyalists" : "agents";
}
export function computeResults(players: Player[], jailedId: PlayerId|null): RoundResult {
  const jailed = jailedId==null ? null : players.find(p=>p.id===jailedId) ?? null;
  const spoiled = jailed!=null && jailed.card.type==="intihari";            // انتحاري spoiler
  const winningTeam: WinningTeam|"none" = spoiled ? "none" : winningTeamFor(players, jailedId);
  const nameOf = new Map(players.map(p=>[p.id,p.name]));
  const won = new Map<PlayerId,boolean>(); const reason = new Map<PlayerId,string>();
  const ord = (p: Player, w: boolean) => { if(spoiled) return "خسرت: الانتحاري حرق الجولة على الكل"; const t=TEAM_AR[p.team]; const f=p.card.type==="munqalib"?`خنت فريقك وصرت مع ${t} — `:""; return f+(w?`ربحت مع ${t}`:`خسرت مع ${t}`); };
  for (const p of players){ const c=p.card;
    if (c.type==="shakhsana"){ const w=jailedId!=null&&c.targetId===jailedId; won.set(p.id,w); reason.set(p.id, w?`ربحت: هدفك (${nameOf.get(c.targetId)}) انسجن`:`خسرت: هدفك (${nameOf.get(c.targetId)}) ما انسجن`); }
    else if (c.type==="intihari"){ const w=jailedId!=null&&p.id===jailedId; won.set(p.id,w); reason.set(p.id, w?"ربحت: انت اللي انسجنت":"خسرت: ما انسجنت"); }
    else if (c.type==="habib"){ /* pass 2 */ }
    else { const w=p.team===winningTeam; won.set(p.id,w); reason.set(p.id, ord(p,w)); }
  }
  const habibs = players.filter(p=>p.card.type==="habib");
  let prog=true; while(prog){ prog=false; for(const h of habibs){ if(won.has(h.id))continue; const b=(h.card as {belovedId:PlayerId}).belovedId; if(won.has(b)){ const w=won.get(b)!; won.set(h.id,w); reason.set(h.id, w?`ربحت: حبيبك (${nameOf.get(b)}) ربح`:`خسرت: حبيبك (${nameOf.get(b)}) خسر`); prog=true; } } }
  for (const h of habibs){ if(won.has(h.id))continue; const b=(h.card as {belovedId:PlayerId}).belovedId; const bel=players.find(p=>p.id===b)!; const w=bel.team===winningTeam; won.set(h.id,w); reason.set(h.id, w?`ربحت: حبيبك (${nameOf.get(b)}) ربح`:`خسرت: حبيبك (${nameOf.get(b)}) خسر`); }
  return { jailedId, winningTeam, results: players.map(p=>({ playerId:p.id, won:won.get(p.id)!, reason:reason.get(p.id)! })) };
}
```

### 9.5 `labels.ts`
```ts
import { CardType, PublicCardKind, Team } from "./types";
export const TEAM_LABEL: Record<Team,string> = { loyalists:"الجماعة", agents:"العملاء" };
export const TEAM_LABEL_LAM: Record<Team,string> = { loyalists:"للجماعة", agents:"للعملاء" }; // لـ + ال → لل
export const TEAM_GOAL: Record<Team,string> = { loyalists:"تبون تسجنون عميل", agents:"تبون ينسجن بريء" };
// internal ids stable; display: habib→«غرام», munqalib→«خائن»
export const CARD_LABEL: Record<CardType,string> = { khabar:"خبر", shakhsana:"شخصنة", habib:"غرام", munqalib:"خائن", intihari:"انتحاري", sayda:"صِيدَة", khasmain:"خصمين", sudfa:"صدفة حِرجة", eteraf:"نقطة تفتيش" };
export const PUBLIC_LABEL: Record<PublicCardKind,string> = { telegram:"برقية", sayda:"صِيدَة", khasmain:"خصمين", sudfa:"صدفة حِرجة", eteraf:"نقطة تفتيش" };
export function sudfaResult(a: Team, b: Team){ if(a==="loyalists"&&b==="loyalists")return"اثنينكم جماعة"; if(a==="agents"&&b==="agents")return"اثنينكم عملاء"; return"واحد منكم عميل"; }
```

### 9.6 `gameReducer.ts`
```ts
import { GameState, PlayerId } from "./types";
import { dealRound, randomSeed } from "./distribution";
import { createRng } from "./rng";
export type Action =
  | { kind:"deal"; names:string[] }
  | { kind:"nextReveal" } | { kind:"nextOp" }
  | { kind:"setSudfa"; playerId:PlayerId; chosenId:PlayerId }
  | { kind:"setEteraf"; playerId:PlayerId; chosenId:PlayerId }
  | { kind:"goVoting" }
  | { kind:"castVote"; jailedId:PlayerId|null; voteCounts:Record<PlayerId,number> }
  | { kind:"playAgainSameNames" } | { kind:"newGame" };
export function initialState(): GameState { return { phase:"names", players:[], agentCount:0, revealIndex:0, jailedId:undefined }; }
function deal(names: string[]): GameState { const { players, agentCount } = dealRound(names, createRng(randomSeed())); return { phase:"teamReveal", players, agentCount, revealIndex:0, jailedId:undefined }; }
export function reducer(state: GameState, action: Action): GameState {
  switch(action.kind){
    case "deal": return deal(action.names);
    case "nextReveal": { const last=state.revealIndex>=state.players.length-1; return last?{...state,phase:"operations",revealIndex:0}:{...state,revealIndex:state.revealIndex+1}; }
    case "nextOp": { const last=state.revealIndex>=state.players.length-1; return last?{...state,phase:"discussion"}:{...state,revealIndex:state.revealIndex+1}; }
    case "setSudfa": return { ...state, players: state.players.map(p=> p.id===action.playerId&&p.card.type==="sudfa"?{...p,card:{...p.card,chosenId:action.chosenId}}:p) };
    case "setEteraf": return { ...state, players: state.players.map(p=> p.id===action.playerId&&p.card.type==="eteraf"?{...p,card:{...p.card,chosenId:action.chosenId}}:p) };
    case "goVoting": return { ...state, phase:"voting" };
    case "castVote": return { ...state, phase:"results", jailedId:action.jailedId, voteCounts:action.voteCounts };
    case "playAgainSameNames": return deal(state.players.map(p=>p.name));
    case "newGame": return initialState();
  }
}
```

### 9.7 React screens (web UI)

**`App.tsx`** — phase router (title + screen by `state.phase`). Renders `NamesScreen`,
`TeamRevealScreen`, `OperationsScreen`, `DiscussionScreen`, `VotingScreen`, `ResultsScreen`.

**`PassGate.tsx`** — "مرّروا الجوال إلى {name}" + button "أنا {name} — جاهز" → `onReady`.

**`NamesScreen.tsx`** — the main menu: numbered name rows (start with 5) + a single full-width
«+ أضف لاعب» button that appends an empty row (up to MAX) + start. **No heading, no subtitle, no blank
names** (empty rows get a red border; start disabled until all filled, 5–10):
```tsx
const trimmed = names.map(n => n.trim());
const canStart = names.length >= MIN_PLAYERS && names.length <= MAX_PLAYERS && trimmed.every(n => n !== "");
// addRow: setNames([...names, ""]);   removeName(i): filter out i (only when length > MIN)
// onClick start: dispatch({ kind:"deal", names: trimmed });
// helper line: "لازم تعبّي كل الأسماء — ما يصير اسم فاضي".
```

**`TeamRevealScreen.tsx`** — pass-and-play; shows the player's **original** team, and for agents the
list of fellow agents:
```tsx
const team = player.originalTeam;             // show ORIGINAL team; flip is revealed later in العمليات
const loyal = team === "loyalists";
// banner: TEAM_LABEL[team]; goal: TEAM_GOAL[team];
// hint: loyal ? "تربح إذا انسجن عميل. خلّك حذر — لا تنفضح." : "تربح إذا انسجن بريء. موّه على الجماعة."
const fellowAgents = state.players
  .filter(p => p.id !== player.id && p.originalTeam === "agents").map(p => p.name);
// if (!loyal) show a card: «العملاء اللي معك» → fellowAgents.join("، ")  (loyalists see nothing here)
// button: isLast ? "خلّصنا — للعمليات" : "خلّصت، مرّر للتالي" → dispatch nextReveal.
```

**`OperationsScreen.tsx`** — pass-and-play, **two-tap** (cover → open). After the pass-gate, a **cover**
shows the card TYPE (telegrams → «برقية», revealed → its name) + a one-line «what it does»
(`REVEALED_BRIEF` for revealed; «جتك برقية من الراس الكبير» for telegrams) and a «افتح العملية» button.
Opening reveals the private content **on an old parchment scroll that unrolls** (`.scroll` = two wooden
`.rod`s + a `.paper` with the `@keyframes unroll` animation): the subtype heading + body (+ «نصيحة» for
conditional cards). The same scroll wraps the صدفة حِرجة result. The
**خائن** card is the flip reveal: «جحدت {originalTeam} وانضميت {LAM(flippedTo)} — تفوز إذا فاز فريقك
الجديد.»
```tsx
const REVEALED_BRIEF = {
  sayda:"تصيد لاعبين وتكتشف إنهم بنفس الفريق.",
  khasmain:"تكتشف لاعبين على طرفين مختلفين.",
  sudfa:"تختار لاعب وتشوفون إذا واحد منكم عميل.",
  eteraf:"تعترف لواحد من اللاعبين بفريقك.",
};
```
Interactive:
- **صدفة حِرجة:** holder picks a player → both view `sudfaResult(holder.team, chosen.team)`.
- **اعتراف:** holder picks → pass phone to chosen → show chosen the holder's **effective** team → chosen
  relays verbally (may lie).
Private card texts (final Saudi dialect). Every telegram opens with the flavor line
**«جتك برقية من الراس الكبير 📨»**, then the subtype heading + body (+ a «نصيحة» for conditional cards):
```
خبر (telegram):
   "جاك علم من مصدر موثوق — {X} من {TEAM}."
شخصنة (telegram, conditional):
   "هدفك الوحيد: ورّط {X} بأي طريقة. إذا انسجن هو تفوز، وإذا انسجن غيره تخسر حتى لو فاز فريقك."
   نصيحة: "قل إنه جاك خبر إن {X} من العملاء."
غرام (telegram, conditional; internal id habib):
   "فوز مشروط: وقعت في حب {X} — ما تفوز إلا إذا هو فاز."
   نصيحة: "افزع له وقل إن جاك خبر إن {X} من الجماعة."
خائن (telegram; internal id munqalib):
   "جحدت {OLD_TEAM} وانضميت {LAM_NEW_TEAM} — تفوز إذا فاز فريقك الجديد."
انتحاري (telegram, conditional):
   "فوز مشروط: وصلك أمر من الرأس الكبير — ما تفوز إلا إذا انت انسجنت."
   نصيحة: "اتهم أكثر من شخص بدون أي دليل وخلّك شبهة."
صِيدَة (revealed):
   "صدت {X} و {Y} واكتشفت إنهم في نفس الفريق — بس ما تدري أي فريق."
خصمين (revealed):
   "{X} و {Y} ضد بعض — بس ما تدري مين مع أي فريق."
صدفة حِرجة (revealed, pick): "اختر لاعب من اللاعبين عشان تشوفون إذا واحد منكم عميل. انت واللي تختاره بس اللي تشوفون الشاشة."
نقطة تفتيش (revealed, pick): "عند نقطة التفتيش لازم تكشف فريقك الحقيقي لواحد. اختر مين يفتّشك ومرّر له الجوال."
```
The table publicly sees every telegram as **«برقية»**; the holder sees the subtype above.

**`DiscussionScreen.tsx`** — list each player with `publicKind` label (telegrams → «برقية»); button
"ابدأوا التصويت" → `goVoting`.

**`VotingScreen.tsx`** — secret pass-and-play; per voter a `PassGate` then a grid of all players
(self labeled «أنا»). Tally:
```ts
function tally(votes: Record<PlayerId,PlayerId>){
  const counts: Record<PlayerId,number> = {};
  for (const t of Object.values(votes)) counts[t] = (counts[t]??0)+1;
  let max=0, leaders: PlayerId[]=[];
  for (const [id,n] of Object.entries(counts)){ if(n>max){max=n;leaders=[id];} else if(n===max){leaders.push(id);} }
  return { counts, jailedId: leaders.length===1 ? leaders[0] : null };  // tie → null
}
// final screen "خلّصنا التصويت" → button "اكشفوا النتيجة" → dispatch castVote(jailedId, counts).
```

**`ResultsScreen.tsx`** — header (jailed name + «كان مع {team}», or «تعادل التصويت / ما أحد انسجن»),
«الجولة لـ {team}», an **anonymous tally card** (each player → vote count, sorted desc), then two
groups: **«الفايزين 🏆»** on top and **«الخسرانين»** below. Each row shows the player's **name + card
type** («{name} · {CARD_LABEL}», the card revealed at the end) — and **only conditional-win holders**
(شخصنة / غرام / انتحاري) also get a «why» line (`r.reason`). Buttons: "جولة جديدة بنفس اللاعبين"
(`playAgainSameNames`), "لعبة جديدة من الأول" (`newGame`).

### 9.8 CSS theme — Najdi / heritage (tokens)
Warm heritage theme (طيني/صحراوي), RTL, mobile-first, max-width 480px. Key tokens:
`--bg:#2a1d12 (طيني غامق); --surface:#3a2a1c; --surface-2:#4a3826; --border:#5c4630; --text:#f3e9d8 (كريمي);
--muted:#b89a78; --sand:#d9b88a (المميز); --maroon:#8a3b2e (عنابي); --palm:#5c6e3a (أخضر نخيل);
--accent:#d9b88a; --accent-2:#8a3b2e.`
- **Display font:** **Rakkas** (bold Arabic display), **base64-embedded** via `scripts/embed-font.mjs`
  (source `fonts/rakkas.woff2`, ~26 KB) so it works offline with no network request; falls back to a
  system Arabic serif stack. Used for `.title`, `.huge`, `.team-banner`. Body = system sans.
- **Background:** the Najdi-alley artwork **with the gold «خائن الديرة» title baked in** is the background
  on **every screen** of the whole game — `.app` always has `.menu-bg` (`::before` paints the image,
  `::after` a dark scrim). Source `/menu-bg.jpg` in the web app; **base64-embedded** in the standalone
  (`scripts/embed-bg.mjs`). There is no separate text title; the empty `.appHeader` reserves the top ~1/5
  where the baked title sits.
- **Operation scroll (`.scroll`):** opening an operation unrolls an **old parchment scroll** — two wooden
  `.rod`s with end-knobs (`::before/::after`) + a `.paper` (aged radial-gradient parchment, inset curl
  shadows) that plays `@keyframes unroll` (translateY + scaleY, ~1.15s). Inside: the operation **name as a
  heading** + a `۞` ornament, then the explanation with the mentioned players **in bold** (maroon).
- `.team-banner.loyal` = palm-green gradient · `.agent` = maroon gradient. Buttons are raised pill
  buttons (sand primary / maroon danger / surface secondary / ghost).
- **Hold-to-continue (`HoldButton` / `.btn.hold`):** every in-game advance button (pass-gate «جاهز», the
  «خلّصت/خلّصنا» next buttons, «افتح العملية», opsIntro «ابدأ», «ابدأوا التصويت», «اكشفوا النتيجة») must be
  **pressed and held for ~1s**; a `.hold-fill` sweeps left→right and the action fires only on completion
  (release early = cancel). Menu/start, results buttons, and choice grids stay normal taps. The pass-gate
  button label is just **«جاهز»** (no name).
HTML root: `<html lang="ar" dir="rtl">`, viewport locked, `theme-color #2a1d12`.

### 9.9 Tests (behavior contract — Vitest)
- agentCountFor table {5:2,6:2,7:2,8:3,9:3,10:3}; 5–10 only.
- one card + unique id per player; `originalTeam=="agents"` count == agentCount.
- info cards TRUE on **effective** teams (sayda same-team, khasmain opposite, khabar correct).
- المنقلب: `team != originalTeam`, `flippedTo == team`.
- **no duplicates except خبر:** every card type appears **≤1 per round** except خبر (which may repeat);
  conditional-win cards are a minority.
- win: agent jailed→الجماعة, loyalist jailed→العملاء, tie→العملاء; المنقلب judged by NEW team;
  شخصنة wins iff target jailed; انتحاري wins iff self jailed; حبيب wins iff beloved wins (chains; cycle safe).
- **انتحاري spoiler:** if the jailed player is an انتحاري, `winningTeam="none"` and every ordinary/team
  player loses; only the انتحاري (and any conditional whose own condition is met) wins.

---

## 10. Status / not-yet-final
- **Visual identity:** Najdi/heritage theme is in place (palette, sadu band, serif display, alley
  main-menu background). Further polish (per-screen art, icons, animations) still open.
- Final Saudi-dialect card copy is **done** (§9.7); other UI strings are still inline in screens +
  `labels.ts` (not yet a single copy module).
- Design/testing focus is currently **5 players** (the 5–10 range is still fully supported).
