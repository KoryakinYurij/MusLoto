# ADR-0002: New Year Audience Display Isolation, Projector Ergonomics & Offline Lyrics

- **Status:** Active
- **Date:** 2026-12-01
- **Applies To:** Milestones `M11`–`M15` (`src/display/`, `src/pages/DisplayPage.tsx`, `theme/`, `scripts/fetch-lyrics.ts`)

## Context
The DJ Console (`/console`), Web Audio engine, real 90-song catalog, and Windows packaging (`MusLoto.cmd` + `scripts/package-windows.ps1`) have been stabilized by a parallel agent workflow (`M7`–`M10`). The Audience Projector Display (`/display`) now needs a bespoke New Year visual redesign — warm projector-safe light palette, photorealistic studio spruce & golden bokeh background, gilded 90-barrel board, Three.js hero 3D barrel, fullscreen Now Playing takeover, and offline synchronized lyrics (`.lrc`) — to be executed sequentially by separate agents and reviewed milestone-by-milestone.

## Decisions
1. **Strict Module Isolation from DJ Console:**
   - All new Display components, shaders, 3D barrel scene, lyrics parser, and preview harness MUST live under `src/display/` with `src/pages/DisplayPage.tsx` as the thin entry point.
   - Display tasks MUST NOT modify DJ Console UI (`ConsolePage.tsx`, `TopTransportBar.tsx`, `ControlSidebar.tsx`, `BarrelGrid.tsx`, `CueEditorDrawer.tsx`, `Modals.tsx`), audio engine (`audioEngine.ts`, `stateMachine.ts`), or store (`useShowStore.ts`).
   - Only `M15` may make a minimal, surgical addition to `server.ts` (`MIME_BY_EXT` for `.lrc`/`.txt` and `media/lyrics` directory creation).
2. **Projector-Safe Warm Light Palette & Realistic New Year Direction:**
   - Base canvas MUST be warm cream/champagne beige (e.g. `#EAE2D5`–`#DFD5C3`) rather than blinding `#FFFFFF` or harsh dark-mode neon, keeping dimmed-room viewing comfortable.
   - Edge framing uses the pre-generated photorealistic studio spruce + warm golden bokeh image at `theme/new-year-bg.jpg` (served directly by Express at `/theme/new-year-bg.jpg` so the user can swap the image without rebuilding), leaving the center calm and uncluttered for legibility at 15–20 m.
   - Called barrels on the 10×9 grid are highlighted in saturated festive warm gold with high-contrast dark spruce/espresso numerals (`>= 4.5:1`).
   - Song titles and lyrics are always shown during playback (hidden-titles mode is explicitly deferred and out of scope for `M11`–`M15`).
3. **3D Hero Barrel & GPU Safety:**
   - Only the single hero barrel (right side during Now Playing) uses Three.js (`src/display/HeroBarrel3D.tsx`); the 90-barrel grid and typography remain crisp HTML/CSS/SVG.
   - Must implement `isSoftwareGl` detection (from WebGL2 renderer string), `afterDraw` loop pacing on software GL, `RoomEnvironment` PBR lighting, zero GC allocations per frame, zero `backdrop-filter` over WebGL, and a clean 2D fallback if WebGL2 fails.
   - Adding `three` / `@types/three` MUST update `bun.lock` cleanly with Bun 1.4+ so `scripts/package-windows.ps1` (`bun install --frozen-lockfile`) continues to pass.
4. **Offline-First Synced Lyrics (`media/lyrics/`):**
   - No copyrighted song lyrics may ever be hardcoded or committed in Git.
   - Synchronized `.lrc` (or plain `.txt`) files live locally in `media/lyrics/<n>.lrc` (ignored by Git under `media/`, automatically bundled into `build/MusLoto/media/` by `scripts/package-windows.ps1`).
   - Display estimates playback time autonomously via `cue + elapsed` from `/api/show`, and automatically locks to optional `currentTimeSec` if the Console sync stream provides it later.

## Invariants (Do Not Break)
- `/display` MUST NOT instantiate any `AudioContext` or emit sound (inherits ADR-0001).
- Zero external CDN requests (fonts, images, shaders, lyrics) during live show playback — 100% offline.
- `DisplayPage` MUST keep its `embedded?: boolean` prop working cleanly inside the Console's in-app Display tab without horizontal/vertical overflow.
- Existing `data-testid` anchors on `/display` (`audience-display-root`, `display-barrel-grid`, `display-barrel-<n>`, `display-active-number`, `display-active-title`, `display-eq-canvas`) MUST remain preserved so regression checks keep working.
