# New Year Audience Display (`/display`) — Atomic Agent Task Specs (`M11`–`M15`)

> **How to use this document (for executing agents & reviewer):**
> 1. Follow `AGENTS.md` Session Startup Protocol first (`AGENTS.md`, `docs/CONTEXT.md`, `docs/MEMORY.md`, `docs/decisions/INDEX.md`, `docs/decisions/0002-new-year-display-isolation-and-lyrics.md`, `docs/ISSUES.md`, top of `docs/WORKLOG.md`).
> 2. Execute **ONLY ONE** milestone per session (`open` → `in-progress` → `fixed-pending-review`). Do **NOT** mark `verified` — the reviewer agent marks `verified` after inspection.
> 3. **Strict Isolation Rule:** Do **NOT** edit DJ Console files (`ConsolePage.tsx`, `TopTransportBar.tsx`, `ControlSidebar.tsx`, `BarrelGrid.tsx`, `CueEditorDrawer.tsx`, `Modals.tsx`, `audioEngine.ts`, `stateMachine.ts`, `useShowStore.ts`). All Display modules live in `src/display/` + `src/pages/DisplayPage.tsx` + `theme/`.
> 4. **Testing without local audio files:** Remember `media/` is excluded from Git and `data/show.json` has `demoSoundcheckMode: false`. Use `/display?preview=1` (introduced in `M11`) or temporarily toggle soundcheck in-memory to verify every visual state in Playwright.
> 5. **Mandatory Verification before finishing each milestone:**
>    - `npm test` (all unit tests pass)
>    - `npm run lint` (`tsc --noEmit` passes)
>    - `npm run build` (`vite build` succeeds)
>    - Real browser inspection via Playwright at `1920×1080` and `1440×900` (and embedded tab check inside `/console`), 0 console errors, 0 external network requests, 0 overflow.
>    - Update `docs/ISSUES.md` status to `fixed-pending-review` and prepend a concise entry to `docs/WORKLOG.md`.

---

## Global Creative Direction (Applies to All Milestones `M11`–`M15`)

- **Theme:** Refined New Year Holiday Show (December corporate/banquet Musical Lotto).
- **Projector-Safe Surface Palette (Warm Light — NOT Blinding White):**
  - Base background: warm champagne/cream parchment (`#EAE2D5` center tapering softly to `#DDD2BF` edges — comfortable in dimmed halls, never `#FFFFFF`).
  - Primary typography & deep contrast accents: deep pine/spruce (`#153B2E`) and rich espresso charcoal (`#1F2420`) — minimum `4.5:1` contrast.
  - Festive gold accent: brushed warm gold / antique brass (`#C69538` / `#DFB459`) for called barrels, rings, and warm bokeh.
  - Secondary holiday accent (sparingly): muted cranberry red (`#8C2634`) for subtle ornament details & latest-called marker.
- **Visual Style:** Photorealistic studio spruce branches with warm golden bokeh fairy lights along the outer edges/corners (`theme/new-year-bg.jpg` — ALREADY GENERATED & ready at `/theme/new-year-bg.jpg`), paired with razor-sharp vector UI/SVG ornaments and one centerpiece Three.js wooden+brass 3D barrel.
- **No Artist Photos & No Hidden-Titles Mode:** Per client decision, artist photos are cancelled, song titles are shown as-is (no censorship), and hidden-titles (`T`) mode is out of scope for `M11`–`M15` — Display always shows Artist + Song Title + Lyrics during playback.

---

## M11 — New Year Background, Projector Palette, Snow Atmosphere & Preview Harness

**Goal:** Establish the isolated `src/display/` foundation, warm projector-safe New Year theme, photorealistic studio spruce + gold bokeh background, subtle atmospheric snowfall/bokeh particles, and a hidden Preview Sandbox so `M12`–`M15` can be crafted and verified independently without private MP3s.

