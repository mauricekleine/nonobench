---
name: nonobench-video
description: >-
  Build, edit, preview, and render Nonobench announcement videos in `video/` with Remotion.
  Use when changing scenes, timing, brand tokens, provider colors or logos, audio, or rendering
  frames and clips for Nonobench videos.
---

# Nonobench video

The `video/` package is a standalone Bun + Remotion project (`1920x1080`, `30` fps) using `remotion`, `@remotion/cli`, `@remotion/media`, `@remotion/transitions`, and `@remotion/google-fonts`.

## Project structure

- `video/src/Root.tsx`: registers the full composition (`NonobenchV12`) and individual preview compositions under `NonobenchV12-Scenes`.
- `video/src/NonobenchV12.tsx`: composes the persistent room (`Background`, `Grain`), soundtrack `<Audio>`, and scene cross-fades via `TransitionSeries` + `fade()`.
- `video/src/timing.ts`: defines the 120 BPM bar clock (`FPS`, `BPM`, `SCENE_BARS`, `SCENES`, `TRANSITION`, `beat(bar, beatInBar)`). Change BPM or bar counts here so visuals and music stay aligned.
- `video/src/brand/`:
  - `theme.ts`: Superthread void tokens (`C`), `SIZE_COLORS`, `PROVIDER_COLORS`, fonts (`Unbounded`, `Figtree`, `Fragment Mono` via `@remotion/google-fonts`), `snap`, and `clamp`.
  - `provider-logo.tsx` and `PROVIDER-LOGOS-LICENSE.md`: provider SVG paths and fallback initial badge.
  - `Background.tsx`, `Nonogram.tsx`, `sfx.tsx`, `ui.tsx`: shared stage, puzzle renderer, sound cues, and UI primitives.
- `video/src/scenes/`: one component per scene.
- `video/src/data/nonobench.json`: generated leaderboard and puzzle snapshot refreshed by `bun run sync-data`.

## Remotion conventions in this repo

- Drive every animation from `useCurrentFrame()` and `interpolate()` (with `clamp` and `snap` from `src/brand/theme.ts`) or `spring()`; avoid CSS transitions and `requestAnimationFrame`.
- Load static assets from `video/public/` with `staticFile("...")`.
- Import `<Audio>` from `@remotion/media`. Trimming props (`trimBefore`, `trimAfter`) take **frames** (for example `2 * fps`), not seconds.
- Remember that `TransitionSeries` overlaps adjacent sequences by `TRANSITION` frames; keep `SCENES` in `src/timing.ts` in sync when adding or reordering scenes.
- Keep `video/remotion.config.ts` (`Config.setRspack(true)`, `jpeg` frame format, overwrite output) aligned with CLI renders.

## Commands (run from `video/`)

- Preview in Studio: `bun run dev`
- Refresh data from production or local site: `bun run sync-data` or `bun run sync-data -- --from http://localhost:<port>`
- Still-frame smoke test: `bunx remotion still <composition> out/frame.png --frame=<n>` (`out/` is gitignored)
- Full render and loudness mastering:
  - `bun run render NonobenchV12 out/nonobench-v1.2.mp4`
  - `bun run master out/nonobench-v1.2.mp4` (produces `-14 LUFS` / `-1 dBTP` `.master.mp4`)
- Sound effects and music:
  - Free local synth cues: `bun run synth-sfx`
  - Paid ElevenLabs scripts (`bun run compose-music <label>`, `bun run generate-sfx`): require `ELEVENLABS_API_KEY` and spend credits. Run `--plan` for free and get Maurice's approval before paid calls.
- Checks: `bun run lint && bun run typecheck && bun run build`

## Dependencies

Upgrade `remotion` and all `@remotion/*` packages together at one exact version through `mk-dependency-upgrades`. Never run `remotion upgrade`, which bypasses `minimumReleaseAge`.
