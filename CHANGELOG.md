# Changelog

All notable changes to **ScratchJr Reborn**. The repo is developed on
`master`; releases are tagged `vX.Y.Z` and built by CI.

## [Unreleased]

### Security & Resilience Hardening
- **Tauri / Rust (`src-tauri/src/io.rs`, `db.rs`, `commands.rs`, `src/tauriClient.js`)**:
  - Hardened `safe_app_path` and `safe_media_path` with strict normalization, component/null-byte checks, canonical symlink containment, and fail-closed `app_root` resolution.
  - Hardened `get_audio_data` to validate allowed audio extensions before filesystem reads and prioritize bundled `sounds/`.
  - Switched `write_file`, `new_in_dir`, `save_backup`, and `restore_backup` to atomic fsync+rename without pre-deleting live files or backups; added `save_backup_throttled()` (2s interval) for `database_stmt`.
  - Enforced 50 MB export payload bounds, hardened filename sanitization (control chars, dots/spaces, Windows reserved names), and offloaded export dialogs/writes to `spawn_blocking`.
  - Stripped data URL prefixes before MD5 hashing in `set_media`, deduplicated extensions in `set_media_name`, escaped SQL `LIKE` wildcards in `clean_assets`, rejected `null`/`bool` row IDs on `update`/`delete`, propagated `rows.next()` errors, and gated `tauriClient.js` fetch fallbacks with `isSafeRelativeAppPath`.
- **Android / Kotlin (`WebSecurityUtils.kt`, `MainActivity.kt`, `AndroidDatabaseManager.kt`, `AndroidBridge.kt`, `IoUtils.kt`)**:
  - Added strict `isAppAssetOrigin` and hardened `isAppAssetUrl` (`https`, default port, no userInfo, `/assets/` prefix, traversal/`%2e`/`%5c` rejection), gating navigation, `shouldInterceptRequest` (returning 404 on asset miss), and `onPermissionRequest`.
  - Tightened `AndroidDatabaseManager` intent validation, replaced `CONFLICT_REPLACE` on insert with `db.insert`, added atomic copy-based backup rotation in `saveProjectFile`, rejected unsafe names in `mediaFilePath`/`removeProjectFile`, escaped `LIKE` wildcards, and added startup corruption recovery/quarantine.
  - Checked `saveProjectFile` return values in `io_setmedia`/`io_setmedianame`, added `.m4a`/`.aac` support and data URL stripping in `io_getAudioData`, synchronized audio playback temp-file lifecycle and explicit cleanup, enforced 50 MB bounds and PNG prefix checks on exports, hardened filename sanitization, and fixed integer overflow in `IoUtils.readBounded`.
- **Electron (`db-intents.ts`, `path-utils.ts`, `window-lifecycle.ts`, `database.ts`, `data-store.ts`, `ipc-handlers.ts`, `preload.ts`, `electronClient.js`)**:
  - Tightened `parseDbIntent` (`items: []` → `*`, cross-op key rejection, finite numeric/string IDs, strict clause shapes) and added `realpathSync` symlink containment in `validateFilePath` and `isAppFileUrl`.
  - Removed bare `file://`/`file:///` allowance from `isAppFileUrl`, guarded redirects/frame navigations, fixed permission-check origin fallback order, and added `closeInProgress` guard with deduplicated fallback save.
  - Added `isSafeMediaName`, atomic `fsyncSync` temp writes, migration deduplication, timer cleanup on `close()`, `flushPendingSave(): boolean`, corrupt DB quarantine before `save()`, constructor callbacks for startup recovery/reset notifications, and fail-closed escaped-`LIKE` `mediaInUse`.
  - Chained `finishInit` inside `_dbInitPromise`, closed previous DB and null-guarded window in `restoreProjects`, exposed `onDatabaseCorruptedReset` with unsubscribe returns from all preload listeners, hardened IPC export/audio/lang/media handlers.
- **Web / PWA & Host Loader (`src/hostClient.js`, `src/app/sw.js`, `src/browserClient.js`)**:
  - Added double-load guard, removed substring `tauri.localhost` matching, and checked `isTauri` before `window.scratchjr` in `hostClient.js`.
  - Hardened service worker fetch handling with strict `URL` parsing, same-origin checks, pathname regex matching, and `response.type === 'basic'` cache filtering.
  - Hardened `browserClient.js` with fail-closed Web Lock timeout, `pageshow` bfcache re-acquire, read-only enforcement on secondary tabs, DB integrity check/quarantine/`db_bytes_bak` recovery/load-error fail-safe, bounded `initSqlJs` polling, strict intent validation, `isSafeRelativeAppPath` fetch guards, real `io_cleanassets` GC, full `io_getAudioData`, and hardened exports.

## [v2.19.0] - 2026-12-31

**Minor Release: Pre-Reader Rainbow Xylophone (`playnote`) Block, Playable Glissando Mini-Xylophone Popover, Polyphonic Web Audio Synth, Green Sound Palette Overflow Fix, and Blocks Guide Bugfix.**

### Features
- **Pre-Reader Rainbow Xylophone / Play Note `playnote` Block (`src/app/src/editor/blocks/Notes.ts`, `src/app/src/utils/XylophoneSynth.ts`, `BlockSpecs.ts`, `Menu.ts`, `BlockArg.ts`, `Palette.ts`, `Prims.ts`, `Sprite.ts`, `Stage.ts`, `ScratchJr.ts`, `Scripts.ts`, `editor.css`)**:
  - Added the Green Sound `playnote` block leftmost before `Pop` with an 8-note C-major octave (`C4`–`C5`) using 8 distinct rainbow colors (Red, Orange, Yellow, Green, Cyan, Blue, Purple, Pink) and a double-note + star marker on high `C5`.
  - Added 8 custom sanitizer-clean flat-vector SVG block icons (`src/app/assets/blockicons/Note_C4.svg`–`Note_C5.svg`) pairing color-matched notes with a graduated vertical pitch/bar-height cue inside a crisp white sticker outline for high contrast and color-vision accessibility.
  - Added a playable horizontal 8-bar rainbow xylophone popover (`.menustyle.green.xylo-menu`) with graduated bars on a wooden rail, zero letter labels, **glissando swipe** across bars, live character bop + floating `♪` preview when idle, single-undo batching on close, tap-outside / `Escape` / double-tap-same-bar close behavior, and instant `C4` chime discovery when tapping `playnote` in the palette.
  - Added a pure Web Audio polyphonic toy-xylophone / marimba synthesizer (`XylophoneSynth.ts`) routed through a master `DynamicsCompressorNode` limiter so simultaneous multi-sprite chords never clip, with graceful no-op fallback when `AudioContext` is absent and smooth ~30ms fade-out on Stop / Reset / Page Switch / Editor Exit.
  - Scaled one-beat duration with `setspeed` (`Slow`: 24 ticks / ~0.77s, `Medium`: 12 ticks / ~0.38s, `Fast`: 6 ticks / ~0.19s) with natural ring-out into the next block.
  - Rendered transient non-interactive floating rainbow `♪` particles (`.note-float-particle`) on `page.div` — completely independent of `Sprite.balloon` so `say`/`emote` bubbles and `ontouchcolor` are never disturbed — plus a gentle rhythmic bounce (`.note-sprite-bop`) on `sprite.img` (`prefers-reduced-motion` compliant). Hidden sprites still play audio without emitting floating notes for invisible background music.
  - Added native 12-language localization (`en`, `ca`, `de`, `es`, `fr`, `it`, `ja`, `nl`, `pt`, `sv`, `th`, `zh-cn`), engine docs (`docs/engine.md`), in-app Blocks Guide entry (`src/app/inapp/blocks.html`, `src/app/src/entry/inapp.ts`), and unit test suite (`tests/unit/playnote-block.test.js`).

### How to Use Rainbow Xylophone
1. **Add the block**: Open the **Green Sound** category tab and tap or drag the **Play Note** block (far left, defaults to red low C).
2. **Jam & pick a note**: Tap the yellow dropdown arrow on the block to open the horizontal 8-bar rainbow xylophone. Tap any bar or **swipe across the bars** for a glissando—your character bounces and sends up a matching floating `♪` while the bar plays live. Tap outside, press `Escape`, or tap the active bar again to close.
3. **Compose melodies**: Chain **Play Note** blocks together and use **Set Speed** (`Slow`, `Medium`, `Fast`) to change the tempo! Use **Hide** on a character to play invisible background music while other characters act out your story.

### Bug Fixes
- **Green Sound Palette Overflow & Sound Library Mic Decoupling (`src/app/src/editor/ui/Palette.ts`)**:
  - Applied adaptive `fitRatio` spacing across `playnote`, sprite sounds, Record, and Add Sound slots so up to 6 sprite sounds fit cleanly without clipping, and decoupled `#addsoundslot` from `Record.available` so the Sound Library stays accessible on devices without microphone access.
- **In-App Blocks Guide Missing `Color`/`Fade` Crash & Duplicate IDs (`src/app/inapp/blocks.html`, `src/app/src/entry/inapp.ts`)**:
  - Added the missing `BLOCKS_COLOR` and `BLOCKS_FADE` entries in the Purple Looks table so `inappBlocksGuide()` no longer throws a `TypeError` before populating Sound/Control/End descriptions, removed duplicate `BLOCKS_RANDOM_PAGE` IDs from the Red End table, and added null-safe DOM guards.

## [v2.18.0] - 2026-12-10

**Minor Release: Pre-Reader Crayon / Draw Trail Block, 9 Custom Vector Icons, Grow/Shrink Stroke Scaling, `ontouchcolor` & PNG Export Integration, and Async Icon Load Clobbering Fix.**

### Features
- **Pre-Reader Crayon / Draw Trail `crayon` Block (`src/app/src/editor/blocks/Crayons.ts`, `BlockSpecs.ts`, `Menu.ts`, `Page.ts`, `Sprite.ts`, `Prims.ts`, `Stage.ts`, `Project.ts`, `Scripts.ts`)**:
  - Added the Pink Looks `crayon` block after `fade` with a zero-keyboard 3×3 visual picker (`Red`, `Orange`, `Yellow`, `Green`, `Blue`, `Purple`, `Rainbow`, `Off`, `Clear`), keeping the 6-category palette bar uncluttered.
  - Added 9 custom ScratchJr-style flat-vector SVG block icons (`src/app/assets/blockicons/Crayon_*.svg`).
  - Rendered crisp 2× HiDPI (`960×720`) rounded trails on a dedicated non-interactive `Page.trailCanvas` layer directly beneath sprites, with stroke width scaling dynamically with `Grow`/`Shrink` (`3px`–`14px`, `6px` default), smooth distance-based rainbow hue cycling, immediate starting-dot feedback, hidden-sprite ("invisible artist") support, clean stage edge-wrap splitting, `Home` teleport preservation, automatic page wipe + crayon reset on `Green Flag` / `Reset` / page switch, and full compositing into `ontouchcolor` and Stage PNG export.
  - Added native 12-language localization (`en`, `ca`, `de`, `es`, `fr`, `it`, `ja`, `nl`, `pt`, `sv`, `th`, `zh-cn`), in-app Blocks Guide entry (`src/app/inapp/blocks.html`, `src/app/src/entry/inapp.ts`), engine docs (`docs/engine.md`), and unit test suite (`tests/unit/crayon-block.test.js`).

### How to Use Crayon Trail
1. **Add the block**: Open the **Pink Looks** category tab and drag the **Crayon Trail** block (far right, defaults to Red) into your script.
2. **Pick a mode**: Tap the yellow dropdown arrow on the block to open the 3×3 visual picker:
   - **Solid Colors** (`Red`, `Orange`, `Yellow`, `Green`, `Blue`, `Purple`): Draws a bright rounded trail calibrated for `Start on Touching Color`.
   - **Rainbow**: Smoothly cycles through rainbow hues as the character moves (and cycles hue on each standalone dot).
   - **Crayon Off (`⊘`)**: Lifts the crayon so the character can move without leaving a line while keeping existing artwork on stage.
   - **Eraser (`Clear`)**: Wipes all drawings on the current page and lifts the character's crayon Off.
3. **Draw & erase with scripts**: Snap movement blocks after Crayon—for example, `[Green Flag] → [Rainbow Crayon] → [Right 8] [Up 6] [Left 8] [Down 6]` draws a rainbow rectangle, and `[On Tap] → [Eraser]` lets you tap the character to clear the page.
4. **Creative combinations**: Pair with **Grow / Shrink** for jumbo-crayon or fine-pencil line widths, **Hide** for an invisible artist, **Start on Touching Color** for draw-your-own-maze or obstacle games, and **Home** to teleport back without leaving a slash across the stage (**Green Flag** and **Reset** clear the page for a fresh run).

### Bug Fixes
- **Shared Block Icon Async `onload` Clobbering Fix (`src/app/src/editor/blocks/BlockArg.ts`, `Menu.ts`)**:
  - Switched single-property `onload = ...` assignments on cached `BlockSpecs.getImageFrom(...)` images in `BlockArg.drawChoice`, `BlockArg.closePictureMenu`, and `Menu.addImageToDropDown` to `addEventListener('load', ..., { once: true })` with `naturalWidth || width || 76` fallback dimensions, preventing concurrent blocks and dropdown menus from overwriting each other's load callbacks and leaving blank block faces.

## [v2.17.0] - 2026-12-02

**Minor Release: Pre-Reader Expressive Storytelling `emote` Block, Custom Vector Emote Art, Character Micro-Reactions, and Touch Picker Support.**