### Scope & Deliverables
1. **Isolated Folder Structure (`src/display/`):**
   - `src/display/types.ts` — internal Display view state, theme extensions, preview mode types.
   - `src/display/NewYearBackdrop.tsx` — renders the pre-generated `16:9` photorealistic studio spruce + golden bokeh frame (`/theme/new-year-bg.jpg`, served directly from `theme/new-year-bg.jpg` by Express so the user can swap it without rebuilding) with a seamless warm-beige CSS radial-vignette fallback (zero broken image frames) + projector brightness trim CSS variable (`brightness` range `0.78`–`1.05`, default `0.95`).
   - `src/display/SnowCanvas.tsx` — lightweight 2D Canvas transparent overlay rendering slow, sparse, soft snow motes and warm golden bokeh flecks (`prefers-reduced-motion` compliant; automatically pauses or thins when reduced motion is preferred; zero layout thrashing).
   - `src/display/DisplayPreviewBar.tsx` — discreet developer/soundcheck toolbar **hidden by default** in live projector mode; opens ONLY via `?preview=1` URL query or pressing `Shift+P` on `/display`. Controls:
     - Scene state switcher: `Сетка (фон)` | `Песня + текст` | `Песня без текста`
     - Test barrel picker (`1`–`90`) & quick «Отметить 12 случайных» / «Сбросить тест» (preview-only local state, never mutates server `game-state.json`!)
     - Simulated EQ toggle (drives smooth realistic 32-band audio frames in preview)
     - Projector brightness slider (`80%`–`105%`, persisted in `localStorage` for venue calibration)
2. **Background Visual Asset (`theme/new-year-bg.jpg` — ALREADY PROVIDED):**
   - `/theme/new-year-bg.jpg` is already generated and saved in `theme/new-year-bg.jpg` (Express serves `/theme/*` directly from `theme/`, and `scripts/package-windows.ps1` bundles `theme/` automatically). Do **NOT** move it into `public/theme/` (Express `/theme/*` reads from `theme/`!).
   - Point `theme/theme.json` `background.type` to `"image"` with `background.mediaUrl: "/theme/new-year-bg.jpg"` and keep `value` as the warm-beige fallback gradient.
3. **Theme Config (`theme/theme.json`):**
   - Update `theme/theme.json` to the new `new-year-champagne-spruce` palette (keeping full backward compatibility with `DisplayTheme` in `src/types/show.ts`).
4. **Thin Wrapper (`src/pages/DisplayPage.tsx`):**
   - Wire `NewYearBackdrop`, `SnowCanvas`, and optional `DisplayPreviewBar` while preserving all existing sync (`LottoSyncClient`), `embedded` prop, fullscreen button, and `data-testid` attributes.

### Acceptance Criteria
- `/display` renders warm cream-beige New Year aesthetic (no harsh `#FFFFFF` glare, no dark cyberpunk neon) with spruce/gold edge framing and unobstructed calm center.
- `?preview=1` (or `Shift+P`) opens preview controls cleanly without mutating `data/game-state.json`; normal `/display` shows ZERO debug UI.
- Works identically standalone (`/display` at `1920×1080` and `1440×900`) and embedded inside `/console` tab.
- 0 console errors, 0 external CDN requests, 0 `AudioContext` instances on `/display`.

---

## M12 — Festive 90-Barrel Grid («Бегунки»), Gilded Called State & Last 5 Barrels Strip

**Goal:** Dedicate one focused pass to making the 10×9 grid of 90 barrels (`1`–`90`) and the «Last 5 Barrels» strip look unmistakably festive, tactile, luxury-grade, and readable from 20 meters away.

### Scope & Deliverables
1. **`src/display/BarrelBoard.tsx`:**
   - Clean 10×9 grid filling the safe center area inside the spruce-framed backdrop (never colliding with corner branches).
   - **Three crystal-clear barrel tile states (high contrast on warm beige):**
     - *Uncalled (`1..90`):* serene warm ivory/parchment token (`rgba(255, 250, 242, 0.72)`) with delicate warm-gold hairline border, subtle top inner highlight, and crisp muted pine/charcoal tabular numeral.
     - *Called (already drawn):* **saturated festive warm gold / gilded brass** token (rich warm gold gradient `#DFB153` → `#C48E2E`, crisp metallic bevel edge, subtle sparkle/starlight micro-detail in SVG, deep espresso/spruce bold numeral with `>= 4.5:1` contrast) — guests scan the board and instantly spot every called number!
     - *Latest called / Active:* elevated festive cranberry-gold or glowing champagne halo ring around the tile so the most recent number pops immediately.
   - Preserve `data-testid="display-barrel-grid"`, `data-testid="display-barrel-${n}"`, `data-called`, and `data-active`.
