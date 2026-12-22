# Agent Instructions

- To inspect or verify a running UI, use the global `agent-browser` skill (the pinned `agent-browser` CLI); use Chrome DevTools MCP only for performance traces.

## Formatting and linting

The pinned Bun release supplies `bun fmt` and `bun lint`. The pre-commit hook (husky, set up by `bun install` at the root) runs `bun fmt --staged`, then `bun lint --staged`. `[fmt]` and `[lint]` in the root `bunfig.toml` set the style and the ignored paths; video and visualizer keep their `.oxlintrc.json`, which `bun lint` reads. Run `bun fmt` or `bun lint` at the root for the whole repo.

## Dependencies

Upgrades follow the `mk-dependency-upgrades` skill; holds live in `taze.config.ts`. `bench`, `video` and `visualizer` are separate Bun projects with no root workspace; `data` is a uv project.

- Checks: root `bun fmt --check && bun lint && FALLOW_AUDIT_BASE=origin/main bun run architecture` on feature branches; bench `bun run typecheck && bun test`; video `bun run lint && bun run typecheck && bun run build`; visualizer `bun run lint && bun run typecheck && bun test && bun run build && bun run smoke`; data `uv run python -m py_compile *.py`. The video and visualizer `lint` scripts run `oxlint --type-aware --deny-warnings`.
- Groups: `ai` with `@ai-sdk/*` (shared `@ai-sdk/provider-utils`); `@tanstack/react-start` pins `@tanstack/react-router`; all `@remotion/*` and `remotion` at one exact version; `oxlint` with `oxlint-tsgolint`. Type-checks run `bun --check` (never `bun check`, which runs a `check` script when one exists), so every package's `packageManager` Bun and exact `typescript` pin move together at the version `bun -p process.versions.typescript` prints.
- Smoke test: visualizer `bun run build && bun run preview` (the production server on port 3000), then with `agent-browser` open `/puzzles`, step through puzzles and select a model answer. video `remotion still <composition> out.png --frame=<n>` and look at the frame.