### Features
- **Pre-Reader Expressive Storytelling `emote` Block (`src/app/src/editor/blocks/Emotes.ts`, `BlockSpecs.ts`, `Prims.ts`, `Sprite.ts`, `Menu.ts`, `BlockArg.ts`)**:
  - Added the Pink Looks `emote` block next to `say` with a zero-keyboard 3×3 visual picker (`Happy`, `Love`, `Laugh`, `Surprised`, `Sad`, `Sleepy`, `Idea`, `Question`, `Celebrate`).
  - Added 18 custom ScratchJr-style vector assets (`src/app/assets/blockicons/Emote_*.svg` mini-bubble block icons and `src/app/assets/emotes/*.svg` borderless stage bubble art).
  - Rendered a clean white rounded stage picture bubble (`dataset.kind = "emote"`) with dynamic pointer-tail tracking, matching character and icon CSS micro-animations (`prefers-reduced-motion` compliant), ~1.8s beat-by-beat pacing, and ~0.9s live idle preview on dropdown selection.
  - Added primary touch/pen `pointerdown` support to `Menu.ts` dropdown tiles and documented the block in `src/app/inapp/blocks.html`.

## [v2.16.0] - 2026-11-26

**Final Stable Release: CI Quality Gates, TypeScript Static Analysis (`oxlint`), Security & Cross-Host Parity Hardening, and Production Asset Optimization.**

### CI & Quality Gates
- **PR & `master` CI Workflow (`.github/workflows/ci.yml`)**:
  - Added SHA-pinned CI jobs running on pull requests and pushes to `master`: `js-and-web` (lockstep check, lint, typecheck, Vitest, main build, web build, and headless `smoke-web.js`), `rust-tauri` (`cargo test` on Windows), and `android-unit` (`./gradlew testDebugUnitTest`).
  - Gated `.github/workflows/deploy-pages.yml` on `check:versions`, `lint`, `typecheck`, `npm test`, and `smoke-web.js` before publishing GitHub Pages.
  - Added `./gradlew testDebugUnitTest` to `.github/workflows/build-android.yml` and added `ci.yml` to the 40-char SHA-pin enforcement test in `tests/unit/audit-remediation.test.js`.
- **Unified 9-Target Version Lockstep Checker (`scripts/check-version-lockstep.js`)**:
  - Consolidated release version verification across `package.json`, `package-lock.json`, `version.json`, `src/app/settings.json`, `src/app/sw.js`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, `android/app/build.gradle.kts` (`versionName` + `versionCode`), and `docs/index.html` (with `tests/unit/version-lockstep.test.js`).
- **Package & Advisory Hygiene (`package.json`, `package-lock.json`)**:
  - Marked root `package.json` `"private": true` and resolved all 6 moderate dev-dependency audit advisories (`0 vulnerabilities`).

### Static Analysis
- **Full TypeScript & JS Linting (`oxlint` + `eslint`)**:
  - Added `oxlint@^1.95.0` and `.oxlintrc.json` to lint all 88 `.ts` and `.js` files under `src/`, with strict `eqeqeq`, `guard-for-in`, `no-shadow`, and `import/no-cycle` enforcement on backend, shared lib, and host-adapter modules.
  - Resolved all 54 surfaced correctness diagnostics across the renderer and platform layers (`oxc/erasing-op`, `no-unassigned-vars`, `unicorn/no-new-array`, `radix`, `no-useless-escape`, `default-case`, and unused parameters).

### Security & Cross-Host Parity
- **SVG Sanitizer Hardening & Coverage (`src/app/src/utils/svgSanitizer.ts`, `tests/unit/svg-sanitizer.test.js`)**:
  - Restricted `href`/`xlink:href` data URIs strictly to raster formats (`png`, `jpeg`, `gif`, `webp`, `bmp`), blocking `data:image/svg+xml`, and stripped unsafe inline `style` values (`expression(`, `javascript:`, `vbscript:`, `@import`, and non-local `url(...)`).
  - Added dedicated unit tests including a smoke verification pass over real bundled SVGs in `src/app/svglibrary/`.
- **Desktop Audio Recording `waitForStop()` Parity (`src/electronClient.js`, `src/tauriClient.js`)**:
  - Aligned `recordsound_recordclose` on Electron and Tauri with Web/Android by awaiting `waitForStop()` and returning a `Promise` wrapping `FileReader` + `io_setmedianame` persistence.
- **Tauri v2 Release Hardening & Typed Events (`src-tauri/Cargo.toml`, `src-tauri/src/lib.rs`, `src-tauri/src/io.rs`, `src/tauriClient.js`)**:
  - Moved `tauri/devtools` behind an opt-in Cargo `devtools` feature so release binaries omit DevTools.
  - Replaced `w.eval(...)` window/menu callbacks with typed Tauri events (`scratchjr:app-close`, `scratchjr:import-project`, `scratchjr:export-project`, `scratchjr:export-stage`, `scratchjr:database-restored`, `scratchjr:restore-failed`) and guarded close fallback spawning with an `AtomicBool`.
  - Added Rust unit tests for close-guard idempotency, `safe_app_path`, and `clean_assets`.
- **Direct Browser Host Testing (`src/browserClient.js`, `tests/unit/browser-resilience.test.js`, `tests/unit/browser-intent-allowlist.test.js`)**:
  - Exported `createBrowserClient` from `src/browserClient.js` (keeping classic `<script>` auto-init unchanged) and replaced regex-scraping/`Function()` eval and mock-only resilience tests with direct tests against real `browserClient.js` code.

### Build & Asset Optimization
- **Production Minification & Clean Staging (`scripts/build-renderer.js`, `build-web.js`, `build-android-assets.js`, `package-and-zip.js`, `tauri.conf.json`)**:
  - Enabled `minify: true` and `sourcemap: false` for production `--prod` / `NODE_ENV=production` builds (keeping dev sourcemaps intact) and cleaned `android/app/src/main/assets/www` before syncing assets so stale chunks and `.map` files never accumulate.
- **Asset Cleanup (`src/app/assets/paint/*.svg`, `src/icons/original/`)**:
  - Optimized the 12 oversized Illustrator 15 paint UI SVGs with `svgo` (`3,777.1 KB` → `1,992.7 KB`) while preserving `viewBox` and path geometry; removed unreferenced `src/icons/original/InstallerAnimation.sketch`.

## [v2.15.1] - 2026-11-09

**Patch Release: Windows Tablet & Touchscreen Pointer Event Support (`PR #18`), Primary-Pointer Guards, and Editor/Paint Touch Control Parity.**

### Bug Fixes & Touch Support
- **Windows Tablet & Touchscreen Pointer Event Support (`PR #18` by `@Git-Creatica`)**:
  - Added `touch-action: none` across global stylesheets (`base.css`, `paint.css`, `editor.css`, `lobby.css`, `home.css`, `thumbs.css`, `entry.css`, `editorlandscape.css`) to prevent OS-level scroll/pan gesture hijacking during touch dragging.
  - Enabled unified `PointerEvent` (`onpointerdown`, `onpointermove`, `onpointerup`, `onpointercancel`) handling across `Events.ts`, `Stage.ts`, `ScriptsPane.ts`, `Palette.ts`, `BlockArg.ts`, `Grid.ts`, `Page.ts`, `UI.ts`, `Paint.ts`, and `PaintAction.ts`.
  - Enforced primary-pointer (`evt.isPrimary`) guards and safe `pointercancel` cleanup (`Events.mouseUp` / `PaintAction.stopAction` / `Stage.mouseUp`) to prevent multi-touch coordinate jumps and orphaned drag elements.
  - Preserved touch interactivity for block dropdowns (`onmessage`, `message`, `setspeed`, `ontouchcolor`), sound library (`#addsoundslot`), category selector tabs, stage text boxes, grid overlay, character library (`#spritecc`), page thumbnails, Paint Editor costume name `<input>`, and Paint Editor Text Tool modal (`#painttextbackdrop`).
  - Added unit test suite `tests/unit/touch-pointer-support.test.js` (6 tests passing 100%).

### CI & Tooling
- **GitHub Actions Node 24 & Cache v2 Upgrade (`.github/workflows/*.yml`)**:
  - Upgraded SHA-pinned GitHub Actions across `build-release.yml`, `build-android.yml`, and `deploy-pages.yml` to native Node 24 (`using: node24`) and Actions Cache v2 releases (`actions/checkout@v7.0.1`, `actions/setup-node@v7.1.0`, `actions/setup-java@v6.2.0`, `gradle/actions/setup-gradle@v6.4.1`, `actions/upload-artifact@v7.0.2`, `actions/download-artifact@v8.0.2`, `softprops/action-gh-release@v3.0.4`, `swatinem/rust-cache@v2.9.3`, `actions/configure-pages@v6.0.0`, `actions/upload-pages-artifact@v5.0.0`, `actions/deploy-pages@v5.0.1`), resolving Node.js 20 deprecation warnings, `setup-java v4` deprecation notices, and legacy Cache v1 HTTP 400 errors.

## [v2.15.0] - 2026-10-26

**Minor Release: Kid-Friendly Tactile Sketchboard & Sticker-Book UI/UX Overhaul, Multi-Resolution Responsive Scaling, and Adaptive Palette & Storyboard Layout.**

### UI & UX
- **Kid-Friendly Tactile Sketchboard & Sticker-Book UI/UX Overhaul**:
  - **Sticker-Book Lobby Overhaul**:
    - Introduced `#lobby-toolbar` mounted in `.inner` before `#scrollarea`, containing an icon-first real-time search input with clear button and sort toggle (Recent vs Alphabetical A–Z).
    - Responsive CSS grid layout for `.scrollarea` ensuring cards adapt smoothly across tablet, mobile, and wide desktop viewports.
    - Tactile sticker cards with die-cut rounded borders, soft paper drop shadows, and hover elevation physics.
    - True scene badge (`.scene-badge`) showing exact page counts (1–10) without clamp distortion.
    - Kid-friendly project options button (`.projectmenu`) to safely toggle duplicate, export, and delete actions without exposing destructive controls during casual card browsing.
  - **Tactile Easel & Sketchboard Editor**:
    - Top-of-canvas mini-tools dock bar (`#stageframe::before`) providing physical 3D elevation and tactile depth behind the 6 essential stage tools (`#full`, `#grid`, `#setbkg`, `#addtext`, `#resetall`, `#go`) while preserving presentation mode mechanics.
    - Clean pop-down text drawer overhaul for `.pagetext` (`#textbox`) with tactile input container.
    - High-clarity dot-grid paper background (`--sjr-bg-canvas-dot`) for the `.scripts` programming canvas.
    - Framed character library (`#library`) and scene list (`.pages`) as physical tactile cards.
    - Project name badge (`#editor-project-badge`) in the top bar displaying current project title and opening rename dialog on tap.
    - Tactile sticker Home button (`#flip`) with warm gradient and active push depression.
  - **Multi-Resolution Responsive Scaling & Ergonomic Sizing**:
    - Multi-resolution scaling (`scaleMultiplier` dynamically evaluated across 1024×768, 1920×1080, and 2560×1440) with live window resize recalculation and `requestAnimationFrame` debouncing.
    - Heightened middle block palette bar (`#blockspalette` 86px, `#palette` 71px) with category-tinted pill tray and adaptive horizontal block spacing (`comfortRatio`), eliminating clipping on numeric block badges.
    - Proportional storyboard (`.pagescc`) with 140px flex-sized `.pagethumb` cards and slim 6px scrollbars, accommodating up to 4 scenes with zero overflow or overlap.
  - **Engine Safety Invariants & Verification**:
    - Guarded against critical engine traps: preserved `#scrollarea` child invariants for `Home.getNextName()`, bypassed touch dragging on toolbar input controls, guarded `Thumbs.getPagePos` dynamic DOM delta calculation, maintained `#stageframe` direct children for presentation mode reparenting, and adhered to eval-free CSS preprocessor syntax.
    - Dedicated unit test suite `tests/unit/sketchboard-ui-overhaul.test.js` (13 tests passing 100%).


## [v2.14.2] - 2026-10-26

**Patch Release: Universal Toolchain & Dependency Modernization (Node 26, Electron 45, Forge 8, ESLint 10 Flat Config, Vitest 5, Tauri v2.12, Gradle 9.8.2 / AGP 9.4.1).**

### Dependencies & Tooling
- **Universal Dependency & Toolchain Modernization**:
  - **Toolchain**: Enforced Node.js `>=26.0.0` across local and CI environments (`.nvmrc`, `package.json#engines`, and `.github/workflows/`), updated global `npm` to `12.2.1`, and updated Rust stable toolchain to `1.99.1`.
  - **Security Audits**: Resolved all 8 vulnerability advisories across build dependencies (`undici`, `@xmldom/xmldom`, `brace-expansion`, `js-yaml`); repository now reports 0 audit vulnerabilities.
  - **Electron Ecosystem**: Upgraded `electron` to `45.0.0` and `@electron-forge/*` to `8.0.1`. Streamlined `scripts/patch-for-node26.js` to decouple from Forge 7 hooks while maintaining the `cross-zip` Node 26 compatibility patch.
  - **Linting & Code Quality**: Migrated ESLint from legacy 8.x + `.eslintrc` / `airbnb-base` to `eslint@10.13.0` flat configuration (`eslint.config.mjs`) using `eslint-plugin-import-x@4.17.1` and `globals@17.13.0`, preserving 100% of the active ruleset.
  - **Testing & Runtime**: Upgraded `vitest` and `@vitest/coverage-v8` to `5.0.5`, `sql.js` to `1.15.1`, `intl-messageformat` to `12.1.4`, `jsdom` to `30.1.3`, `jszip` to `3.10.2`, and `@types/node` to `26.6.5`.
  - **Tauri / Rust Backend**: Upgraded `@tauri-apps/cli` to `2.12.4`, `tauri` to `2.12.5`, `rusqlite` to `0.41`, `dirs` to `7`, `md-5` to `0.11`, and `base64` to `0.23`.
  - **Android Tooling**: Upgraded Gradle wrapper to `9.8.2`, AGP to `9.4.1`, `compileSdk` to `37`, `androidx.core:core-ktx` to `1.19.1`, `appcompat` to `1.8.0`, `material` to `1.14.0`, `webkit` to `1.18.0`, `lifecycle-runtime-ktx` to `2.11.0`, and `activity-ktx` to `1.13.0`.

