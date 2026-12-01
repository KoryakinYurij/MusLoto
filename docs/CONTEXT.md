# Project Context — Музыкальное лото (Пульт диджея и табло)

## Commands
- Dev server (Express + Vite middleware + WS on port 3000): `npm run dev`
- Production build: `npm run build`
- Production start: set `NODE_ENV=production` before `npm start`.
- Windows launch: double-click `MusLoto.cmd`. It opens the prepared `build/MusLoto` copy in the default browser. Close the launcher window to stop the server. Copy the full built folder to move the show and its media.
- Windows packaging: `./scripts/package-windows.ps1 -BunPath <bun.exe>` from PowerShell. Use Bun 1.4+ to read the v2 lockfile. The script takes the current Node executable into the bundle. The bundle runs without Bun and writes game data under its own `data/`.
- Type check: `npm run lint`
- Unit tests (Node test runner via tsx): `npm test`
- Media preparation CLI (requires ffmpeg/ffprobe): `npx tsx scripts/prepare-media.ts --md <path> --src <dir>`
- Local Loto catalog: source timings in `data/playlist-loto.md`, playable assignments in `data/show.json`, originals in `media/songs/`. The audio folder is ignored by Git and copied when packaging Windows. The prepared bundle has its own `data/` and `media/`.
- The real background is `media/background/Chillout Deep House.mp3`. The speaker button by `B` and `N` mutes or restores the previous background level. After editing a show file on disk, restart its server to clear the in-memory show cache.
- Fresh checkout workflow and handoff: see `README.md`. `media/` contains local audio and is excluded from Git. Enable soundcheck in a checkout without media when testing playback and controls.

## Verification Contract
1. Unit tests pass (state machine transitions, 50-command stress test, MD parser, EBU R128 True Peak gain clamp).
2. `npm run build` and `npm run lint` succeed cleanly.
3. Browser E2E check on `/console` and `/display`: keyboard-first loop (`4` `7` `Enter`, crossfade, `Ctrl+Z`, `Space`, double-`Esc` Panic, `B`, `F1`), display sync + reload recovery, Prep mode cue editor, Preflight, CSV & print cheat sheet.

## Key Coupling & Invariants
- `server.ts` serves `/media/*` with HTTP Range (`206`/`416`) and strict path-jail confinement, plus atomic writes for `data/show.json` and `data/game-state.json`.
- `src/engine/stateMachine.ts` MUST stay pure TypeScript with zero DOM/Web Audio imports so unit tests run instantaneously on fake clocks.
- `/display` MUST NOT instantiate any `AudioContext` or emit sound; it renders solely from `BroadcastChannel` + WebSocket snapshots and `/theme/theme.json`.
- `public/worklets/lookahead-limiter.js` MUST perform zero allocations inside `process()`.