2. **`src/display/RecentBarrelsStrip.tsx` (Last 5 Called Barrels):**
   - Compact, refined strip in the header (or clean bottom safe bar) displaying up to the **5 most recently called barrel numbers** in chronological order (newest highlighted first) alongside clean unboxed `Выпало X из 90` typography (no cluttered pill badges).
   - Gracefully hides or shows a quiet invitation text when 0 barrels have been called yet.
3. **`src/display/FestiveOrnamentsSvg.tsx`:**
   - Handcrafted, high-precision inline SVG holiday accents strictly in the upper safe corners (e.g., 2–3 delicate hanging gold/cranberry ornaments on hairline threads with gentle CSS `transform` sway, `prefers-reduced-motion` aware). Must never cover header text or any barrel tile `1`–`90`.

### Acceptance Criteria
- All 90 tiles fit cleanly in `1920×1080`, `1440×900`, `1280×720`, and embedded `/console` tab with zero scrollbars and zero clipping.
- Visual distinction between uncalled, called (rich festive gold), and latest barrel is unmistakable at a glance.
- «Last 5» strip updates live as barrels are called or undone (`Ctrl+Z` / right-click unmark).
- Zero layout animations (animate `transform` and `opacity` only).

---

## M13 — Hero 3D Wooden Lotto Barrel (`Three.js`, Right Side)

**Goal:** Dedicate one focused pass exclusively to crafting a realistic, tactile, broadcast-quality 3D wooden Russian Lotto barrel in Three.js that dynamically renders any number `1`–`90` and glides smoothly onto the right side of the screen.

### Scope & Deliverables
1. **Dependencies:**
   - Install `three` and `@types/three`.
   - Ensure `bun.lock` is updated cleanly using Bun 1.4+ so Windows packaging (`scripts/package-windows.ps1` with `bun install --frozen-lockfile`) remains 100% green.
2. **`src/display/barrel3dGeometry.ts` (Pure procedural 3D builder + textures):**
   - Composite multi-part `THREE.Group` (at least 6 distinct parts — NEVER a single primitive cylinder!):
     1. Turned natural birch/beech wooden barrel body (`LatheGeometry` with authentic slightly curved barrel waist, chamfered shoulders, and carved decorative grooves).
     2. Procedural warm wood-grain `CanvasTexture` (albedo in `SRGBColorSpace` + subtle roughness variation map, max anisotropy).
     3. Recessed cream/ivory top & bottom end-cap faces with thin engraved dark-gold rings.
     4. Two turned brushed-brass/antique-gold decorative bands (`metalness: 0.9`, `roughness: 0.22`) hugging the barrel shoulders.
     5. Crisp, large, high-contrast dynamic number badge (`1`–`90`) on the front/top bevel face using a high-DPI `CanvasTexture` (`SRGBColorSpace`, max anisotropy) — cleanly regenerated & old texture `.dispose()`d whenever the barrel number changes!
     6. Optional subtle festive touch: delicate pine-gold collar glint / warm studio contact shadow plane beneath the barrel (`transparent: true, depthWrite: false`).
3. **`src/display/HeroBarrel3D.tsx`:**
   - Dedicated isolated `<div ref={mountRef} />` WebGL container with `alpha: true` (transparent background so it floats naturally over the warm New Year backdrop!).
   - Studio PBR lighting: `RoomEnvironment` via `PMREMGenerator` + warm directional key light + cool sky/ground `HemisphereLight` + subtle rim light; `ACESFilmicToneMapping`, `SRGBColorSpace`.
   - **Mandatory Performance & Software-WebGL Safety:**
     - Detect `isSoftwareGl` via WebGL2 renderer string (`SwiftShader|llvmpipe|softpipe|Software|Basic Render`).
     - Cap pixelRatio (`isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)`), disable heavy shadowMap on software GL, pace continuous loop with `afterDraw` (`fenceSync` + 80ms pause) on software GL.
     - Zero `new THREE.Vector3()` / GC allocations inside the render loop.
     - Smooth spring/damped entrance glide (`THREE.MathUtils.damp`) when a new barrel number appears + gentle continuous floating tilt/oscillation + subtle bass-driven golden rim pulse driven by live `eqEnergyRef` (no React re-renders per frame!).
     - Clean `renderer.dispose()` and geometry/material/texture disposal on unmount.
     - Graceful 2D handcrafted SVG wooden barrel fallback if WebGL2 fails to initialize.
   - **Strict Rule:** ZERO CSS `backdrop-filter` / `backdrop-blur` anywhere over or intersecting the WebGL canvas.