## [v2.14.1] - 2026-10-22

**Patch Release: Security Hardening, Host Rejection Parity, Bounds Enforcement, and Code Quality Strictness.**

### Security
- **External URL Validation Choke Point (`src/main/updater.ts`, `docs/THREAT-MODEL.md`)**:
  - Implemented `safeExternalUrl` allowlist restricting `openExternalUrl` strictly to HTTPS GitHub release and documentation URLs, rejecting insecure HTTP, non-allowlisted origins, and embedded credentials.
- **Android WebView Hardening (`MainActivity.kt`, `WebSecurityUtils.kt`)**:
  - Disabled `allowFileAccess` and `allowContentAccess` in WebView settings.
  - Blocked external navigation via `shouldOverrideUrlLoading` and returned HTTP 403 Forbidden via `shouldInterceptRequest` for requests outside `appassets.androidplatform.net`.
- **Media Permission Origin Lockdown (`src/main/window-lifecycle.ts`)**:
  - Restricted camera and microphone permissions strictly to the app's local `file://` origin (`isAppFileUrl`), blocking foreign web or arbitrary local file origins.
- **Project Archive Import Bounds & Path Traversal Guard (`src/app/src/platform/IO.ts`)**:
  - Implemented 50MB compressed size cap, 2000 archive entries cap, 200MB uncompressed size cap, and `/^[A-Za-z0-9._-]+$/` safe basename check to prevent zip-slip and denial-of-service crashes.
- **Bounded Stream Reading & Import Confirmation (`MainActivity.kt`, `IoUtils.kt`, `AndroidManifest.xml`)**:
  - Added bounded stream reader (`IoUtils.readBounded`, 50MB cap) for Android intent imports, added kid-friendly confirmation dialog before opening external projects, and dropped `<data android:scheme="file" />` from intent filter.
- **Android Cloud Backup Security Rules (`res/xml/backup_rules.xml`, `res/xml/data_extraction_rules.xml`)**:
  - Preserved cloud restore for user databases and media (`allowBackup="true"`) while excluding temporary WebView caches.
- **Least-Privilege GitHub Actions Workflow (`.github/workflows/build-android.yml`)**:
  - Set `build-android` job permissions to read-only (`contents: read`) and isolated `contents: write` to the release publishing job.

### Fixed
- **Host Error Rejection Parity (`src/tauriClient.js`)**:
  - Re-threw failed media/file persistence promises (`io_setmedia`, `io_setmedianame`, `io_setfile`) so UI call sites can handle failures rather than silently assuming success.
- **Audio Persistence Race Elimination (`src/tauriClient.js`, `src/electronClient.js`, `src/webhost.js`)**:
  - Ensured recorded audio is fully written to persistent storage before loading data URIs for playback.
- **Tauri IPC Command Timeouts (`src/tauriClient.js`)**:
  - Added default 15-second timeouts to database statements and queries to prevent hanging renderer promises.
- **Tauri Storage Failure Transparency (`src-tauri/src/lib.rs`, `src-tauri/src/db.rs`, `src-tauri/src/commands.rs`)**:
  - Replaced startup `.expect()` panics with structured error handling and native dialog alerts; surfaced backup/restore failures.
- **Browser SQL Intent Validator Parity (`src/browserClient.js`)**:
  - Enforced strict schema allowlists matching `db-intents.ts` (table lookups via `hasOwnProperty`, unexpected key rejection, primitive value assertions, and strict ID requirements on updates/deletes).
- **Control Flow & Lint Fixes (`src/electronClient.js`, `src/browserClient.js`, `src/webav.js`)**:
  - Added missing `default` case in keyboard shortcut dispatch, resolved fetch parameter shadowing, and logged audio play rejections.
- **Localization Parity Across All Locales (`src/app/localizations/*.json`)**:
  - Added missing UI theme and font keys (`THEME`, `THEME_LIGHT`, `THEME_DARK`, `THEME_CLASSIC`, `FONT_FAMILY`) to all 11 non-English locales.

### Internal
- **Re-enabled Core ESLint Correctness Rules (`package.json`)**:
  - Restored `eqeqeq`, `radix`, `no-new-func`, `guard-for-in`, `default-case`, `no-shadow`, and `import/no-cycle`.
- **Strict TypeScript Compiler Options (`tsconfig.json`, `tsconfig.main.json`)**:
  - Enabled `noImplicitReturns`, `noFallthroughCasesInSwitch`, and `noUnusedLocals`; eliminated dead variables and unused imports.
- **CI Dependency Patch Guard (`scripts/patch-for-node26.js`)**:
  - Configured non-zero exit on patch hunk drift when running under `process.env.CI`.
- **Documentation & Lockstep Synchronization (`docs/RELEASE.md`, `docs/ARCHITECTURE.md`, `AGENTS.md`, `GEMINI.md`)**:
  - Added `src/app/sw.js` cache name to version lockstep protocols, refreshed architecture references to v2.14.0, and updated runbook test counts.
- **Comprehensive Unit Test Expansion (`tests/unit/`)**:
  - Added dedicated test suites for updater URL validation, Tauri error contracts, SQL intent allowlist parity, SJR import resilience, window permission origins, and IPC handler dispatching (expanded test suite to 365 tests).

## [v2.14.0] - 2026-10-16

**Minor Release: Comprehensive Cross-Platform Architecture Audit & System-Wide Remediation (Tracks A, B, C, D).**

### Security & Architecture Audit Remediation
- **Comprehensive Cross-Platform System Remediation**:
  - **Zero-Inline Strict CSP & SVG Sanitizer (`svgSanitizer.ts`, `*.html`, `tauri.conf.json`)**:
    - Eliminated `'unsafe-inline'` from `script-src` across all entry HTML files and Tauri v2 configurations.
    - Moved inline Service Worker script from `index.html` into `hostClient.js`.
    - Introduced dedicated SVG sanitizer (`svgSanitizer.ts`) blocking malicious tags (`<script>`, `<foreignObject>`, `<use>`, `<animate*>`), inline `on*` event handlers, and untrusted `href`/`xlink:href` protocols.
  - **Desktop Backend & Host Parity (Electron & Tauri v2)**:
    - Enforced `#[serde(deny_unknown_fields)]`, per-operation field allowlists, primitive-only values, and strict `WHERE`/`ORDER BY` checks in `src-tauri/src/db.rs`.
    - Implemented atomic backup rotation and integrity verification during corruption recovery in Tauri.
    - Gated DevTools and debug manifest paths in release builds; added a 10s fallback close timer in Tauri `CloseRequested`.
    - Separated intent rejection (`-2`) from SQLite runtime execution errors (`-3`) in Electron and Tauri.
  - **Android Native Shell Hardening (`AndroidDatabaseManager.kt`, `AndroidBridge.kt`, `MainActivity.kt`)**:
    - Added column allowlists and strict `ASC`/`DESC` validation to `AndroidDatabaseManager.kt`.
    - Stripped base64 prefixes, deleted `.bak` files during clean, and protected against path traversal in `io_gettextresource`.
    - Restricted FileProvider paths in `file_paths.xml` to `exports/` and `media/`.
    - Dynamic MIME type resolution for WebView file chooser and background audio pausing in `MainActivity.kt`.
  - **Web/PWA Resilience & Durability (`browserClient.js`, `webav.js`, `sw.js`)**:
    - Cached `IDBDatabase` connection handles, enforced schema defaults, and guarded media operations with exclusive locks.
    - Negotiated dynamic audio MIME types via `MediaRecorder.isTypeSupported` and eliminated async recording races.
    - Corrected Service Worker precache list, eliminating broken 404 assets and dynamically caching all split chunks.
  - **Renderer Engine & Paint Editor Hardening**:
    - Queued concurrent `Project.save` callbacks, eliminating save callback drops and thumbnail deletion races.
    - Clamped maximum canvas dimensions to 4096px preventing OOM crashes.
    - Cleaned up event listeners and temporary DOM `<input>` elements in `Record.ts`, `inapp.ts`, `editor.ts`, and `Paint.ts`.
  - **CI/CD Supply Chain & Packaging**:
    - Pinned all GitHub Action dependencies to immutable 40-character commit SHAs.
    - Configured secure Android release keystore secrets on GitHub Actions.
    - Integrated Tauri unit tests (`cargo test`) and version lockstep validation in CI.

## [v2.13.4] - 2026-10-15

**Patch Release: Launch-to-Editor Architecture Optimizations, CSS Cascade Parallelism, Safety Timeouts, Shortcut Deduplication, and Android SQL Hardening.**

### Optimized & Performance
- **Parallel CSS Loading with Deterministic Cascade (`src/app/src/utils/lib.ts`, `src/app/appEntry.js`)**:
  - Implemented `loadCssList` helper in `lib.ts` that fetches all page stylesheets concurrently using `Promise.all` while deterministically inserting `<style>` tags into `document.head` in exact list sequence. Eliminates the sequential HTTP/IPC round-trip waterfall in `loadPage` without any CSS specificity/cascade regressions.
- **Cold Boot & Splash Screen Latency (`src/app/src/entry/index.ts`)**:
  - Reduced splash screen auto-advance delay from 3000ms to 1500ms and added immediate click/tap-to-skip on the splash frame (`indexFirstTime()`).

### Fixed & Hardened
- **Project Media Load Deadlock Safety Timeout (`src/app/src/editor/ui/Project.ts`)**:
  - Added a 3500ms safety timeout to `Project.loadTask()` during project initialization. In cases where corrupt, missing, or blocked image/audio assets prevent media decrement counters from reaching zero, the loader logs a warning and proceeds into the editor rather than hanging on an infinite loading spinner.
- **Electron Shortcut Deduplication (`src/main/window-lifecycle.ts`)**:
  - Added `event.preventDefault()` to intercepted window shortcuts (`Ctrl+S`, `Ctrl+O`, `Ctrl+Z`, `Ctrl+Y`, `Ctrl+N`) in `win.webContents.on('before-input-event')`, preventing keystrokes from double-firing both the custom renderer IPC message and the native Electron menu accelerator.
- **Android SQL Intent Allowlist & Dead Raw-SQL Removal (`android/app/src/main/java/org/scratchjr/android/database/AndroidDatabaseManager.kt`)**:
  - Enforced `ALLOWED_TABLES` table validation across all database operations (`PROJECTS`, `USERSHAPES`, `USERBKGS`).
  - Removed dead legacy `stmt` raw-SQL branches in `executeStmt` and `executeQuery`.
  - Restricted `WHERE` operators to an approved allowlist (`=`, `!=`, `IS NULL`), bringing Android database execution parity to parity with Electron and Tauri IPC security models.
- **Settings and Localization Fallback Resilience (`src/app/appEntry.js`, `src/app/src/utils/Localization.ts`)**:
  - Wrapped `settings.json` and locale JSON parsing in `try/catch` handlers with fallback default values, preventing permanent blank screens on startup if cache or config files are corrupted.

### Documentation & Specifications
- **Architecture Documentation Sync (`docs/ARCHITECTURE.md`)**:
  - Updated documentation to reflect v2.13.4, documenting the multi-target architecture (Electron, Tauri v2, Android WebView, and Web/PWA with in-browser SQLite WASM), bridge contracts, and modern process topologies.

## [v2.13.3] - 2026-10-14

