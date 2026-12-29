# AGENTS.md — Xonix Arcade Clone

## Project Overview
Build a cross-platform HTML5 Canvas arcade clone of **Xonix** using **Vite + TypeScript**.
Primary initial test environment: Windows; must remain portable across Windows, macOS, and Linux.

## Language & Localization Rules
- **Codebase & docs (mandatory English):** All source files, types, identifiers, comments, tests, scripts, docs, and commit messages MUST be written in English.
- **User-facing UI (multi-language):** Never hardcode UI strings inside rendering or engine logic. Centralize all copy in an i18n dictionary (e.g., `src/i18n/locales/*.ts`) with English as default fallback and Italian support from day one.

## Cross-Platform Portability Rules
- Avoid OS-specific shell commands, batch scripts, or hardcoded path separators (`\` vs `/`). Use Node/Vite cross-platform scripts and `path.join` / `node:path` in tooling.
- Keep line endings consistent across Windows, macOS, and Linux by maintaining an `.editorconfig` file with `end_of_line = lf` and a `.gitattributes` file for text normalization, preventing noisy Git diffs.
- Use `KeyboardEvent.code` (e.g., `ArrowUp`, `KeyW`, `Space`) instead of `KeyboardEvent.key` for all game controls to ensure consistent behavior across different keyboard layouts and OSes.
- Use standard Web APIs (`requestAnimationFrame`, HTML5 Canvas, Web Audio API) with no Electron/native dependencies in the core game.
- Do not rely on case-sensitive import omissions: match exact file casing on all imports.

## Architecture & Module Boundaries
Keep game logic decoupled from DOM/Canvas rendering:
- `src/game/types.ts` — Core state, cell enums, entities, input snapshots.
- `src/game/grid.ts` — 2D grid helpers, border initialization, iterative BFS/flood-fill capture.
- `src/game/engine.ts` — Fixed/clamped timestep loop, movement, trail capture, enemy physics, collisions, scoring.
- `src/game/renderer.ts` — Canvas rendering and HUD layout.
- `src/i18n/` — Locale dictionaries, detector/switcher, fallback logic.
- `src/audio/` — Optional Web Audio API synthesizer with mute toggle.
- `src/main.ts` — App bootstrap, input listeners, resize/DPR handling.

## Vibe Coding Workflow for Cursor
- Work in small, verifiable milestones; do not rewrite unrelated modules during a task.
- Before multi-file edits, propose a concise plan and list the files to touch.
- Prefer pure, deterministic functions for grid and collision rules so they are easy to test.
- Avoid deep recursion on the grid (use iterative queues/typed arrays for flood fill).
- Add no external runtime dependencies without explicit justification.

## Verification Checklist
Before finishing a task:
1. Run typecheck (`npx tsc --noEmit`) and build (`npm run build`).
2. Confirm no untranslated hardcoded strings were added to `src/game/` or `src/main.ts`.
3. Verify keyboard controls (using `event.code`), pause/restart, and canvas scaling at standard DPR.
4. Confirm `.editorconfig` (LF) and exact import casing are respected.