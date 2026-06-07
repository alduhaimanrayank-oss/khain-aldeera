# Build prompt — «خائن الديرة»

> Paste everything below into a fresh Claude Code session. I will provide three image files.

---

You are building a finished social-deduction party game called **«خائن الديرة»** (Khā'in al-Dīra, "Traitor of the Town"). Build it exactly to this spec — same rules, same logic, same look. Do not invent extra features. **This is local-only / single-device; do NOT add any backend, network calls, analytics, or storage without asking me first.**

## 1. Stack & constraints
- **Vite + React + TypeScript (strict) + Vitest.** Mobile-first.
- **Arabic, RTL, Saudi-dialect** copy (use the exact strings I give in §11 verbatim).
- **Pass-and-play on ONE phone**, 5–10 players. No accounts, no persistence.
- Architecture: a **pure, framework-agnostic game engine** in `src/game/*` (no React imports) + **React UI** in `src/screens/*`. The engine must be unit-testable in isolation.
- `index.html`: `<html lang="ar" dir="rtl">`, viewport `width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover`, `theme-color #2a1d12`, title `خائن الديرة`.

## 2. Assets I will provide (place in `public/`)
- `public/menu-bg.jpg` — a Najdi alley artwork **with the gold calligraphic title «خائن الديرة» already baked into it**. Use it as a FIXED full-screen background (`cover`) behind **every** screen. Do NOT render a separate title text.
- `public/logo-agents.png` — the **العملاء** medallion coin (a masked face), already a transparent circle.
- `public/logo-loyalists.png` — the **الجماعة** medallion coin (an ornate shield + laurels), already a transparent circle.
Use the display font **Rakkas** (Google Fonts) for big/display headings and team names; body font `Segoe UI, Tahoma, system-ui, sans-serif`.

## 3. Design system
CSS variables on `:root`:
```
--bg:#2a1d12; --bg-2:#34251a; --surface:#3a2a1c; --surface-2:#4a3826; --border:#5c4630;
--text:#f3e9d8; --muted:#b89a78; --sand:#d9b88a; --maroon:#8a3b2e; --palm:#5c6e3a;
--accent:#d9b88a; --accent-2:#8a3b2e;
--display:"Rakkas","Sakkal Majalla","Traditional Arabic",serif;
```
- App container: centered, `max-width:480px`, full-height flex column, `padding:18px 18px 28px; gap:16px`.
- Background layers: `menu-bg` via a fixed `::before` (`cover`) + a fixed gradient `::after` overlay; in-game screens get a stronger radial vignette so foreground text reads.
- **Carved-wood surfaces** for `.card`/`.choice`/team name plates: warm vertical gradient + top inset highlight `inset 0 1px 0 rgba(255,240,214,.10)` + hairline gold `inset 0 0 0 1px rgba(217,184,138,.07)` + soft drop shadow. Reserve a **parchment** look (radial cream gradient `#f6ead0→#dcc596`, side borders, inset shadows) ONLY for the operation reveal "scroll".
- Buttons `.btn`: sand gradient (`#e3c79b→--sand`), dark text, `border-radius:14px`, 4px bottom shadow, press translateY.
- **No player avatars/initials anywhere — show names only.**
- `:focus-visible` ring (3px `--sand`); respect `prefers-reduced-motion` (disable phase/coin/stamp/scroll animations).

## 4. Domain model (`src/types.ts`)
```ts
type Team = "loyalists" | "agents";                  // الجماعة | العملاء
type TelegramCardType = "khabar"|"shakhsana"|"habib"|"munqalib"|"intihari";
type RevealedCardType = "sayda"|"khasmain"|"sudfa"|"eteraf";
type CardType = TelegramCardType | RevealedCardType;
type PublicCardKind = "telegram" | RevealedCardType;  // what the table sees
type Phase = "names"|"teamReveal"|"opsIntro"|"operations"|"discussion"|"voting"|"results";
```
Card content (discriminated union on `type`):
- `khabar`: `{aboutPlayerId, aboutTeam}` — a TRUE fact: the EFFECTIVE team of one other player.
- `shakhsana`: `{targetId}` — system-random other; win iff target jailed.
- `habib`: `{belovedId}` — system-random other; win iff beloved wins.
- `munqalib`: `{flippedTo:Team}` — flips affiliation; holder becomes ordinary of the new team.
- `intihari`: `{}` — win iff HE is jailed (spoiler, see §6).
- `sayda`: `{pair:[id,id], sharedTeam:Team}` — two OTHER players sharing a team.
- `khasmain`: `{pair:[id,id]}` — two players on OPPOSITE teams.
- `sudfa`: `{chosenId:string|null}` — chosen on-device during operations.
- `eteraf`: `{chosenId:string|null}` — chosen on-device during operations.

`Player`: `{ id, name, team /*effective*/, originalTeam, card }`.
`GameState`: `{ phase, players, agentCount, revealIndex, jailedId?:string|null, voteCounts?:Record<id,number> }`.
Helpers: `isTelegram`, `isRevealed`, `isConditionalWin` (`["shakhsana","habib","intihari"]`), `publicKind(t)= isTelegram(t)?"telegram":t`.

## 5. Distribution (`src/game/distribution.ts`)
- `MIN_PLAYERS=5`, `MAX_PLAYERS=10`. `agentCountFor(n)=Math.round(n/3)` → {5:2,6:2,7:2,8:3,9:3,10:3}.
- **Telegram subtype weights:** `khabar 35, shakhsana 21.5, habib 21.5, munqalib 12, intihari 10`.
- **No card repeats in a round EXCEPT خبر.** So `["munqalib","intihari","habib","shakhsana"]` are **capped at 1** (re-roll duplicates); `khabar` is the only repeatable telegram. The 4 revealed types are all distinct (≤1 each).
- `revealedCount(n) = clamp(round(n*frac), 2, min(4, n-1))`, `frac ∈ [0.55,0.75]` random per deal. `telegramCount = n - revealedCount`.
- `dealCardTypes(n)`: build `telegramCount` telegram types by weighted draw with the cap re-roll, plus `revealedCount` distinct revealed types (shuffle the 4, slice), then **shuffle all** across slots.
- `dealRound(names, rng)`:
  1. Assign teams: pool of `agentCount` agents + rest loyalists, shuffled.
  2. Compute **effective** team per slot: if its card is `munqalib`, effective = opposite(assigned); else = assigned. **Compute effective BEFORE building info cards** so info stays true.
  3. Build each card using EFFECTIVE teams:
     - `khabar`: random other; `aboutTeam = effective(other)`.
     - `shakhsana`/`habib`: random other id.
     - `munqalib`: `flippedTo = effective(self)`.
     - `sayda`: among OTHERS, pick a team that has ≥2 others, pick 2 of them, `sharedTeam=that team` (guaranteed to exist for n≥5).
     - `khasmain`: pick one agent + one loyalist by effective team, **preferring players other than the holder**, falling back to include self only if a side is just the holder (both teams always exist globally since ≤1 flip).
     - `sudfa`/`eteraf`: `chosenId:null`.
  4. Return `{ players, agentCount }`.

## 6. Win computation (`src/game/winComputation.ts`)
- `winningTeamFor(players, jailedId)`: `jailedId==null → "agents"`; jailed agent → `"loyalists"`; jailed loyalist → `"agents"`.
- `computeResults(players, jailedId) → { jailedId, winningTeam: Team|"none", results:[{playerId, won, reason}] }`:
  - **انتحاري SPOILER:** if the jailed player's card is `intihari`, set `winningTeam="none"` — **no team wins**.
  - Pass 1: `shakhsana` won iff `jailedId!=null && target==jailedId`; `intihari` won iff `jailedId!=null && self==jailedId`; `habib` deferred; **ordinary** won iff `team===winningTeam` (always false when `"none"`, so in a spoiler round every ordinary/team player loses).
  - Pass 2: `habib` won = beloved's won (iterate to resolve chains; on a pure love-cycle fall back to `beloved.team===winningTeam`).
  - So when an انتحاري is jailed, ONLY the انتحاري wins, **plus** any conditional whose own condition is met (a حبيب who loves him, or a شخصنة that targeted him). Everyone else loses.
  - Tie (`jailedId==null`) → العملاء win. Conditional cards are judged **only** by their card, never by team.
  - Arabic `reason` strings per outcome (see §11): ordinary spoiler reason, munqalib prefix, win/lose-with-team, شخصنة/انتحاري/حبيب reasons.

## 7. RNG (`src/game/rng.ts`)
Seedable **mulberry32** `createRng(seed)`. Provide `randInt(rng,maxExcl)`, `shuffle(arr,rng)` (Fisher–Yates), `pick(arr,rng)`, `pickWeighted(entries,rng)`, `clamp(n,lo,hi)`. The real deal uses a random seed; tests use fixed seeds for determinism.

## 8. State/reducer (`src/game/gameReducer.ts`)
Reducer actions: `deal(names)`, `nextReveal`, `goOperations`, `nextOp`, `setSudfa{playerId,chosenId}`, `setEteraf{playerId,chosenId}`, `goVoting`, `castVote{jailedId,voteCounts}`, `playAgainSameNames`, `newGame`.
- `deal` → dealRound with a fresh seed → phase `teamReveal`, `revealIndex 0`.
- `nextReveal`: advance revealIndex; last → `opsIntro`.
- `goOperations` → `operations`, revealIndex 0. `nextOp`: advance; last → `discussion`.
- `goVoting` → `voting`. `castVote` → `results` storing jailedId + voteCounts.
- `playAgainSameNames` → re-deal same names; `newGame` → fresh `names` phase.

## 9. Screens & flow (`src/screens/*`)
Phase router in `App.tsx`. Wrap the active phase in a `key={phase}` `.phase` div that plays a fade+rise entrance animation on each phase change.

1. **Names** (3 local steps):
   - *intro*: just the background + a solid **«ابدأ»** button → slots.
   - *slots*: a panel of name inputs (start with 5), each row numbered, with a remove "✕" when > 5, plus a dashed **«+ أضف لاعب»** slot (up to 10). **Live duplicate detection** (trim + collapse spaces + case-insensitive): highlight duplicate rows, show a ⚠️ warning, and **disable «ابدأ»** until names are unique and count ∈ [5,10]. Blank names never reach the game.
   - *explain*: a **briefing telegram** (see §10) + both team coins with names (الجماعة / العملاء) + **«ابدأ»** → `deal`.
2. **teamReveal** (per player): a **PassGate** (`مرّروا الجوال إلى {name}` + hold «جاهز»). Then show the player's **ORIGINAL** team: the **team coin centered & large (~190px) at the top**, then the player name (muted), then the **team name as plain colored text** (green `#b6cf86` for الجماعة / red `#e79b8d` for العملاء) — **no colored bar**. Then a goal card (`TEAM_GOAL` + a note). Agents additionally see **«العملاء اللي معك»** as name chips (other ORIGINAL agents). Hold to pass to next; last → opsIntro.
3. **opsIntro**: centered «ندخل مرحلة العمليات» + note + hold «ابدأ» → operations.
4. **operations** (per player): a **cover** (`مرّروا الجوال إلى {name}` + operation word + one-line brief; telegrams show «برقية» + «جتك برقية من الراس الكبير 📨» without leaking subtype) with hold **«افتح العملية»**. Then the private content:
   - برقية + صِيدَة/خصمين render inside an **unrolling parchment scroll** (wooden rods + `unroll` keyframe).
   - صدفة حِرجة: pick a player → show a two-way result to **both** the holder and the chosen.
   - نقطة تفتيش (eteraf): pick a player → PassGate to that player → reveal the holder's effective team to them (they relay it verbally and may lie).
   - Hold «خلّصت، مرّر للتالي»; last → «خلّصنا — للمجلس» → discussion.
5. **discussion** = **«مجلس مفتوح»**: a card titled «مجلس مفتوح» + note; then a row per player: **name** + a pill showing the **public** op kind with a small monoline icon (برقية for all telegrams). Hold «ابدأوا التصويت».
6. **voting** (secret pass-and-play): per voter, a PassGate then a choice grid of all players (self allowed, labeled «(أنا)»). After everyone votes, a reveal screen → hold **«اكشفوا النتيجة»** → tally by **strict plurality**; a tie for the top → `jailedId=null`.
7. **results**: first a **coin-flip suspense** for the jailed player (see §10), revealing «يشتغل لـ {team}»; then **«النتيجة الكاملة»**:
   - Jailed card: the player's **name with a «تم القبض» ink stamp struck across it** + their team coin beside it + a pill «كان مع {team}». (Tie → «تعادل التصويت» / «ما أحد انسجن».)
   - Victory block: the winning team's coin + «فازت {team} 🏆»; or, if spoiler, «🔥 الانتحاري حرق الجولة» / «ما فاز ولا فريق — بس هو اللي كسبها».
   - Anonymous vote tally («الأصوات»: name + count).
   - **«الفايزين 🏆»** then **«الخسرانين»**, each row = name · card label · (reason line only for conditional-win holders) · the player's true team coin in a consistent trailing spot.
   - Buttons: «جولة جديدة بنفس اللاعبين» / «لعبة جديدة من الأول».

## 10. Key UI components
- **HoldButton**: press-and-hold (default **1000ms**) with a left→right fill sweep; releasing early cancels (pointer events; call `setPointerCapture` is unnecessary on touch). On complete → callback. Small hint «اضغط مع الاستمرار». Reduced-motion: no sweep.
- **PassGate**: card «مرّروا الجوال إلى» + big name + optional note + hold «جاهز».
- **Operation scroll**: parchment paper between two wooden rods, unrolls (max-height/scaleY keyframe).
- **TeamEmblem**: `<img>` of the team coin (`/logo-agents.png` or `/logo-loyalists.png`); centered via a flex wrapper where needed (the coin img is `display:block`, so DON'T rely on text-align to center it).
- **CoinFlip**: a 3D coin (`transform-style:preserve-3d`, `perspective`), **front face = العملاء, back face = الجماعة** (`.back{transform:rotateY(180deg)}`). On mount, animate `rotateY` from 0 to `360*5 + (team==="loyalists"?180:0)` over ~2.9s ease-out, then call `onSettle`. Add a soft ground shadow. Reduced-motion: jump straight to the final face. Include a safety timeout fallback in case `transitionend` doesn't fire.
- **«تم القبض» stamp**: absolutely positioned over the name, rotated ~-15°, maroon border + inset, light-red text, an animated "slam-in" (scale 2.4→1, opacity).
- **OpIcon**: tiny monoline SVG glyphs (currentColor) per public kind — برقية = sealed envelope+wax, صِيدَة = snare loop with two matching Sadu diamonds, خصمين = two crossed janbiya daggers, صدفة حِرجة = an eye, نقطة تفتيش = a speech bubble.
- **Briefing telegram**: an aged-paper card with a maroon header band «📨 برقية عاجلة» + a «سري للغاية» tag, the body text, and a footer «من: الراس الكبير» with a round wax seal.

## 11. Exact copy (use verbatim)
Labels:
- `TEAM_LABEL`: loyalists «الجماعة», agents «العملاء». `TEAM_LABEL_LAM`: «للجماعة» / «للعملاء».
- `TEAM_GOAL`: loyalists «تبون تسجنون عميل», agents «تبون ينسجن بريء».
- `CARD_LABEL`: khabar «خبر», shakhsana «شخصنة», habib «غرام», munqalib «خائن», intihari «انتحاري», sayda «صِيدَة», khasmain «خصمين», sudfa «صدفة حِرجة», eteraf «نقطة تفتيش».
- `PUBLIC_LABEL`: telegram «برقية», sayda «صِيدَة», khasmain «خصمين», sudfa «صدفة حِرجة», eteraf «نقطة تفتيش».

Briefing (counts interpolated): «جانا بلاغ إن بينكم خونة… **{agentCount}** من أصل **{n}** عملاء شغّالين مع استخبارات خارجية. / كل واحد بيستلم توجيهه السري: بيعرف جهته ووش المطلوب منه. / عندكم فرصة وحدة بس تسجنون فيها شخص واحد، فلا تخربونها.»

team-reveal goal notes: loyalist «تربح إذا انسجن عميل. خلّك حذر — لا تنفضح.» · agent «تربح إذا انسجن بريء. موّه على الجماعة.» Agents teammates header: «العملاء اللي معك».

Private operation copy:
- خبر: «جاك علم من مصدر موثوق — **{name}** من **{team}**.»
- شخصنة: «هدفك الوحيد: ورّط **{name}** بأي طريقة. إذا انسجن هو، تفوز. إذا انسجن غيره، تخسر حتى لو فريقك فاز.» نصيحة: «قل إنه جاك خبر إن {name} من العملاء.»
- غرام: «فوز مشروط: وقعت في حب **{name}** — ما تفوز إلا إذا هو فاز.» نصيحة: «افزع له وقل إن جاك خبر إن {name} من الجماعة.»
- خائن: «جحدت {originalTeam} وانضميت {flippedTo بصيغة لـ} — تفوز إذا فاز فريقك الجديد.»
- انتحاري: «فوز مشروط: وصلك أمر من الرأس الكبير — ما تفوز إلا إذا انت انسجنت. ولو انسجنت، تحرق الجولة على الفريقين وتكسبها لحالك.» نصيحة: «اتهم أكثر من شخص بدون أي دليل وخلّك شبهة.»
- صِيدَة: «صدت **{a}** و **{b}** واكتشفت إنهم في نفس الفريق — بس ما تدري أي فريق.»
- خصمين: «**{a}** و **{b}** ضد بعض — بس ما تدري مين مع أي فريق.»
- صدفة حِرجة: brief «تختار لاعب وتشوفون إذا واحد منكم عميل.» · screen «اختر لاعب من اللاعبين عشان تشوفون إذا واحد منكم عميل. انت واللي تختاره بس اللي تشوفون الشاشة.» · result line «اعرضوا الجوال لـ {a} و {b} — شوفوها اثنينكم» + outcome: both loyal «اثنينكم جماعة» · both agents «اثنينكم عملاء» · mixed «واحد منكم عميل».
- نقطة تفتيش: brief «توقفك نقطة تفتيش وتكشف فريقك لواحد من اللاعبين.» · screen «عند نقطة التفتيش لازم تكشف فريقك الحقيقي لواحد. اختر مين يفتّشك ومرّر له الجوال.» · pass note «{name} عند نقطة تفتيش — بيكشف لك فريقه الحقيقي.» · reveal «{name} فريقه الحقيقي:» + team, then «يا {chosen}، بلّغ الطاولة بفريق {name}… وانت بالخيار تصدق أو تكذب.»

Operation cover: telegram brief «جتك برقية من الراس الكبير 📨»; non-telegram uses the per-type brief above. Cover labels «مرّروا الجوال إلى» / «عمليتك» / «افتح العملية».

Discussion: title «مجلس مفتوح», note «هذي عمليات الطاولة المكشوفة. البرقيات نوعها مخفي. اتناقشوا، شكّوا، وبعدها صوّتوا.», button «ابدأوا التصويت».

Voting: «مين ينسجن؟»; «(أنا)»; reveal card «خلّصنا التصويت» + «حطّوا الجوال بالنص واكشفوا النتيجة للطاولة كلها. إذا تعادلت الأصوات، ما أحد ينسجن والعملاء يربحون.» + button «اكشفوا النتيجة».

Results: stamp «تم القبض»; «يشتغل لـ {team}»; button «النتيجة الكاملة»; «كان مع {team}»; «الأصوات»; «{n} صوت/أصوات»; «الفايزين 🏆»; «الخسرانين»; «فازت {team} 🏆»; spoiler «الانتحاري حرق الجولة» + «ما فاز ولا فريق — بس هو اللي كسبها»; tie «تعادل التصويت» / «ما أحد انسجن»; «جولة جديدة بنفس اللاعبين» / «لعبة جديدة من الأول».
Result reasons: شخصنة win «ربحت: هدفك ({name}) انسجن» / lose «خسرت: هدفك ({name}) ما انسجن»; انتحاري win «ربحت: انت اللي انسجنت» / lose «خسرت: ما انسجنت»; حبيب win «ربحت: حبيبك ({name}) ربح» / lose «خسرت: حبيبك ({name}) خسر»; ordinary win «ربحت مع {team}» / lose «خسرت مع {team}»; munqalib prefix «خنت فريقك وصرت مع {team} — »; spoiler ordinary «خسرت: الانتحاري حرق الجولة على الكل».

## 12. Tests (Vitest) — must pass
- **distribution**: agentCount table; no duplicate card types except خبر; each capped special ≤1; `revealedCount` within `[2, min(4,n-1)]`; info-card truth on EFFECTIVE teams (خبر correct, صِيدَة same team & `sharedTeam` correct, خصمين opposite); munqalib `team===opposite(originalTeam)` and `flippedTo===team`.
- **winComputation**: `winningTeamFor` cases; ordinary wins iff team matches; munqalib judged by NEW team; شخصنة wins iff target jailed; **انتحاري spoiler** (jailed انتحاري → `winningTeam="none"`, only he/his حبيب/a شخصنة targeting him win, all ordinary lose); حبيب resolves to beloved (chains + love-cycle safe).
- **fuzz**: simulate **3000** randomized full games (n=5..10, seeded) and assert all invariants above hold every game, including the spoiler rule.

## 13. Acceptance
- Runs offline; `npm run build` clean; `tsc --noEmit` clean; all tests green.
- The background art shows through every screen; team coins render from the provided PNGs; the coin-flip lands on the correct face matching the engine's `winningTeam`/jailed team.
- Verify by playing a full 5-player round end to end (including forcing an انتحاري to be jailed to see the «🔥 الانتحاري حرق الجولة» spoiler result).

Build it, run the tests, and show me the result. Ask me before any backend/network/storage.
