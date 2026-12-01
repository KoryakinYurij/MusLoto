# Worklog (Newest-First)

## 2026-12-01 — Source handoff (M10)
- Added a README covering installation, Windows packaging, local audio placement, and the reasons for the console reliability changes.
- Keep all local `media/` outside Git. The public source keeps the catalog, timing lists, Windows launcher, and build scripts so another developer can reproduce the application and test it in soundcheck mode.

## 2026-12-01 — Real background and mute button (M9)
- Copied the original Chillout Deep House MP3 into both served background folders, set gain to -10.66 dB from the measured mix, and switched both show configurations out of synthetic soundcheck.
- Added a background mute button by B and N. It remains visible at narrow widths and restores the previous background volume.
- Verified real MP3 startup and background volume 40% → 0% → 40% at 1100 px in Chromium. The already-running console still held the old configuration in memory. Left that session open and verified on a separate local port.

## 2026-12-01 — Local Loto catalog and original music (M8)
- Archived the previous 90 entries as `data/playlist-previous-2026-12-01.txt` and copied the new source as `data/playlist-loto.md`.
- Used the Loto HTML timing sheet for exact filename assignments and the numbered Markdown list for start times. The filename prefix `02` belongs to barrel 51, so neither sort order nor fuzzy matching was used.
- Copied 77 MP3 and 13 FLAC originals byte-for-byte, measured durations and safe gain, and updated the active show files in the workspace and packaged Windows copy. Background, jingles, and game history were preserved.
- Browser verification: Preflight found 90/90 files and seek points, MP3 and FLAC started at their requested positions for barrels 1, 3, 11, and 51, and the print sheet showed the updated catalog.

## 2026-12-01 — DJ reliability and Windows launcher (M7)
- Capture emergency Escape before search/editing/dialogs. Require a separate PFL output and stop preview on audio-device changes or Panic.
- Record called numbers after successful playback. Decode/seek/start failures surface on the console and return to background without marking an unplayed number.
- Preflight counts real media and labels soundcheck explicitly. Settings commit only after a successful server response; failed writes keep the editor open.
- Added `MusLoto.cmd` and a packaging script. Prepared `build/MusLoto` with its own Node runtime and show data. Verified Windows resolves the same Bun 1.3.8 inside and outside Codex; used portable Bun 1.4.5 with the frozen lockfile for packaging.
- Verification: 10/10 tests, lint, production build, Windows CMD startup and Playwright workflow, including a playable MP3 and a corrupt MP3. Physical outputs were not tested.

## 2026-11-30 — Audit Roadmap & Stage 1 Stabilization + DJ Ergonomics (M6)
- Recorded full codebase audit, industry benchmark, and scoped roadmap in `docs/ROADMAP_AND_AUDIT.md` (explicitly deferring `/display` graphic transition + last 5 barrels, pre-made card import with automatic horizontal/diagonal/full-card winner detection, and far-future `/host`; marking card generator & digital randomizer out of scope).
- Fixed all Stage 1 audio/state/server bugs: `elapsedFromCue` tracking on active song deck, async `playSongOnDeck` cancellation race (`playToken`), `bgVolume` stuck-at-zero flag, silent `N` in Panic + auto-advance BG state sync, 3rd `Esc` immediate Hard Kill during Panic, 2s `bannerSongNumber` linger decoupling, Prep mode PA hotkey lock, `MdImportModal` double-write, `/display` live theme reload on `show-updated`, and `prepare-media.ts` direct `ffmpeg` spawn + BG/jingles normalization.
- Made fonts 100% offline (`@fontsource/manrope`, `@fontsource/golos-text`, `@fontsource/jetbrains-mono` — 0 external CDN requests) and added minimal server hardening (`server.ts` in-memory `show.json` cache, payload validators, read-only `/display` WS isolation, Range stream error/close cleanup).
- Added practical DJ ergonomics: widened `NOW PLAYING` hero + live track note + 6-bar Master Peak VU meter, quick song search (`/`), right-click barrel menu (play / individual unmark / silent mark / edit), `T` hotkey for display titles, live PFL timecode + scrub slider + `Space` audition in Prep mode, editable `autoStopSec` + full timings + `/api/media-inventory` pickers in Cue Editor & Settings.
- Verification: 9/9 unit tests passing, `bun audit` 0 vulnerabilities, Playwright 1440×900 verified Live/Prep/Settings/Display with 0 console errors, 0 overflow, and 0 external font requests.

