# Operational Memory

- **Fonts & Cyrillic:** Use `Manrope`, `Golos Text`, and `JetBrains Mono` for full native Cyrillic glyph coverage (avoid Latin-only fonts like `Outfit`/`Plus Jakarta Sans` on Russian labels).
- **Web Audio fades:** Never pass an unscaled `[1..0]` curve to `setValueCurveAtTime` after `cancelAndHoldAtTime` — always scale from analytically tracked current gain to target gain with a `+5ms` start offset, and enforce `>= 10ms` micro-ramp on punch starts.
- **Hidden-tab immunity:** Schedule post-fade deck pause and background return on the Web Audio clock via silent `ConstantSourceNode.stop(targetTime)` + `.onended` rather than `setTimeout`.
- **Media seek race:** Always wait for `loadedmetadata` (`readyState >= 1`) before setting `audio.currentTime = cue`, guarded by a generation token so rapid digit presses cleanly cancel stale pre-warms.
- **Atomic persistence:** Always write `data/show.json` and `data/game-state.json` via `*.tmp` + `rename` with rolling backups (max 20).
- **100% Offline Fonts:** Fonts (`Manrope`, `Golos Text`, `JetBrains Mono`) are bundled locally via `@fontsource/*` in `src/main.tsx`; never re-introduce external Google Fonts `<link>` tags in `index.html`.
- **Prep Mode Safety:** Live PA keyboard shortcuts (`0–9`, `Enter`, `Space`, `B`, `N`, `R`, `T`, `F1–F8`, `Ctrl+Z`) are locked in `workspaceMode === 'prep'`; `Space` in Prep toggles headphone PFL only.
- **PFL & Panic:** PFL requires a confirmed explicit output separate from PA. Escape is handled before search and dialogs so they cannot suppress double-Escape Panic.
- **Windows runtime:** Bun 1.4+ is required when installing from the v2 lockfile. The double-click bundle uses its own Node executable and stores its own show and game state.
- **Roadmap & Future Scope:** See `docs/ROADMAP_AND_AUDIT.md` for deferred `/display` graphic redesign (smooth grid→single-barrel transition + last 5 barrels), pre-made card auto-winner verification (line/diagonal/full card), and explicit out-of-scope decisions (no card generator, no digital randomizer).

