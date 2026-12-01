# Project Context — Музыкальное лото (Пульт диджея и табло)

## Commands
- Dev server (Express + Vite middleware + WS on port 3000): `npm run dev`
- Production build: `npm run build`
- Production start (live show): `npm start`
- Type check: `npm run lint`
- Unit tests (Node test runner via tsx): `npx --yes tsx --test src/engine/stateMachine.test.ts src/utils/mdParser.test.ts`
- Media preparation CLI (requires ffmpeg/ffprobe): `npx tsx scripts/prepare-media.ts --md <path> --src <dir>`

## Verification Contract
1. Unit tests pass (state machine transitions, 50-command stress test, MD parser, EBU R128 True Peak gain clamp).
2. `npm run build` and `npm run lint` succeed cleanly.
3. Browser E2E check on `/console` and `/display`: keyboard-first loop (`4` `7` `Enter`, crossfade, `Ctrl+Z`, `Space`, double-`Esc` Panic, `B`, `F1`), display sync + reload recovery, Prep mode cue editor, Preflight, CSV & print cheat sheet.

## Key Coupling & Invariants
- `server.ts` serves `/media/*` with HTTP Range (`206`/`416`) and strict path-jail confinement, plus atomic writes for `data/show.json` and `data/game-state.json`.
- `src/engine/stateMachine.ts` MUST stay pure TypeScript with zero DOM/Web Audio imports so unit tests run instantaneously on fake clocks.
- `/display` MUST NOT instantiate any `AudioContext` or emit sound; it renders solely from `BroadcastChannel` + WebSocket snapshots and `/theme/theme.json`.
- `public/worklets/lookahead-limiter.js` MUST perform zero allocations inside `process()`.
