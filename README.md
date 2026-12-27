<h1 align="center">خائن الديرة — Khain AlDeera</h1>

<p align="center"><em>An Arabic‑first hidden‑role party game — pass‑and‑play on one phone, or real‑time multiplayer online.</em></p>

<p align="center">
  <b><a href="https://khain.onrender.com">▶ Live demo</a></b>  ·  TypeScript · React · Node · Socket.IO · Vite
</p>

<p align="center"><img src="public/menu-bg.jpg" width="300" alt="Khain AlDeera — Najdi alley key art"></p>

---

## Overview

**Khain AlDeera** ("Traitor of the Town") is a social‑deduction party game in the spirit of *Mafia/Werewolf*, rebuilt **natively in Saudi/Khaleeji Arabic** with a Najdi‑heritage visual identity. Two hidden teams — **الجماعة** (loyalists) and **العملاء** (agents) — each player gets one secret role, and one player is jailed by vote each round; the jailed player's revealed affiliation decides who wins.

I designed and built it end‑to‑end: game design and balance, a framework‑agnostic rules engine, two front‑ends, the art direction and Arabic (RTL) copy, automated test suites, and live deployment.

## What this project demonstrates

- **A pure, testable game engine in TypeScript** — all rules (role distribution, information cards, win resolution) live in [`src/game/`](src/game) with **no UI or framework dependencies** and a deterministic seeded RNG, so the *same* engine drives both the offline app and the online server.
- **Rigorous automated testing** — 47 tests including a **3,000‑game fuzz** that asserts game‑state invariants, plus QA/playtest harnesses that simulate full rounds and flag illogical outcomes before players ever see them.
- **Authoritative real‑time multiplayer** — a Node + Socket.IO server holds every secret role **server‑side** and sends each client only its *own* private information, so other players' roles aren't exposed in the client or network payloads: lobby → private role reveal → discussion → secret vote → results.
- **Join by camera, built for phones** — the host's screen shows a QR code; point a phone at it (or use the in‑page scanner) and you're in the room. No app to install. Phones lock, switch apps and lose signal constantly, so rooms, seats and the host role survive a dropped connection.
- **Rounds that outlive the server, without a database** — every phone in a room carries an encrypted copy of it that only the server can open. After a restart the phones hand it back and the round goes on from the same moment ([`copy.ts`](online/server/copy.ts)).
- **Offline‑first** — a single self‑contained [`khain-aldeera.html`](khain-aldeera.html) (font, art and full game logic embedded) runs by just opening the file, no server required; plus a standard Vite static build.
- **Product & UX** — complete **RTL Arabic** UI in Saudi dialect, custom medallion/coin art, an animated coin‑flip results reveal, hold‑to‑confirm controls, accessibility (focus rings, `prefers-reduced-motion`), and a mobile‑verified layout.
- **Tested before it ships** — on every push, [GitHub Actions](.github/workflows/test.yml) runs the suites and a robot that plays a full five‑phone round in Chrome's and Safari's engines, killing the server halfway. [Render](render.yaml) publishes only if everything passes. (The page opens at once; the free game server sleeps when idle, so the first room of the evening can take up to a minute.)

## Two builds, one shared engine

| Build | Location | What it is |
|---|---|---|
| **Mobile pass‑and‑play** | repo root (`src/`) | One phone passed by turn, 5–10 players, **100% offline, no backend**. |
| **Online multiplayer** | [`online/`](online/) | Host creates a room → a 4‑letter code → everyone joins on their own device; secret roles live only on the server. |

Both import the same `src/game/*` engine — the rules are written once and never diverge.

## Tech stack

`TypeScript` · `React` · `Vite` · `Vitest` · `Node` · `Socket.IO` · deterministic seeded RNG · Arabic RTL · deployed on `Render`.

## Run it locally

**Mobile / offline app** (repo root):
```bash
npm install
npm run dev        # dev server
npm test           # Vitest (engine + QA harnesses)
npm run build      # static build → dist/
```
Or just open **`khain-aldeera.html`** in any browser — fully offline.

**Online multiplayer** ([`online/`](online/)):
```bash
cd online && npm install
npm run dev:server     # :3001
npm run dev:client     # :5174
# production-style single server (http://localhost:3001):
npm run build && npm start
```

## Tests & quality

```bash
npm run typecheck && npm test && npm run build   # root
cd online && npm test                            # every server suite, in parallel (~12 s)
npm ci --prefix e2e && npm test --prefix e2e     # the robot round, in a real browser
```
The engine suite includes property/invariant checks and a 3,000‑game fuzz. The online suites run against the real server: seat ownership, phones sleeping and waking, server restarts, networks that block live connections, and complete rounds.

> Rules, win logic, distribution math and full reference code: **[`khain-aldeera.md`](khain-aldeera.md)**.

## Author

**Rayan Alduhaiman** — design & full‑stack engineering · [GitHub](https://github.com/alduhaimanrayank-oss)

<sub>🤖 Built with AI assistance (Claude) for parts of the implementation; game design, architecture decisions, and review are my own.</sub>
