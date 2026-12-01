# Issues & Milestones Queue

| ID | Milestone | Status | Notes |
| :--- | :--- | :--- | :--- |
| M0 | Express server (HTTP Range, atomic JSON API, WS sync) + prepare-media CLI + MD parser | verified | Range 206/416, path confinement, atomic backups, 4/4 parser tests |
| M1 | Pure state machine + unit tests + Web Audio engine + AudioWorklet limiter + demo synth | verified | 4/4 state machine + 50-cmd stress tests, lookahead limiter + fallback |
| M2 | DJ Console `/console` (grid 9x10, keyboard controller, Panic, history, live/prep lock) | verified | Verified at 1440x900; RU/EN e.code hotkeys, double-tap guard, Ctrl+Z |
| M3 | Audience Display `/display` (90 barrels, Now Playing overlay, 32-band EQ, themeable) | verified | Verified zero-overflow 9x10 grid, live BroadcastChannel + WS reload sync |
| M4 | Jingles F1-F8 (`duck`/`solo`/`cut`), Cue Editor + PFL headphones, Preflight, CSV & A4 Print | verified | Verified F1-F8, Cue Editor, MD Import modal, A4 `/print` 90-row layout |
| M5 | Verification: unit tests, build/lint, real browser inspection (`/console` + `/display`) | verified | 8/8 unit tests, bun audit 0 vulns, 2 Playwright rounds, 0 console errors |
| M6 | Audit roadmap (`docs/ROADMAP_AND_AUDIT.md`) + Stage 1 bug fixes, offline fonts, minimal hardening & DJ ergonomics | verified | 9/9 unit tests, bun audit 0 vulns, Playwright verified Live/Prep/Settings/Display (0 errors, 0 CDN fonts) |