## 2026-11-30 — DJ Console Redesign in Google Material Design 3 (M3 Dark Tonal System)
- Replaced flat dark-navy bordered boxes across the DJ Console with an authentic Material Design 3 dark tonal surface hierarchy (`--md-sys-color-surface-container-lowest` through `highest`), seeded from Live-Audio Emerald (`primary`) and Warm Concert Gold (`tertiary`), plus M3 emphasized decelerate motion and custom M3 range sliders (`src/index.css`).
- Upgraded all console surfaces & components to M3 patterns: borderless tonal 90-barrel tiles (`rounded-xl`), M3 Segmented Button (`Шоу | Подготовка`), M3 Connected Split Button (`Табло | ↗`), stadium buttons (`rounded-full`), tactile jingle pads, Docked Bottom Sheet Cue Editor, and M3 `28px` Basic Dialogs with genuine M3 Switches (`Modals.tsx`).
- Browser verification (2 rounds at 1440x900): caught and fixed Background Deck text clipping behind the `B` button in `TopTransportBar.tsx` and centered M3 snackbar toasts cleanly below the Top App Bar; zero overflow and zero console errors.

## 2026-11-30 — In-App Display Tab Switcher (Preview Mode + Pop-Out Window)
- Added split button `[Табло | ↗]` in `TopTransportBar.tsx`: clicking «Табло» opens the live `DisplayPage` as an in-app tab overlay inside `ConsolePage.tsx` (keeping Web Audio, BroadcastChannel/EQ sync, and keyboard hotkeys running uninterrupted), while clicking the `↗` icon (or «В отдельном окне» inside the tab bar) preserves separate-window launch for dual-screen/projector use.
- Added `embedded` prop to `DisplayPage.tsx` so standalone `/display` remains unchanged while in-app tab fits 100% cleanly beneath the switcher strip.
- Verified in browser at 1440x900: switching Console ↔ Display keeps song playback & 32-band EQ live, hotkeys work directly while viewing Display, zero overflow and zero console errors.

## 2026-11-30 — Full Implementation & Verification Complete (M0–M5)
- Built full offline-first Express + WebSocket server (`server.ts`) with HTTP Range `206`/`416` media streaming, strict path confinement, atomic JSON persistence + 20 rolling backups, and `scripts/prepare-media.ts` CLI (EBU R128 `-16 LUFS` clamped by `-1.5 dBTP`).
- Implemented pure TS audio state machine (`src/engine/stateMachine.ts`), Web Audio engine (`src/engine/audioEngine.ts`) with 2+2 persistent decks, `AudioWorklet` 4ms lookahead peak limiter + fallback, PFL headphone cueing, HDMI output routing, and built-in Soundcheck synth.
- Built DJ Console (`/console`), Audience Projector Display (`/display`) with live 32-band EQ and themeable CSS tokens (`/theme/theme.json`), and A4 backup cheat sheet (`/print`).
- Browser verification (2 rounds at `1440x900` via Playwright CLI): caught and fixed toast overlap over Cue Editor, widened NOW PLAYING bar, exposed audio output selector at `xl+`, verified live `/console` ↔ `/display` sync, reload recovery, MD import modal, and 90-row `/print` sheet with zero console/page errors.
- Unit tests: 8/8 passing (`stateMachine.test.ts` + `mdParser.test.ts`), `bun audit`: 0 vulnerabilities.

## 2026-11-30 — Project Kickoff & Memory Harness Init
- Initialized `AGENTS.md` and `docs/` memory layout following approved implementation plan.
- Installed `zustand`, `ws`, `@types/ws`.
- Starting sequential execution from M0 (server, Range streaming, MD parser, prepare-media CLI).