### Acceptance Criteria
- Number `1`–`90` (including single-digit `7` and wide double-digit `88`) is razor-sharp, centered, and readable from 15–20 m away.
- Barrel looks like a real turned luxury wooden+brass lotto barrel under studio light, not a flat cartoon primitive.
- Switching numbers smoothly updates the texture with zero GPU memory leaks.
- Runs smoothly in Chromium (including software WebGL headless verification) without freezing screenshots or main thread.

---

## M14 — Fullscreen «Now Playing» Stage Takeover & Transition Choreography

**Goal:** Orchestrate the broadcast-style transition between the 90-barrel board and the fullscreen Now Playing scene using the exact layout requested by the client (NO artist photo; Top-Left Artist+Title, Bottom-Left spacious Lyrics slot, Right Hero 3D Barrel).

### Scope & Deliverables
1. **Smooth Two-State Stage Transition (`src/pages/DisplayPage.tsx` + `src/display/NowPlayingStage.tsx`):**
   - **Grid → Song (`bannerVisible === true`):**
     - The 90-barrel grid smoothly recedes to the background (`scale(0.92)`, low opacity ~`0.12–0.16`, slight downward drift — **compositor `transform` + `opacity` only**, NO heavy `filter: blur()` over WebGL!) so the warm New Year spruce backdrop breathes cleanly.
     - The fullscreen Now Playing stage enters smoothly (~`450ms` cubic-bezier):
       - **Left Column (~60% width, flex column):**
         - **Top-Left Header Zone:**
           - Artist name (refined uppercase-free editorial typography in deep spruce/warm bronze, crisp contrast).
           - Monumental Song Title (`clamp(2.5rem, 4.6vw, 4.75rem)`, `Manrope` bold, `text-wrap: balance`, deep pine-charcoal `#153B2E` — instant read across the room).
           - Refined festive 32-band Canvas equalizer (`data-testid="display-eq-canvas"`) styled as sleek warm-gold-to-spruce rounded bars / wave right underneath the title.
         - **Bottom-Left Lyrics Zone (largest remaining space, `flex-1`):**
           - Ready host slot for `M15` synced lyrics (`LyricsPanel`), with an elegant placeholder/demo state in `?preview=1` mode.
           - **Graceful Fallback when NO lyrics exist:**
             - When a song has no `.lrc`/`.txt` file: vertically centers Artist + Title + taller festive equalizer harmoniously in the left column so there is no dead void.
             - *(Hidden-titles mode is explicitly out of scope for now — always show Artist + Title when a song plays.)*
       - **Right Column (~40% width, full height):**
         - Renders `HeroBarrel3D` (`M13`) at hero scale + clean `data-testid="display-active-number"` accessibility/fallback binding.
   - **Song → Grid (`bannerVisible === false`):**
     - Now Playing glides out smoothly; 1–90 grid glides back to 100% scale & full clarity, briefly emphasizing the newly gilded barrel tile.
   - Use `motion` (already in `package.json`) or clean CSS compositor transitions (`transform`, `opacity`), respecting `prefers-reduced-motion`.

### Acceptance Criteria
- Transition between Grid and Now Playing feels smooth, deliberate, and TV-show quality (no abrupt pop-in, no layout shift).
- Both layouts look intentionally balanced at `1920×1080` and `1440×900`:
  1. Song playing + lyrics present (top-left title, bottom-left lyrics, right 3D barrel)
  2. Song playing + no lyrics (balanced centered left title/EQ + right 3D barrel)
- Preserves all required `data-testid` anchors (`display-now-playing-overlay`, `display-active-number`, `display-active-title`, `display-eq-canvas`).

---

## M15 — Offline Synced Lyrics Engine (`.lrc`) + LRCLIB Fetch CLI

**Goal:** Enable smooth, sing-along karaoke-style lyrics in the bottom-left zone synchronized to each song's `cue` start second — 100% offline during live shows — plus a one-time CLI tool that pulls `.lrc` files from open `lrclib.net` for the real 90-song catalog in `data/show.json`.