**Patch Release: Option to Disable Update Check for Managed School Deployments (Issue #16).**

### Added
- **Update Check Suppression for Managed School Fleets (`src/main/updater.ts`, `src/main.ts`) (Issue #16)**:
  - **CLI Flags**: Supported `--no-update-check` and `--disable-update-check` command-line flags (e.g. for Ansible-deployed `.desktop` launchers on Linux / Chromebook fleets) to completely disable startup update popups and omit the "Check for Updates..." item from the `File` menu.
  - **Environment Variables**: Supported `SCRATCHJR_NO_UPDATE_CHECK=1` and `SCRATCHJR_DISABLE_UPDATE_CHECK=1` (`'1'`, `'true'`, `'yes'`) for system-wide configuration via `/etc/environment` or session profiles.
  - **Zero-Network Guard (`src/main/updater.ts`)**: Added `isUpdateCheckDisabled()` check in `checkForUpdate()` that short-circuits execution before making any outbound CDN or GitHub API HTTP requests.
  - **Menu & Launch Orchestration (`src/main.ts`)**: Conditionally removed `Check for Updates...` from the application `File` menu without redundant menu separators, suppressed the 3-second startup auto-check timer, and added administrator notification fallback dialog in `showUpdateCheck()`.
  - **Documentation & Unit Tests (`docs/SCHOOL-DEPLOYMENT.md`, `tests/unit/update-check-disable.test.js`)**: Documented fleet deployment best practices and added 10 unit tests verifying flag permutations, environment variables, and zero-network behavior.

## [v2.13.2] - 2026-10-12

**Patch Release: Resilient Cross-Platform Project Import, Web IndexedDB Flush Seam, In-Place Lobby Refresh, and Desktop Import Menu Parity (Issue #15).**

### Fixed
- **Resilient Project Import (`.sjr`, `.zip`, `.sqlite`) (Issue #15)**:
  - **IndexedDB Flush & Persistence Gate (`browserClient.js`, `PlatformBridge.ts`)**: Added explicit `database_flush` IPC / host seam method that flushes debounced in-memory SQLite WASM transactions down to IndexedDB. `PlatformBridge.loadProjectFromSjr` and `loadProjectsFromSqlite` await this flush before UI reload/refresh, eliminating the race condition where immediate reloads destroyed page context before IndexedDB could persist imported projects.
  - **In-Place Lobby UI Update (`PlatformBridge.ts`, `Home.ts`)**: Upon successful import on the Lobby screen, `PlatformBridge` triggers `Home.displayYourProjects()` with `snap.wav` sound effect in-place without jarring full-page reloads, preventing white screen flashes and race conditions.
  - **Project Format Version Compatibility (`IO.ts`)**: Removed legacy restriction rejecting project versions `> 1`. ScratchJr Reborn is v2.13.x, so projects with version strings `2.x`, `desktop-vX.Y.Z`, or legacy `iOSvXX` now import cleanly.
  - **Archive Path Normalization & Structure Agnosticism (`IO.ts`)**: Normalized archive entry paths (`\` to `/`) ensuring zip files created on Windows or with backslash separators parse correctly. Supported flat archive hierarchies by inferring asset types (`characters`, `sounds`, `backgrounds`) from file extensions when folder prefixes are absent.
  - **Asset Error Isolation & Stringified JSON Resilience (`IO.ts`)**: Isolated individual asset extraction and parsing errors within try/catch blocks so a single corrupt media file does not abort the entire project import. Safely parsed stringified `json` and `thumbnail` columns from legacy exports, and defaulted empty/missing project names safely to `'Project'`.
  - **Desktop Menu & Shortcut Parity (`src/main.ts`, `src/main/window-lifecycle.ts`, `src/preload.ts`, `src-tauri/src/lib.rs`, `src/tauriClient.js`)**: Added `File > Import Project (.sjr)...` menu items and `CmdOrCtrl+O` keyboard shortcut across Electron and Tauri desktop targets. Added drag/drop event listener deduplication guards in `Home.ts`.
  - **Comprehensive Import Resilience Unit Suite (`tests/unit/sjr-import-resilience.test.js`)**: Added 8 targeted unit tests covering modern versions, Windows paths, flat archives, stringified metadata, corrupted asset isolation, invalid zip handling, and database flush delegation.

## [v2.13.1] - 2026-10-08

**Patch Release: Browser Locale Detection Fix, Browser SQL Intent Hardening, Dead Branch Pruning, and Tauri CLI `--lang` Parity.**

### Fixed
- **Browser Locale Detection (`Localization.ts`)**: Corrected `determineLocaleFromBrowser()` where uppercased subtags and array property lookups caused single-subtag languages (such as `'fr'`, `'de'`, `'es'`) to fall back to English on initial launch. Added comprehensive unit tests (`tests/unit/localization.test.js`).
- **Browser SQL Intent Composer Hardening (`browserClient.js`)**: Implemented strict schema and operator allowlists (`ALLOWED_TABLES` and `ALLOWED_WHERE_OPS`) matching `src/lib/db-intents.ts` to reject un-allowed tables, columns, and SQL clauses. Added schema parity test (`tests/unit/browser-intent-allowlist.test.js`).
- **Tauri CLI `--lang` Flag Support (`src-tauri/src/commands.rs`)**: Implemented command-line argument parsing in Tauri's `io_get_lang` to detect `--lang=xx` and `--lang xx` flags matching Electron's behavior. Added unit tests in Rust (`commands::tests::test_parse_cli_lang`).

### Cleaned & Optimized
- **Dead Platform Branches & Flags (`Sprite.ts`, `lib.ts`, `PlatformBridge.ts`)**: Removed 10 unreachable `isAndroid` branches across `Sprite.ts` render, thumbnail, border, and text editing logic. Removed unused `isiOS` import from `PlatformBridge.ts` and pruned dead `isiOS` and `isAndroid` constants from `lib.ts`.

## [v2.13.0] - 2026-10-07

**Minor Release: "Change Color" and "Fade" Looks Blocks, Sound Registration Queue & Lobby Navigation Audio Fixes, Custom Raster Sprite Hit-Testing, and 12-Language Full Localization (Issue #14).**

### Added
- **"Change Color" Looks Block (`color`)**:
  - Added new purple Looks block to alter character hue rotation via CSS `filter: hue-rotate(n * 36deg)`.
  - Child-friendly vector block icon (`assets/blockicons/Color.svg`) styled as a painter's palette with vibrant paint dots.
  - Takes a single number argument (`-10..10`), adhering to ScratchJr's pre-reader single-argument paradigm.
- **"Fade" Looks Block (`fade`)**:
  - Added new purple Looks block to adjust character ghosting/transparency via CSS `filter: opacity(...)`.
  - Child-friendly vector block icon (`assets/blockicons/Fade.svg`) featuring fading silhouette figures consistent with `Grow` / `Shrink`.
  - Capped at 80% ghosting (minimum 20% opacity) so characters remain interactive and never collide with `hide` / `show`.
- **Looks Effects Reset**:
  - `same` block and `goHome()` reset both color and fade effects to default (clearing CSS filters).
- **12-Language Full Localization**:
  - Added block titles, descriptions, and tooltip text for `color` and `fade` across all 12 supported locales (`en`, `ca`, `de`, `es`, `fr`, `it`, `ja`, `nl`, `pt`, `sv`, `th`, `zh-cn`).

### Fixed
- **Sound Registration Queue & Lobby Navigation Audio Fixes (Bug 1 & Lobby Sound)**:
  - Fixed sound initialization race condition where early `sndFX` calls (such as home button clicks) could be dropped while async host interfaces (Electron, Tauri, browser) were still registering sounds. Added `pendingUiSounds` queue in `ScratchAudio` that drains once sound registration resolves.
  - Fixed `ScratchAudio.soundDone(name)` to clear `uiSounds[name].playing = false` on sound completion. Previously only `projectSounds` was cleared, leaving UI sounds permanently locked in `playing = true`, which caused subsequent clicks to trigger `this.stop()` and fail with `AbortError` / silence.
  - Added tap sound effect (`tap.wav`) to the editor home (`flipme`) button and Start Screen home cat icon (`startcode` / `indexGohome`).
- **Custom Imported PNG/JPG Raster Sprites Hit-Testing & Dragging (Bug 2)**:
  - Added `SVG2Canvas.isRasterOnly()` detection and updated `drawInCanvas()` to render raster-only image data directly into the hit-test outline canvas, fixing unresponsive drag interaction on stage for custom imported bitmap sprites.
  - Added visible drag/selection border rendering for raster-only sprites.

## [v2.12.0] - 2026-10-01

**Minor Release: "Go to Random Page" Block, Project Rename Persistence, Slow-Click Freeze Fix, Audio Replay & Tactile Sound FX, Resilient JustSch DB Import, and 12-Language Full Localization (Issue #13).**

### Added
- **"Go to Random Page" Block (`randompage`)**:
  - Added new end block in the Red Palette tray right after `forever`.
  - Custom vector block icon (`assets/blockicons/RandomPage.svg`) featuring page cards and die/shuffle iconography in ScratchJr red (`#AE1F24`).
  - Seamlessly transitions execution to a random candidate page $\{p \in \text{Pages} \mid p \neq \text{CurrentPage}\}$ when project has $>1$ page; gracefully stops as a safe no-op on single-page projects.
  - Added to no-highlight execution transition list (`Runtime.noh`).
  - Full native localization across 12 languages (`en`, `es`, `ca`, `de`, `fr`, `it`, `ja`, `nl`, `pt`, `sv`, `th`, `zh-cn`).
  - Documented in in-app blocks guide (`src/app/inapp/blocks.html`) under Reborn features and Red End blocks.

### Fixed
- **Project Rename Persistence (Bug 1)**:
  - Bound `ti.onblur` to commit and persist project renames when clicking away or losing focus.
  - Bound `ti.oninput` for real-time metadata synchronization.
  - Bound `submitChange(e)` on Enter keydown to commit immediately and dismiss the dialog.
- **Lobby "New Project" / "Open Project" Slow-Click Freeze (Bug 2)**:
  - Guarded `holdit()` timer in `Home.ts` to exclude action target IDs `newproject` and `openproject`, preventing prolonged touches from trapping the lobby in project control edit mode.
- **Sound Playback Stall on Repeated Actions & Tactile Drag Sounds (Bug 3)**:
  - Added `audioElement.currentTime = 0;` before `.play()` in `electronClient.js` and `tauriClient.js`, fixing repeated UI sound effect playback on cached audio elements.
  - Added tactile `grab.wav` sound effects to script canvas block picking (`ScriptsPane.pickBlock`) and stage sprite dragging (`Stage.startSpriteDrag`).
- **Resilient Legacy JustSch SQLite Database Import (Bug 4)**:
  - Added dynamic case-insensitive table discovery (`PROJECTS` / `projects`, `PROJECTFILES` / `projectfiles`) and column index resolution.
  - Expanded deleted flag filtering to handle `0`, `'0'`, `NULL`, and `'NO'`.
  - Added per-project error boundaries so individual corrupted records do not abort the entire database import.

## [v2.11.0] - 2026-10-01

**Minor Release: "Go to Random Position" Motion Block, Retro Pixel Font, In-App Blocks Guide, and 12-Language Full Localization (Issue #12 Phase 2).**

### Added
- **"Go to Random Position" Motion Block (`randompos`)**:
  - Added new motion command block in the Blue Motion Palette tray right after `home`.
  - Custom vector block icon (`assets/blockicons/RandomPos.svg`) featuring a clean motion target and die.
  - Smoothly glides the character to a discrete random coordinate on the 20x15 stage grid (column 0..19, row 0..14) at the active animal speed (Snail, Person, Cheetah), preserving ScratchJr's pre-reader pedagogical foundations.
  - Full localization and tooltip description support (`BLOCK_DESC_RANDOM_POS` & `BLOCKS_RANDOM_POS`).
- **Retro "Pixel" Typography**:
  - Added curated retro font option (`pixel`) to `CURATED_FONTS` with font stack `"Press Start 2P", "VT323", "Courier New", Courier, monospace`.
  - Available across Stage text annotations and Paint Editor vector text tool.
- **In-App Blocks Guide Update (`src/app/inapp/blocks.html`)**:
  - Added entry for "Go to Random Position" in the Reborn Blocks showcase table with illustrated icon and localized descriptions.
- **Full 12-Language Localization**:
  - Complete native translations for block titles, descriptions, and tooltip bubble text across English (`en`), Spanish (`es`), Catalan (`ca`), German (`de`), French (`fr`), Italian (`it`), Japanese (`ja`), Dutch (`nl`), Portuguese (`pt`), Swedish (`sv`), Thai (`th`), and Simplified Chinese (`zh-cn`).

## [v2.10.1] - 2026-09-29

### Cleaned & Optimized
- **Codebase & Tooling Pruning (Audit Remediation)**:
  - Deleted 6 orphaned asset creation and testing scripts (`generate-sound-assets.js`, `generate-sound-icons.js`, `generate-reborn-icon.js`, `test-custom-import-cdp.js`, `process-natural-animals.js`, `download-natural-animals.js`).
  - Removed dead end-to-end IPC channels and handlers (`io_getIsDebug`, `debugWriteLog`, `database_close`).
  - Removed dead host methods (`askForPermission()`, `hideSplash()`) across all 4 platform clients (Electron, Tauri, Android, Web).
  - Pruned unused renderer exports and dead code: `Path.adaptPath`, `Path.getPointIndex`, `Path.placePoint`, `lib.hitTest`, `ScratchJr.gestureStart`, `lib.isTouch` (@deprecated), `lib.rl`, `lib.isElectron`, `PlatformBridge.parse`, `PlatformBridge.ignore`, and unreachable paint editor pinch gesture chain.
  - Properly wired `window.ScratchJr.getUiScale()` so viewport scaling in `webav.js` dynamically queries UI scale across smartphone viewports.
  - Replaced legacy UUID replacements in `src/webav.js` with `crypto.randomUUID()`.
  - Consolidated version manifest to single root `version.json` source of truth and removed duplicate `docs/version.json`.
  - Removed dead Electron Forge Linux makers (`deb`, `rpm`, `appimage`), `wix`, and `squirrel` from `forge.config.js` and dependencies.
  - Simplified `scripts/patch-for-node26.js` patch chains and switched directory copying to native `fs.cpSync`.
  - Deduplicated `scripts/smoke-web.js` MIME definitions via `scripts/serve-web.js`.
  - Deduplicated Tauri intent parsing and file export dialog handlers in `src-tauri/src/commands.rs`.

## [v2.10.0] - 2026-09-28

**Minor Release: Project Loading Deadlock Remediation, Asset Cache Deduplication, Refreshed Reborn Desktop Icon, and Legacy JustSch SQLite 1-Click Import.**

### Fixed
- **Project Opening & Navigation Freeze Safeguard (Issue #12)**:
  - Fixed deadlock in `BlockSpecs.getImageFrom` by converting single `img.onload` property mutations into resilient event listeners (`addEventListener('load')` and `addEventListener('error')`), guaranteeing `BlockSpecs.loadCount` decrements even if an asset fails or hangs.
  - Added asset deduplication cache in `BlockSpecs.getImageFrom` to prevent duplicate image loading calls from clobbering load tracking, eliminating transition lag and restoring instantaneous Lobby &rarr; Editor navigation.
  - Resolved event handler collision in `Palette.drawAddSound` where assigning `BlockSpecs.addsound.onload` clobbered concurrent asset loader callbacks.
  - Added fail-safe 2500ms timeout watchdog in `Project.delayLoad` to forcibly unblock and launch `Project.startLoad()` if external resources or network delays stall asset countdown.
  - Wrapped `PlatformBridge` IPC invocation methods (`query`, `setfile`, `getfile`, `cleanassets`, etc.) with structured try/catch blocks so rejections or exceptions invoke failure callbacks cleanly rather than indefinitely stalling navigation steps.
  - Hardened Lobby `gotScrollsState` and navigation handlers against unparseable scroll states or missing DOM nodes.
  - Fixed WebAssembly binary path resolution for `sql.js` in browser and Electron renderer contexts.

### Added
- **Refreshed ScratchJr Reborn Application Icon (`src/icons/`)**:
  - Re-designed application icons across all resolutions (`16x16` up to `1024x1024` and `icon.ico`) featuring a distinctive cosmic gradient badge with `★ REBORN` and metallic gold border, clearly distinguishing ScratchJr Reborn from legacy JustSch installations on desktop taskbars and start menus.
- **Legacy JustSch Project Database Import (`src/app/src/platform/IO.ts`, `src/app/src/lobby/Home.ts`)**:
  - Direct 1-click import and drag-and-drop support for legacy JustSch ScratchJr SQLite database files (`.sqllite`, `.sqlite`, `.db`).
  - Seamlessly extracts legacy projects, automatically unpacks embedded base64 assets from `PROJECTFILES` into the active platform media directory, and assigns collision-free unique names in the Reborn lobby.
  - Added unit test suite in `tests/unit/justsch-import.test.js` and automated E2E test in `scripts/smoke-web.js`.

## [v2.9.0] - 2026-09-25


**Minor Release: Curated Audio FX & Instrument Library, Authentic Natural Animal Sounds, and Cross-Platform Audio Engine Parity.**

### Added
- **Curated Audio FX & Instrument Library (`src/app/src/utils/SoundLib.ts`)**:
  - Pre-reader friendly tactile audio library designed specifically for young creators (ages 5–7).
  - 16 curated sounds across 3 visual categories:
    - 🐾 **Animals**: Cat (`cat.wav`), Dog (`dog.wav`), Bird (`bird.wav`), Frog (`frog.wav`), Cow (`cow.wav`), Duck (`duck.wav`).
    - 🎵 **Instruments**: Drum (`drum.wav`), Piano (`piano.wav`), Trumpet (`trumpet.wav`), Bell (`bell.wav`), Xylophone (`xylophone.wav`).
    - ✨ **Fun FX**: Boing (`boing.wav`), Splash (`splash.wav`), Magic (`magic.wav`), Car Horn (`carhorn.wav`), Cheer (`cheer.wav`).
  - Replaced synthetic sine oscillator audio with authentic CC0/Public Domain natural field recordings (warm cat meow, dog bark, woodland chirp, pasture moo, pond frog croak, duck quack) normalized to standard 44.1 kHz 16-bit mono PCM WAV.
- **Sound Picker Modal UI (`src/app/src/editor/ui/SoundPicker.ts`)**:
  - Full-screen tactile modal dialog with 3 category tabs, instant tap-to-listen audio preview cards, and OK/Cancel buttons.
  - Added dedicated `+` ("add sound") button slot in the lime-green Sound block palette tray (`Palette.ts`).
  - Sound blocks in palette and script stacks dynamically render illustrated SVG icons (cat, drum, bell, etc.) matching the selected sound.
  - Fully integrated with Undo/Redo stack and long-press shake-to-delete interaction.
  - 100% backward and cross-platform compatible via native `playsnd` block opcode without schema migrations.
- **Cross-Platform Audio Engine Parity (`src/browserClient.js`, `src/electronClient.js`, `AndroidBridge.kt`)**:
  - Fixed Web/PWA Web Audio API timing: wired `source.onended` to `PlatformBridge.soundDone(name)` and added missing-sound timeout fallback so script threads advance immediately to subsequent blocks upon sound completion.
  - Normalized URL path resolution in browser client to handle `HTML5/` legacy prefix without 404s.
  - Added `activeSources` map in browser client to ensure clean cancellation on `io_stopsound`.
- **Unit & Integration Tests (`tests/unit/sound-lib.test.js`)**:
  - 10 unit and parity tests verifying sound metadata, modal lifecycle, and identical asset presence across Desktop, Android, and Web targets.
- **Smoke Test Robustness (`scripts/smoke-web.js`)**:
  - Allocated dynamic free port for Chrome DevTools Protocol to prevent port conflicts with running browsers.

## [v2.8.0] - 2026-09-17

**Minor Release: Dual Desktop Runtime (Tauri v2 + Electron), Universal Multi-Target Architecture, Native File Menu, and Lobby UI Spacing Polish.**

### Highlights
- **Dual Desktop Runtime Architecture**:
  - Introduced a high-performance, lightweight **Tauri v2 + Rust** desktop runtime alongside the battle-tested **Electron** desktop runtime.
  - Both desktop engines share the exact same user database (`Documents\ScratchJR\scratchjr.sqllite`) with zero project loss, identical schema, and atomic rollback protection.
  - Memory consumption in the Tauri port drops to ~28–41 MB RAM compared to ~120–150 MB in standard runtimes.
- **Strict Host Isolation Seam (`src/hostClient.js`)**:
  - Clean platform adapter routing: `src/electronClient.js` (Electron), `src/tauriClient.js` (Tauri v2), `src/webhost.js` (Android), and `src/browserClient.js` (Web/PWA).
  - Core ScratchJr game engine code (`src/app/`) remains 100% agnostic to host environments.
- **Native File Menu & Developer Tools**:
  - Full native File menu across desktop platforms: Fullscreen toggle (`Ctrl+F`), Project Export (`.sjr`), Stage Export (PNG), Project Backup Restore, Developer Tools toggle (`F12`), and Quit (`Ctrl+Q`).
- **Lobby Project Card UI Polish**:
  - Corrected project thumbnail action buttons (Delete, Export, Duplicate) positioning using card-relative `css_vh(...)` units, ensuring consistent and balanced 13vh spacing across all aspect ratios and screen resolutions.

### Packaging & Downloads
- Releases now provide clearly segregated, self-documenting artifact names:
  - **Tauri v2 Edition**: `ScratchJr-tauri-win32-x64-setup.exe` (NSIS), `ScratchJr-tauri-win32-x64.msi` (MSI), and `ScratchJr-tauri-win32-x64.zip` (Portable).
  - **Electron Edition**: `ScratchJr-electron-win32-x64.msi`, `ScratchJr-electron-win32-x64.zip`, macOS `ScratchJr-electron-darwin-*.zip`, and Linux `ScratchJr-electron-linux-*.zip`.
  - **Web / PWA**: Instant zero-install access at GitHub Pages `/play/`.
  - **Android**: `ScratchJr-android.apk` and `ScratchJr-android.aab`.

## [v2.7.1] - 2026-09-16

**Patch Release: Architecture Refactoring, Circular Import Elimination, Geometry Modularization, and iOS Legacy Debt Removal.**

### Architecture & Refactoring
- **Circular Dependency Elimination**:
  - Extracted `LobbyState.ts` to isolate global `busy` and `version` reactive state, permanently breaking the circular import cycle between `Lobby.ts`, `Home.ts`, and `Samples.ts`.
  - Decoupled `MediaLib.ts` from `IO.ts` by fetching library metadata directly via `PlatformBridge`.
  - Re-routed `Paint.init()` in `ScratchJr.ts` through `enginePorts().paintInit?.()`, completely detaching paint editor boot execution from editor core.
  - Converted runtime import of `Project.ts` in `ScriptsPane.ts` to `import type { EncodedStrip }`, routing strip encoding through `enginePorts().projectEncodeStrip`.
  - Cleaned unused imports in `Camera.ts`, `SVGImage.ts`, and `IO.ts`.
- **Pure Geometry Modularization (`src/app/src/geom/GeometryMath.ts`)**:
  - Extracted pure mathematical algorithms from `Path.ts` into a standalone high-cohesion module (`GeometryMath.ts`): Bézier rasterizer polynomial evaluation, moving-average point smoothing, curve downsampling, polygon winding and orientation detection (`triangleAreaDir`), and spatial boundary checks.
  - Fully decoupled mathematical algorithms from DOM, `window`, and SVG elements for universal cross-platform consistency.
  - Added dedicated unit test suite (`tests/unit/geometry-math.test.js`) with 15 test cases covering pure math routines.
- **Paint Editor Offscreen Canvas Isolation (`src/app/src/painteditor/PaintCanvas.ts`)**:
  - Created an independent offscreen canvas for the paint editor subsystem, completely eliminating dependency on `ScratchJr.workingCanvas` across `Ghost.ts`, `Layer.ts`, and `Path.ts`.
  - Removed direct `ScratchJr` runtime imports from `Ghost.ts`, `Layer.ts`, `Path.ts`, `Camera.ts`, and `PaintAction.ts`.
  - Prevents canvas state collisions and race conditions between stage runtime and paint editor tool operations.
- **Legacy iOS Debt Removal (`Sprite.ts`)**:
  - Removed 5 historical 2014–2015 `// TODO: Merge these for iOS` comments in `Sprite.ts`.
  - Unified duplicated text sprite layout calculations and styles resulting from `scaleMultiplier = 1.0` while maintaining accurate Android soft-keyboard scroll adjustments.
  - Explicitly documented Android WebView rendering differences (lack of CSS `zoom` support) for future maintainers.

## [v2.7.0] - 2026-09-15

**Minor Release: Curated Built-in Fonts, Paint Editor Vector Text Tool, Lobby Settings Theme Selector, and UI Alignment Polish.**

### Added
- **Curated Built-in Font Registry (`src/app/src/utils/FontList.ts`)**:
  - Curated 5 child-friendly, legibility-focused font families: Modern Sans (`Roboto`), Crisp Sans (`Verdana`), Playful (`Comic Neue`), Storybook Serif (`Georgia`), and Easy Read (`OpenDyslexic`).
  - Font resolution utilities with safe fallback to `Roboto` or system default.
- **Stage Text Tool Font Picker (`src/app/src/editor/ui/UI.ts`)**:
  - Added font family dropdown menu to the stage text creation / editing toolbar next to text size controls.
  - Stage text sprites (`Sprite.ts`) now persist `fontFamily` in project data (`.sjr`) while maintaining 100% backward compatibility with legacy projects.
  - Custom ScratchJr tactile vector button icons (`FontFamilyOff.svg` and `FontFamilyOn.svg`) styled to match the hand-drawn `Aa` aesthetic.
- **Paint Editor Vector Text Tool (`src/app/src/painteditor/Paint.ts`)**:
  - Added dedicated Vector Text Tool to the Paint Editor left palette with tactile `textOn.svg` / `textOff.svg` icons.
  - Interactive modal dialog to input text, select font family, and adjust font size.
  - Text rendered as native vector `<text>` SVG elements supporting move, rotate, duplicate, deletion, and full canvas rasterization (`SVG2Canvas.ts`).
- **Lobby Settings Theme Selector (`src/app/src/lobby/Lobby.ts`)**:
  - Integrated theme selector (☀️ Light, 🌙 Dark, 🎨 Classic) into the Lobby gear settings page with accessible WAI-ARIA `radiogroup`, instant UI switching, and persistence to `localStorage`.

### Fixed
- **Stage Text Toolbar Layout (`src/app/css/editorstage.css`)**:
  - Restructured text controls toolbar with balanced 3-button spacing and eliminated font dropdown overlapping with stage elements.
- **Lobby Topbar Icon Alignment (`src/app/css/lobby.css`)**:
  - Corrected vertical centering and subpixel alignment of navigation buttons (Home, Question, Gear, and Book) across Light and Dark themes.

## [v2.6.0] - 2026-09-14

**Minor Release: Random Wait and Touching Character Blocks, Reference-Safe Undo/Copying, Modernized In-App Reborn Blocks Guide, and 12-Language Localization.**

### New Blocks & Features
- **Random Wait Block (`waitrandom`)**:
  - Waits a random duration from zero up to the configured maximum in tenths of a second (bounded 0–50 tenths).
  - Resamples a new uniform integer delay each time the block executes.
  - Fully compatible with the existing single-number input field and script serializer.
- **Touching Character Trigger (`ontouchsprite`)**:
  - Yellow event/trigger block allowing characters to react when touching a specific character on the same page.
  - Interactive picture/character picker displaying same-page characters (excluding self and text boxes).
  - Reuses bump collision detection, visibility checking, and repeat semantics without polling overhead.
  - Empty or deleted targets safely no-op until a valid character is selected.
- **Reference Integrity & Undo / Redo**:
  - Character references use persistent IDs that survive character renaming and same-page script copying.
  - Deleting a referenced character clears references on triggers targeting it, fully restored if the deletion is undone.
  - Cross-page copying cleanly resets target references to require reselection on the new page.
  - Palette default blocks maintain clean zero-state defaults independently of duplicated blocks.
- **Modernized In-App Blocks Guide**:
  - Dedicated documentation in `inapp/blocks.html` for all four Reborn blocks: Horizontal Flip (`flipX`), Touching Color (`ontouchcolor`), Random Wait (`waitrandom`), and Touching Character (`ontouchsprite`).
- **Complete 12-Language Localization**:
  - Added localized strings across all 11 non-English locales (`ca`, `de`, `es`, `fr`, `it`, `ja`, `nl`, `pt`, `sv`, `th`, `zh-cn`) matching native ScratchJr terminology, in addition to English (`en`).
- **Cross-Platform Compatibility**:
  - Implemented entirely in the shared renderer engine across Desktop (Electron), Web / PWA, and Android.
  - Older ScratchJr/Reborn builds do not recognize the new block opcodes and will skip them; projects using new blocks require a v2.6.0+ build.

## [v2.5.0] - 2026-09-09

**Minor Release: Soft Tactile 3D Modernization across Editor, Lobby, and In-App Guides, Theme Selector (Light, Dark, Classic), Accessibility Enhancements, and Layout Realignments.**

### New Features & Styling Overhaul
- **Soft Tactile 3D Modernization**:
  - Introduced cohesive design tokens (`design-tokens.css`) supporting modern tactile styling with complete backward compatibility for `data-theme="classic"`.
  - Added theme selector (☀️ Light, 🌙 Dark, 🎨 Classic) in the project info dialog with WAI-ARIA `radiogroup` accessibility, persisting selection to `localStorage` with fallback to `Settings.defaultTheme`.
  - Modernized Editor UI: top bar, palette tabs, block tray, stage borders, and side panels.
  - Modernized Home & Lobby UI: header navigation, tab title pills, new project card, and tactile settings language cards.
  - Restored classic physical stacked-page cards (`project1.png` through `project4.png`) and original "Open" import card icon.
  - Fixed deletion badge placement on page thumbnails (`top: 6px; left: 6px`) to mirror page numbers and avoid accidental dismissals.
  - Centered Add-Page `+` icon and made Add-Sprite box fully clickable across the entire card width.
- **In-App Guides Realignment**:
  - Resolved diagram coordinate offset in Interface and Paint Editor guides by removing legacy hardcoded transforms (`translate(-200px, -50px)`).
  - Replaced overlapping description key cards with responsive 2-column layout and elevated tactile cards.
  - Modernized footer navigation tabs, blocks guide, and about page.
- **Accessibility & Interaction Polish**:
  - Implemented WAI-ARIA roving `tabindex` across page and character thumbnail lists for screen reader navigation.
  - Safeguarded character addition from keyboard events (`Enter`/`Space`) so pointer coordinate checks are safely bypassed.
  - Eliminated duplicate event handler activations (`onmousedown` + `onclick`) across theme, character, and page buttons.

## [v2.4.0] - 2026-09-08

**Minor Release: Advanced Paint Editor (Zoom Controls, Freehand Masking Eraser, Full Color Picker, Brush Styles), Sensing 'If Touching Color' Block, 10 Pages Support, and Sprite Library Thumbnail Self-Healing.**

### Bug Fixes
- **Sprite Library Empty Thumbnail & Save Lifecycle Fix**:
  - Resolved race condition in `Paint.ts` where `Paint.changePageSprite()` cleared `#layer1` prior to asynchronous database insertion, causing bounding boxes to collapse to `21x21` and saving blank 533-byte dummy PNGs.
  - Captured exact sprite dimensions, name, and SVG `viewBox` geometry before closing the Paint Editor workspace.
  - Improved `IO.getThumbnail()` in `IO.ts` to iterate over `extxml.children`, parse true dimensions from `viewBox` fallbacks, and composite `#paintEraserMask` with `destination-out`.
  - Added SVG data fallback, dimension correction, and automatic self-healing in `Library.ts` (`addAssetThumbChoose`), regenerating high-fidelity thumbnail PNGs and repairing corrupted `USERSHAPES` rows on the fly.
- **Paint Editor Coordinate & Dragging Fix (Issue #7)**:
  - Fixed double-scaling bug where `PaintAction.getScreenPt` divided client coordinates by `currentUiScale` before calling `Paint.root.getScreenCTM().inverse()`, causing mouse events to diverge from cursor positions on displays with `innerHeight < 740px`.
  - Replaced `Events.getTargetPoint` with raw viewport point `Events.getEventPoint`, enabling exact SVG matrix projection.
  - Restored shape selection and dragging via `Ghost.findTarget` hit testing.

### New Features
- **Paint Editor Zoom Controls (Issue #7)**:
  - Added Zoom In (`+`), Zoom Out (`−`), and Reset (`1:1`) buttons in the Paint Editor top bar.
  - Re-enabled dynamic `currentZoom` infrastructure with discrete step levels (`0.5x`, `0.75x`, `1.0x`, `1.5x`, `2.0x`, `3.0x`).
- **Color Picker (Issue #7)**:
  - Added HTML5 `<input type="color">` swatch bucket with rainbow gradient to the paint editor swatch bar for picking arbitrary colors.
- **Freehand Masking Eraser Tool (Issue #7)**:
  - Upgraded Eraser tool to behave like a true physical eraser (transparency masking) rather than whole-object deletion.
  - Dragging the eraser dynamically renders black stroke paths into an SVG `<defs><mask id="paintEraserMask">` bound to `#layer1`.
  - Added live dashed circular preview cursor indicating eraser radius and position.
  - Connected eraser stroke width to the left pen size selector.
  - Preserved mask serialization in `SVGTools.saveShape` / `saveBackground` and restoration in `Paint.createBkgFromXML` / `createCharFromXML`.
  - Added mask translation support in `Transform.translateTo` so erase paths correctly shift with viewBox bounds on save.
  - Updated `SVG2Canvas.drawBorder` and `drawInCanvas` to skip `<defs>`/`<mask>` nodes and apply `destination-out` compositing for `#paintEraserMask`, preventing the sprite selection sticker border from filling erased regions with solid white.
  - Synchronized Undo/Redo history via `PaintUndo` snapshotting layer and mask definitions in tandem.
- **Multiple Brush Styles (Issue #7)**:
  - Added brush style selector on the left palette supporting 3 styles: Normal (round stroke), Flat (calligraphic square/miter stroke), and Dotted (`stroke-dasharray`).
- **"If Touching Color" Block (`ontouchcolor`) (Issue #7)**:
  - Added new Start/sensing block with color menu dropdown (Red, Orange, Yellow, Green, Blue, Purple) and stage canvas pixel-level collision detection.
- **10 Pages Support (Issue #7)**:
  - Raised project maximum page limit from 8 to 10 in `settings.json`.

## [v2.3.0] - 2026-09-07

**Minor Release: Direct Media Pipeline, Database IPC Structured Cloning, Unified Pointer Events, SVG Asset Optimizations, and Camera Interactivity Fix.**

### Performance & Architecture
- **Eliminated Legacy Chunked Media Protocol**:
  - Replaced the 2014-era `io_getmedialen` → `io_getmediadata` → `io_getmediadone` 3-phase chunking loop in `PlatformBridge.getmedia` with a direct single-call `io_getmedia` across Desktop (Electron), Android (Kotlin shell), and Web / PWA.
  - Eliminated IPC roundtrip amplification (reduced from 20+ sequential roundtrips per asset to 1), $O(N^2)$ string concatenation churn, and 3x memory buffering during asset loading.
  - Removed deprecated temporary holding cache infrastructure (`MediaCache.kt` on Android, `dataStore.cacheMedia` in Electron, and `mediaTransferCache` in Web).
  - Preserved cross-platform asset loading parity and host abstraction boundaries.
- **Modernized Legacy Tablet & Browser Relics**:
  - Removed obsolete 2014-era `PlatformBridge.path` filesystem seam across `PlatformBridge.ts`, `IO.ts`, `Sprite.ts`, `Page.ts`, `home.ts`, `editor.ts`, and test fixtures, unifying media resolution through the secure host bridge.
  - Replaced deprecated synchronous `XMLHttpRequest` fallback in `lib.ts` (`preprocessAndLoad`) with modern async `fetch()`.
  - Cleaned up vestigial sound registration relics in `ScratchAudio.ts`: replaced brittle `.wav`-only check in `loadProjectSound` with universal `Documents` fallback (fixing non-wav custom imported audio loading on Web), and removed obsolete comma-split duration parsing in `addSound`.
- **Camera Tool Geometry Cleanup & Database IPC Optimization**:
  - Cleaned up obsolete 2014 iOS hole-punch coordinate relics (`scale`, `devicePixelRatio`) in `Camera.ts` and modernized CSS video mirror transform in `webav.js`.
  - Optimized database IPC pipeline across `PlatformBridge.ts`, `preload.ts`, `ipc-handlers.ts`, and `browserClient.js` to pass typed intent objects directly without redundant JSON stringification/parsing roundtrips on Electron and Web, with safe defensive serialization at the Android adapter boundary (`webhost.js`).
- **SVG Image Pipeline Optimization**:
  - Eliminated redundant decode-then-re-encode cycles (`atob` $\rightarrow$ `utf8ToBase64`) during sprite and background loading in `Sprite.ts`, `Page.ts`, and `IO.ts`.
  - Replaced unsafe `atob` binary decoding with `base64ToUtf8` across asset pipelines, ensuring UTF-8 integrity for non-ASCII SVG text.
  - Short-circuited raster image detection in `IO.getImagesInSVG` prior to running full XML DOM parsing and regex formatting, accelerating sprite load times.
- **Unified Pointer Events & Multi-Touch Input Normalization**:
  - Eliminated coarse global `isTouch` boolean branching across UI components (`Home.ts`, `UI.ts`, `Thumbs.ts`, `Undo.ts`, `Scripts.ts`, `ScriptsPane.ts`, `Palette.ts`, `Scroll.ts`, `BlockArg.ts`, `Menu.ts`, `Sprite.ts`, `PaintAction.ts`, `Path.ts`, `Events.ts`).
  - Removed duplicate shadow `Events` class in `Home.ts` in favor of the centralized `Events` module.
  - Upgraded multi-touch guards to dynamically inspect pointer status (`('isPrimary' in e && !e.isPrimary) || (e.touches && e.touches.length > 1)`), providing seamless concurrent mouse, touch, and pen interaction without modality lock.
  - Replaced legacy iOS/tablet hit target heuristics and simplification thresholds in `Path.ts` with standard CSS pointer media queries (`pointer: coarse`).
  - Added global `touch-action: none` rules to `base.css` and `editor.css` to prevent unintended browser panning, pull-to-refresh, or zooming during drawing and block drag-and-drop.
  - Deprecated legacy `isTouch` export in `lib.ts`.
- **Fixed Camera Feed Interactivity, Snap Lock, and Modal Dismissal**:
  - **Eliminated Click Interception**: Fixed an issue where the camera feed overlay (`#cameraPickerDiv`) was styled with `z-index: 90000` and a 1000x1000px box covering the entire screen, trapping mouse and touch events above the `#cameraclose` exit button and `#capture` shutter button.
  - Added `pointer-events: none` on `cameraPickerDiv`, video feed, and overlay mask, while raising control bar z-indexes to `100005`.
  - Added multi-pointer support (`onpointerdown`), backdrop click-to-dismiss, and keyboard shortcuts (`Escape` to cancel, `Space`/`Enter` to snap).
  - Aligned camera feed overlay position and scale with `frameRect` and responsive UI scale.
  - Added resolution constraint fallback to `{ video: true }` in `getUserMedia` if specific shape dimensions are rejected by the hardware camera.
  - Added defensive capture error handling in host clients (`electronClient.js`, `browserClient.js`, `webhost.js`) to guarantee the modal and feed cleanly close if a snapshot is missing or fails.
  - **Web/PWA Camera Palette Availability**: Normalized `scratchjr_cameracheck` in `browserClient.js` and modernized type handling in `Paint.ts` and `PlatformBridge.ts`, resolving a type-coercion trap that previously hid the camera tool in the in-browser paint editor.

## [v2.2.0] - 2026-09-07

**Minor Release: Custom Audio Import, Recording Modal Unfreezing, and Cross-Platform Audio Playback (Issue #5).**

### New Features
- **Custom Audio File Import (`importaudio.svg`)**:
  - Added native-styled Audio Import button (`.recordimport`) to the recording modal.
  - Allows users to import external audio files (`.wav`, `.mp3`, `.ogg`, `.webm`, `.m4a`) directly into sprites.
  - Automatically reads, encodes, persists into project storage (`PROJECTFILES`), caches in runtime audio store, and registers new sound blocks dynamically into the green Sound palette.
  - Full cross-platform support across Desktop (Electron), Web / PWA (in-browser SQLite WASM + IndexedDB), and Android (Kotlin shell / WebView).

### Bug Fixes
- **Audio Recording Dialog Stacking Context & Touch Interactivity (Issue #5)**:
  - Mounted `#recorddialog` to document root (`document.body`) instead of inside `#frame`.
  - Fixes Issue #5 where CSS transforms on `#frame` created a separate stacking context, trapping `#recorddialog` behind the full-screen `#backdrop` (`z-index: 10000`) and causing the app to freeze with unclickable buttons.
  - Added native touch event handlers (`ontouchend`) across recording dialog buttons (`recorddone`, `recordimport`, and toggle buttons) for mobile/tablet touch responsiveness on Android and touch screens.
  - Added click/tap-to-dismiss behavior on `#backdrop` and dialog event propagation protection so users can tap outside the modal to safely close the recording dialog.
  - Added modern Chromium AudioContext autoplay resumption check in `webav.js` to ensure the audio meter and recording streams activate immediately without freezing.
- **Palette Microphone Slot Mouse & Touch Trigger**:
  - Removed legacy `if (isTouch)` check on `div.onmousedown` in `Palette.drawRecordSound` so mouse clicks on PC non-touch displays immediately open the recorder modal.
  - Styled microphone slot with `cursor: pointer` and added fallback in `paletteMouseDown` to prevent dragging the slot as a programming block.

## [v2.1.1] - 2026-09-04

**Patch Release: Fix Canvas Character Mouse Dragging and Prevent Block Disappearance in Upper Workspace.**

### Bug Fixes
- **Stage Pointer Coordinate Projection & Mouse Dragging**:
  - Replaced legacy matrix offset calculations in `Stage.getStagePt` with direct viewport projection via `this.div.getBoundingClientRect()`.
  - Fixes Issue #4 where characters on the stage could not be clicked, dragged, or repositioned with the mouse due to coordinate misalignment under responsive CSS scaling (`currentUiScale`).
  - Added native touch event listeners (`ontouchstart`, `ontouchmove`, `ontouchend`) to `Stage` and `Grid` overlays for unified touch and mouse parity across Desktop, Web, and Android.
- **Palette & Workspace Drop Detection**:
  - Reimplemented `globalx` and `globaly` in `lib.ts` using `getBoundingClientRect()` relative to `#frame` and `currentUiScale`, eliminating spurious center-origin scaling offsets.
  - Updated `Palette.getLandingPlace` to prioritize scripts area placement when the drop pointer or block center is within the scripts workspace (`gn('scripts')`), preventing blocks dropped into the upper white workspace from mistakenly deleting.
  - Added `Events.getEventPoint(e)` and standardized frame-relative mouse/touch coordinates in `Events.getTargetPoint(e)`.

## [v2.1.0] - 2026-09-03

**Minor Release: Horizontal Flip Block, Smart Asset Library Categorization & Search, 1-Click SJR Open Card, Web/PWA Storage Resilience, and UTF-8 Safe Serialization.**

### New Features
- **Horizontal Flip Motion Block (`flipX`)**:
  - Inspired by [`wangzongjun/ScratchJr`](https://github.com/wangzongjun/ScratchJr). Integrated `flipX` motion block into the Blue Motion palette (`BlockSpecs.ts`, `Prims.ts`, `Sprite.ts`).
  - Added vector block icon `FlipX.svg` with native sprite orientation flipping and reset on `goHome`.
- **Media Library Categorization & Real-Time Search**:
  - Inspired by [`wangzongjun/ScratchJr`](https://github.com/wangzongjun/ScratchJr). Added `LibraryEx.ts` classification engine for costumes and backgrounds.
  - Interactive category tab pills (`#libclassification`) and instant multi-token search box (`#libsearch`) in `Library.ts`.
- **Lobby 1-Click `.sjr` Import Card**:
  - Inspired by [`wangzongjun/ScratchJr`](https://github.com/wangzongjun/ScratchJr). Dedicated "Open" card next to "+" in the lobby (`Home.ts`) with cross-platform native file dialog support.
- **Unicode UTF-8 Safe SVG & Text Base64 Serialization**:
  - Added `utf8ToBase64` / `base64ToUtf8` utilities in `lib.ts` and integrated across `Sprite.ts`, `Page.ts`, `Paint.ts`, `IO.ts`, and `Library.ts`.
  - Fixes `DOMException: InvalidCharacterError` crashes on non-Latin1 / international text and emojis.
- **12-Language Native Localization**:
  - Full native translations for all new UI strings across all 12 supported locales (`en`, `zh-cn`, `es`, `fr`, `de`, `it`, `ja`, `nl`, `pt`, `sv`, `ca`, `th`).
- **Browser Storage Resilience & Concurrency Protection (Web/PWA)**:
  - Inspired by [`patdx/scratchjr`](https://github.com/patdx/scratchjr). Added multi-tab concurrency lock via Web Locks API (`navigator.locks.request`) to prevent multi-tab IndexedDB write races.
  - Added storage eviction protection via `navigator.storage.persist()`.
  - Added database corruption quarantine to archive damaged IndexedDB SQLite blobs under `db_bytes_corrupt_<timestamp>` before initializing fresh database.

## [v2.0.0] - 2026-09-03

**Major Milestone Release: Universal Multi-Target Architecture (Web/PWA on GitHub Pages, Desktop for Windows/macOS/Linux, and Native Android).**

### Web & PWA Port
- **In-Browser SQLite & IndexedDB Storage**:
  - Full client-side execution via `sql.js` (WebAssembly SQLite) paired with IndexedDB persistence (`STORE_SQLITE` and `STORE_MEDIA`), providing 100% relational query compatibility with Desktop and Android without server-side dependencies.
  - Complete PWA offline caching via Service Worker (`sw.js`) and web app manifest (`manifest.webmanifest`).
- **GitHub Pages Dual-Page Architecture**:
  - Live marketing and download showcase remains at the root URL (`/`).
  - Interactive Web App hosted at `/play/` with automatic launcher redirect and `.nojekyll` bypass.
  - Automated CI/CD deployment via GitHub Actions (`.github/workflows/deploy-pages.yml`).

### Cross-Platform Sharing & Core Bugfixes
- **1-Click Project Export (`exportit.svg`)**:
  - Added dedicated green export action button on project cards in the Lobby (visible on long-press or right-click).
  - Automatically routes to native Save File dialog on Electron, native Android Share Sheet on mobile, or file download on Web.
- **Electron Sharing Gap Resolved**:
  - Implemented `sendSjrUsingShareDialog` on `ElectronDesktopInterface` to enable project sharing from the project Info modal.
- **Save Before Export**:
  - Guarded editor export requests to trigger `ScratchJr.saveProject` before zipping, preventing empty or stale `.sjr` exports.
- **Import Resilience & SQLite Fixes**:
  - Added `ctime` generation in `IO.createProject`, fixing project chronological sorting in Lobby.
  - Added fallback thumbnail object in `IO.loadProjectFromSjr` to prevent cards with missing thumbnails from being dropped.
  - Replaced corrupted 1-byte binary chunking with native `FileReader.readAsDataURL(file)`.
- **UI & Ergonomic Polish**:
  - Repositioned Funky Red sprite on start screen (`top: -10%; left: 76%; height: 54%; z-index: 12`) to frame the logo and match visual weight across all platforms.

## [v1.9.0-android] - 2026-09-02 (Branch `mobile/android`)

**Native Kotlin Android port, hardware camera & microphone capture, transactional storage, touch navigation, and cross-platform `.sjr` import/export.**

### Android Port Architecture & Features
- **Native Android Shell (Option A)**:
  - High-performance Kotlin shell utilizing `WebViewAssetLoader` with domain `https://appassets.androidplatform.net`, `@JavascriptInterface` bridge (`AndroidBridge`), and native SQLite with Write-Ahead Logging (WAL).
  - Target Android 16 (API 36, mandatory Play target SDK) with `minSdk 24` (Android 7.0+).
  - Strict CI hygiene guard preventing generated build artifacts from being committed under `android/app/src/main/assets/`.
- **Shared AV & Hardware Capture**:
  - Unified web AV layer (`src/webav.js` and `src/webhost.js`) supporting microphone voice recording via MediaRecorder (Opus `.webm` / `.wav` data URIs) and paint-editor photo capture via `getUserMedia` and HTML5 canvas.
  - Native runtime permissions handling for `CAMERA` and `RECORD_AUDIO` with graceful degradation when denied.
- **Data Integrity & Storage Parity**:
  - Full desktop SQLite intent protocol compatibility without sending raw SQL across bridge.
  - Transactional project storage and `.bak` media rotation via atomic `Files.move(REPLACE_EXISTING)`.
  - Process-death resilience (`onPause` immediate project flush) and lifecycle cleanup.
- **Touch & Responsive Navigation**:
  - Full touch input compatibility with `bindTap` shims preventing touch-delay and event blocking.
  - Fullscreen immersive mode (`shortEdges` cutout handling, hidden system bars).
  - Native back-button dispatch handling in `MainActivity`.
- **Interoperability (.sjr Import & Export)**:
  - System file intent handler (`android.intent.action.VIEW`) supporting `application/x-scratchjr-project` content URIs with transactional import into SQLite database.
  - Native Android Share Sheet (`Intent.createChooser`) integration for project `.sjr` sharing and stage PNG export via `FileProvider`.

## [v1.8.0] - 2026-08-31

**Deep engineering audit remediations, WebRTC hardware permissions, hybrid Smartboard/pointer input resilience, and production MSI release pipeline.**

### Features & Security Hardening
- **WebRTC Hardware Permissions (Camera & Microphone)**:
  - Whitelisted `'media'`, `'mediaKeySystem'`, `'microphone'`, `'camera'`, `'audioCapture'`, and `'videoCapture'` in main-process permission handlers (`window-lifecycle.ts`), eliminating silent hardware blocking during sound recording and character photo snapshots on Electron 43+ (Chromium 150).
- **Hybrid Input & Smartboard Touch/Pointer Resilience**:
  - Enhanced `Events.getTargetPoint` to defensively extract coordinates across `MouseEvent`, `TouchEvent` (active and changed touches), and `PointerEvent`, preventing `NaN` drag calculations and dropped blocks on classroom Smartboards, touchscreen laptops, and stylus pens.
  - Concurrently bound mouse and touch move/end listeners during active drag sessions.
- **Data Integrity & Thumbnail Protection**:
  - Updated `DatabaseManager.mediaInUse` to verify both `json` and `thumbnail` columns in `PROJECTS`, preserving project preview PNGs and raster thumbnails (`ALTMD5`) from premature deletion during asset cleanup.
  - Added startup detection and cleanup of orphaned SQLite `.tmp` transaction files.
  - Surfaced user-facing alert dialogs when unrecoverable database corruption occurs.
  - Made `.sjr` project import fully transactional (asset extraction and thumbnail validation must complete before project row insertion) with error dialogs for corrupted archives.
  - Hardened SVG imports by confining `xlink:href` strictly to `data:` URIs and clamping canvas dimensions to $[1, 4096]\text{px}$.
- **Supply Chain & MSI Fleet Deployment**:
  - Pinned all 5 GitHub Actions in the release workflow to immutable 40-character commit SHAs with scoped `contents: read` permissions.
  - Added SHA-256 integrity verification (`6ac824e...`) for WiX 3.14 binaries in CI.
  - Pinned stable MSI `UpgradeCode` (`{E4346E7F-98B4-4602-9FAA-5AF8C9844BA7}`), default `perMachine` install mode, and injected uninstallation cleanup action for `REMOVE_DATABASE=1`.
  - Wired code signing parameters (`windowsSign` and `osxSign`/`osxNotarize`) in packaging scripts.
  - Updated esbuild compiler target to `chrome150`.

### Documentation
- Published comprehensive architecture guide ([`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md)), security threat model ([`docs/THREAT-MODEL.md`](./docs/THREAT-MODEL.md)), school deployment runbook ([`docs/SCHOOL-DEPLOYMENT.md`](./docs/SCHOOL-DEPLOYMENT.md)), and release maintainer procedures ([`docs/RELEASE.md`](./docs/RELEASE.md)).

### Testing & Verification
- Added `tests/unit/audit-remediation.test.js` covering all remediations, reaching **153 automated unit tests** across 18 test files (100% green).

## [v1.7.5] - 2026-08-28

**Custom Image Import for Characters & Backdrops, drag-and-drop file loading, and robust raster-to-SVG wrapping.**

### Features & Enhancements
- **Custom Image Import (Characters & Backdrops)**:
  - Added dedicated **Import Media Button** (`importmedia.svg`) to both Character and Backdrop library modals.
  - Added native **Drag-and-Drop** file loading onto the open library modal for quick desktop asset additions.
  - Supports `.png`, `.jpg`, `.jpeg`, and `.svg` image formats with automatic filename sanitization.
  - Seamless raster-to-SVG wrapping with embedded image data to guarantee full compatibility with physics, scaling, animations, paint editor overlays, and `.sjr` cross-device sharing.
  - Generates crisp 120x90 canvas thumbnails and registers imported assets directly into the SQLite database.
- **Library Query Normalization**:
  - Relaxed query filters so user-imported assets with various image formats display immediately.
  - Added debounce guard and unified event flow to prevent double duplication in lobby.

### Testing & Verification
- Added `tests/unit/custom-image-import.test.js` verifying image filename sanitization and library header initialization.
- 143 automated unit tests across 17 test files; full end-to-end CDP simulation verifying PNG and JPG image imports in Electron.

## [v1.7.4] - 2026-08-28

**Kid-friendly Paint Editor shape tools, project remix duplication, and scoped desktop shortcuts.**

### Features & Enhancements
- **Paint Editor Shape Tools**:
  - Added dedicated **Straight Line Tool** (`line`) with 45° angle snapping via `Shift`.
  - Added **5-Pointed Star Tool** (`star`) generating smooth vector paths with full paintbucket fill support.
  - Added geometric constraint snapping: hold `Shift` while dragging to draw perfect squares, circles, and equilateral triangles.
  - Refactored paint palette left toolbar layout with proportional icon scaling (`background-size: contain`) and centered stroke width selectors to prevent icon and preview overlaps.
  - Enriched color swatch palette with radiant gold (`#FFD700`) and cleaned up whitespace issues in color definitions.
- **Project Duplication ("Remix")**:
  - Added 1-click **Duplicate/Remix** button to project tiles in the Lobby to create instant safe copies of projects with all pages, sprites, and scripts preserved.
  - Added kid-safe **500ms press-and-hold** (or right-click) edit mode to protect children from accidental deletions or duplications.
  - Symmetrical button placement on lobby project cards (Delete on top-left, Duplicate on top-right).
- **Window-Scoped Keyboard Shortcuts**:
  - Replaced Electron's OS-wide `globalShortcut` with window-scoped `before-input-event` listeners. Hotkeys (`Ctrl+S`, `Ctrl+Z`, `Ctrl+Shift+Z`/`Ctrl+Y`, `Ctrl+N`) now only execute when ScratchJr is active and focused.

### Testing & Verification
- Added `tests/unit/paint-shapes.test.js` verifying vector path generation, star vertices, and swatch palette contracts.
- Added `tests/unit/project-duplicate.test.js` verifying unique name generation and lobby control safety states.
- 141 automated unit tests across 16 test files; end-to-end smoke test and pointer interaction test harnesses clean.

## [v1.7.3] - 2026-08-27

**Platform naming normalization & cleanup.**

### Refactoring & Architecture
- **Modern Platform Module**: Replaced legacy `src/app/src/iPad/` (`iOS.ts`, `IO.ts`, `MediaLib.ts`) with modern `src/app/src/platform/` (`PlatformBridge.ts`, `IO.ts`, `MediaLib.ts`).
- **PlatformBridge & Aliases**: Introduced `PlatformBridge` class as the primary desktop host interface with backward-compatible `iOS` export aliases and `window.PlatformBridge` / `window.iOS` bindings.
- **Project Format Version Encapsulation**: Encapsulated project archive format version string as `PROJECT_FORMAT_VERSION = 'iOSv01'` in `platform/IO.ts` to preserve SQLite database and `.sjr` file interchange compatibility.
- **Desktop Platform Flags**: Set `isDesktop = true`, `isElectron = true`, `isiOS = false`, `isAndroid = false` in `src/app/src/utils/lib.ts`, eliminating obsolete Android/mobile branches and soft-keyboard hooks.
- **In-App Help Views**: Renamed `#ipad-project-view-wrapper` to `#project-view-wrapper` and `.ipad-project-view` to `.project-view` in HTML templates and stylesheets.

### Testing & Verification
- Migrated tests from `tests/unit/ios-setfield.test.js` to `tests/unit/platform-bridge-setfield.test.js` with backward-compatibility alias assertions.
- Updated all test fixtures and mocks to use `src/app/src/platform/`.
- All 132 automated unit tests passing; clean strict typecheck and linter.

## [v1.7.2] - 2026-08-27

**Code cleanup release.** No user-facing behavior changes.

### Cleanup
- **Dead code removed** (~970 lines): 46 renderer methods/functions that were
  never called (Path, Layer, SVGTools, Camera, Sprite, UI, Undo, Events, Block,
  BlockSpecs, Matrix, SVG2Canvas), plus the whole Stage debug-mask block and
  unimported `STAGE_WIDTH`/`STAGE_HEIGHT` constants.
- **Deduplication**: shared CDP plumbing extracted to `scripts/cdp-session.js`
  (used by `npm run smoke` and `npm run interact`); four test helper modules
  single-sourced under `tests/unit/helpers/` — zero test assertions changed.
- **Main-process shrink**: removed six never-true `DEBUG_*` flags and their
  ~34 guards; eliminated data-store pass-through wrappers; merged the duplicated
  auto-recovery block in `open()`; dropped the unused `string` variant of
  `stmt()`/`query()`; `ensureDir` → `fs.mkdirSync({ recursive: true })`;
  `globalShortcut` registrations table-driven; `io_getfile`/`io_getmedia`
  share one handler; unused `_currentTag` parameter and duplicate
  `UpdateInfo` interface removed.
- **Config/CI**: dead `eslintIgnore` key, stale `.eslintignore` line, unused
  `forge.config.js` variables, and the unused workflow_dispatch `tag` input
  plus echo-only verify lines removed; `docs/development.md` now points at the
  real packaged smoke command.

### Fixes
- **Release-version drift guard**: `scripts/build-renderer.js` now rewrites
  `src/app/settings.json`'s `scratchJrVersion` to match `package.json` at
  every build, so the in-app About / project metadata screens always show
  the current version instead of a stale baked-in value.
- **CI version consistency**: the release workflow now refuses to publish if
  the pushed tag's `vX.Y.Z` doesn't equal `package.json` `version` (no more
  MSI artifacts shipping a different label than the tag), and verifies the
  packaged `settings.json` `scratchJrVersion` matches the tag at the end
  of the build.

### Verification
- `npm run lint` 0 · `npm run typecheck` 0 · `tsc -p tsconfig.main.json` 0
- `npm test` 131/131 passing · `npm run smoke` PASS

## [v1.7.1] � 2026-08-26

**Share & polish release.** Projects can now leave the machine as easily as
they arrive.

### Features
- **`.sjr` Import**: drag a `.sjr` project file anywhere onto the lobby;
  assets merge, names dedupe, and the lobby refreshes automatically.
- **`.sjr` Export**: `File` ? `Export Project (.sjr)...` saves the open
  project as a shareable `.sjr` (native save dialog, `.sjr` filter).
- **Stage PNG Export**: `File` ? `Export Stage as PNG...` renders the
  current page at 960�720 into a chosen PNG.

### Fixes
- **jszip 3 migration for the dormant share paths**: `zipProject` /
  `loadProjectFromSjr` used jszip 2 sync APIs (`generate`/`load`/
  `asBinary`) that are throw-stubs on the bundled jszip 3.10 � both would
  have crashed on first use. Rewritten onto `generateAsync`/`loadAsync`.
- **Distinct DB error codes** (`-1` closed, `-2` intent rejected,
  `-3` SQL error) with renderer-side reason logging, replacing the single
  ambiguous `-1` sentinel; project-open guard simplified.
- **Media cache is LRU with a 64 MB byte budget**, replacing FIFO-by-
  insertion at an entry count.

### Housekeeping
- Removed stale handoff docs, one-off fix scripts, and the outdated IPC
  inventory; refreshed `docs/README.md` and main README.
## [v1.7.0] � 2026-08-24

**Modernization release.** The legacy tablet architecture was refactored to a
typed, tested, sandboxed desktop architecture while preserving full project
compatibility.

### Security & storage
- **Eval-free renderer:** CSS preprocessing no longer uses `Function()`; all
  page CSPs dropped `'unsafe-eval'`.
- **Structured database intents:** the renderer no longer sends SQL text over
  IPC. Statements are composed main-side from allowlisted tables/columns with
  bound parameters (the old keyword-denylist validator is gone).
- **File-backed media:** project assets now live as files under
  `Documents\ScratchJR\media` instead of base64 rows inside the database,
  with a verified one-time startup migration, read-fallback for legacy
  databases, and atomic writes. Database saves shrink accordingly.
- Async (non-blocking) media reads in the main process.

### Architecture
- **Engine/UI separation:** all `editor/engine` + `editor/blocks` modules now
  talk to UI singletons through a typed `EnginePorts` seam and to editor state
  through a kind-tagged model registry (`modelRegistry.ts`) � the invisible
  `div.owner` expando object graph is gone.
- **Per-page bundles:** esbuild code splitting gives each screen only its own
  code (lobby/start no longer parse the block engine or paint editor).
- Keyboard shortcuts (Ctrl+S/Z/Shift+Z/N) are functional; close handshake
  works from every page; appEntry is import-side-effect-free.

### Reliability
- Updater: ETag-based conditional GitHub checks (rate-limit friendly),
  prerelease-safe version comparison, quota diagnostics, silent launch check.
- Debug log rotation at boot (5 MB cap per generation).
- Deduplicated crash handlers; hardened path containment unified in
  `lib/path-utils`.

### Quality
- 127 unit tests including golden undo/save-reload flows, DB intent
  validation, media migration, ETag caching, and setfield parameterization.
- New CDP harnesses: 
pm run smoke` (boot ? lobby ? editor ? help ? media
  round-trip) and 
pm run interact` (real pointer drags: sprite move,
  palette?script block docking, undo replay).

## [v1.5.5] — 2026-08-14

**Stage visibility fix.** The responsive layout now reserves enough vertical
space for the fixed-size stage canvas, preventing its lower edge from being
covered by the block palette on shorter windows.

## [v1.5.4] — 2026-08-14

**Startup hotfix.** Prevented the responsive scripts resize from updating the
scroll canvas before the project page exists, which could leave the editor
stuck behind its loading backdrop.

## [v1.5.3] — 2026-08-14

**Responsive editor workspace.** The stage and scripts area now adapt to the
available window height, giving the coding workspace usable space on smaller
desktop displays. Script canvases, scroll containers, and navigation arrows
resize together when the layout changes.

## [v1.5.2] — 2026-08-12

**Fixes the character-flood bug.** Clicking the character picker could keep
adding characters after the picker closed (a closed picker retained its
selection and mouse handlers, and adds could re-enter while a sprite was
still loading). Fixes:

- Picker close now resets selection state and detaches mouse handlers; adds are
  guarded against re-entry while a sprite is loading
- Sprite registration in `page.sprites` is now idempotent — a sprite re-created
  with the same id (reload, undo replay) can no longer accumulate duplicate
  entries
- Regression tests for both (102 → 103 tests)

**Developer experience:**

- 
pm install` now builds the renderer bundle (fresh clones boot immediately)
- Removed dead `UI.scrollContents`
- New engine tests: Hop / Repeat / Say primitives, Undo page-order chain
- CI boot-smokes the packaged Windows build before release (catches packaging
  regressions like the missing-bundle one from v1.5.0/v1.5.1)

## [v1.5.1] — 2026-08-12

**Fully strict, zero-`any` renderer.** `tsc --noEmit` is clean under
`strict: true` (noImplicitAny, strictNullChecks, strictFunctionTypes,
strictPropertyInitialization, …). All remaining `any` annotations and
`Record<string, any>` bags were replaced with real types: the project file
format is typed (`ProjectData`/`PageData`/`SpriteData`/`EncodedStrip`), the
drag system uses a typed `DragElement`, and the `HTMLElement.next` vs
`ChildNode.next` declaration clash (which broke element assignability under
TS 7) was resolved.

**Renderer test coverage** (new jsdom harness, 98 tests total):

- Script-strip decode/re-encode round-trip (the project file format, incl. loop nesting and arg encoding)
- Page-bag encode/decode round-trip
- Runtime primitive execution (Home / SetSpeed / Show / Hide)
- Scroll-aware page-strip caret math

**Editor polish:**

- The "+ add character" button can no longer be hidden — the character sidebar is sized to fit it at any window size
- The "+ page" button stays pinned at the bottom of the page strip while pages scroll beneath it
- The character strip scrolls natively — mouse wheel works without clicking the list first, and the custom scrollbar tracks the real position (previously drag-only, with a stale indicator)

**Release pipeline fixes:**

- The renderer bundle is now built before packaging (locally and in CI). The bundle is gitignored, so earlier CI releases shipped apps **without** it — they could not load their UI. Every release is now boot-verified.
- CI matrix now produces all five build jobs (an `include` collision had silently dropped the x64 Linux/macOS targets).

## [v1.5.0] — 2026-08-12

**Editor freedom:**

- Pages per project: hardcoded 4 → **8 by default**, configurable via `maxPages` in `settings.json`
- Scrollable page strip (auto-scrolls to the current page)
- Larger character sidebar (~5–6 visible; characters per page were never capped)
- Lobby thumbnails clamp the page-count badge cleanly for multi-page projects

**Full TypeScript migration** — all 56 renderer files `.js` → `.ts`, every
class declares its fields, `tsc --noEmit` clean (noImplicitThis +
useUnknownInCatchVariables; full strict shipped in v1.5.1). Migration-surfaced
bug fixes: sql-validator boot failure, `Record.saveSoundandClose` typo,
`currentProject` getter-only static, paint close-button render, guarded
`findKeyframesRule`.

## [v1.4.0] — 2026-08-11

Full modernization (8 phases):

- **Electron 22 → 42.8.1** (Chromium 134), Node 22/26 compatible
- **IPC**: synchronous `sendSync` (renderer-freezing) → async `invoke`/`handle` (19 channels)
- **Security**: 
odeIntegration: true` → `sandbox: true`, CSP on all pages, SQL validation, navigation/permission restrictions, window-open denied
- **Main process**: 1,122-line monolith → 94-line orchestrator + 5 focused modules
- **Renderer**: global vendor scripts → esbuild bundler, explicit ESM imports
- **Tests**: 0 → 80 (vitest: IPC, SQL, paths, layout)
- **CI**: lint + test + SHA256 checksums + version verification; 26 known vulnerabilities → 0

## [v1.3.x] — original port fixes

19 bug fixes across the main process, renderer engine, and UI (see git history
for details): desktop mouse interaction, async IPC `event.returnValue`, save-on-close
data loss, memory leaks, 5 SQL injection parameters, deprecated APIs, and more.

[Unreleased]: https://github.com/richiesamlie/ScratchJr-Desktop-Reborn/compare/v1.5.2...master
[v1.5.2]: https://github.com/richiesamlie/ScratchJr-Desktop-Reborn/releases/tag/v1.5.2
[v1.5.1]: https://github.com/richiesamlie/ScratchJr-Desktop-Reborn/releases/tag/v1.5.1
[v1.5.0]: https://github.com/richiesamlie/ScratchJr-Desktop-Reborn/releases/tag/v1.5.0
[v1.4.0]: https://github.com/richiesamlie/ScratchJr-Desktop-Reborn/releases/tag/v1.4.0