### Scope & Deliverables
1. **Pure TypeScript LRC Parser & Sync Engine (`src/display/lyricsParser.ts` + `src/display/lyricsParser.test.ts`):**
   - Pure TS (zero DOM imports); wire `src/display/lyricsParser.test.ts` into `package.json` `"test"` script.
   - Parses standard `.lrc` format: `[mm:ss.xx]` / `[mm:ss.xxx]` / `[mm:ss]`, multiple timestamps on one line (`[00:45.00][01:30.00] Chorus`), `[offset:±ms]` tag, metadata headers (`[ar:]`, `[ti:]`), and plain-text fallback (lines without timestamps).
   - Helper `getActiveLyricIndex(lines, currentTimeSec)` returning active line index with slight configurable lookahead (e.g. `+0.25s` so the room starts singing on beat!).
   - Unit tests covering: standard LRC, multi-timestamp chorus expansion, positive/negative `[offset:]`, plain-text fallback, and cue-offset playback (e.g. starting at `cue = 41s` immediately highlights the line active at `41s`!).
2. **Minimal Server Support (`server.ts` — ONLY 3 lines!):**
   - Add `'.lrc': 'text/plain; charset=utf-8'` and `'.txt': 'text/plain; charset=utf-8'` to `MIME_BY_EXT`.
   - Ensure `path.join(MEDIA_DIR, 'lyrics')` is created in `ensureDirectories()`.
   - Existing `/media/*` confined route will automatically serve `/media/lyrics/<n>.lrc` (and `/media/lyrics/<n>.txt`) offline with zero extra endpoints!
3. **Display Karaoke Lyrics Component (`src/display/LyricsPanel.tsx`):**
   - Fetches `/media/lyrics/${song.n}.lrc` (with silent fallback to `.txt` or `null` on 404 — zero noisy console errors!).
   - Timing source:
     - Autonomous mode (works with zero Console edits): reads `song.cue` from `/api/show` and advances `currentTime = cue + elapsedSec` smoothly on `requestAnimationFrame` while `playbackPhase === 'song'`.
     - Forward-compatible lock: if `DisplaySnapshot` or `EQ_FRAME` later includes an optional `currentTimeSec?: number`, smoothly syncs to exact deck time.
   - Apple-Music / Yandex-Music style sing-along presentation:
     - Shows a focused 4-line window (1 previous dimmed line, **1 large crisp high-contrast active line**, 2 upcoming preview lines) with smooth vertical glide (`transform: translateY(...)`) and soft top/bottom opacity fade.
     - Plain-text fallback: gracefully scrolls/displays the chorus stanza cleanly.
4. **Offline Lyrics Prep CLI (`scripts/fetch-lyrics.ts`):**
   - Reads `data/show.json` (leveraging the exact `artist`, `title`, and measured `duration` for all 90 real tracks!).
   - Queries `https://lrclib.net/api/get` (with fallback to `/api/search`) using a polite `User-Agent` and ~250ms throttle between requests.
   - Supports flags: `--only 1,19,80`, `--force` (overwrite existing), `--dry-run`.
   - Writes synced `.lrc` (or `.txt` if only plain lyrics found) to `media/lyrics/<n>.lrc` (or `<n>.txt`).
   - Prints a clean summary report + writes `data/lyrics-report.md` listing:
     - Synced `.lrc` matched (count)
     - Plain text only (count)
     - Not found (exact barrel numbers + artist/title)
     - Remixes/edits detected (e.g. barrel #31 `redrum`) flagged for quick manual `[offset:]` check during rehearsal.
   - **Never commits copyrighted lyrics into Git** (`media/` is already gitignored, and `scripts/package-windows.ps1` already copies `media/` into `build/MusLoto/`!).

### Acceptance Criteria
- `npm test` passes including all new `lyricsParser.test.ts` cases.
- Starting a track at `cue = 41s` immediately displays and highlights the line corresponding to `00:41`, smoothly advancing line-by-line in time.
- Missing `.lrc` file produces zero uncaught errors and gracefully collapses into the balanced no-lyrics layout (`M14`).
- `scripts/fetch-lyrics.ts --only 1,19,80 --dry-run` verifies LRCLIB querying cleanly.
- `npm run lint` and `npm run build` pass cleanly; Windows `package-windows.ps1` compatibility preserved.
