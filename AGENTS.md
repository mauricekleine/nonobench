# Agent Instructions

- To inspect or verify a running UI, use the global `agent-browser` skill (the pinned `agent-browser` CLI); use Chrome DevTools MCP only for performance traces.

## Operating posture

Nonobench operates at small-team, experimental stakes. Move fast on reversible visualizer, benchmark, and video bets; slow down and verify thoroughly on published benchmark data, scoring correctness, and public contracts. Search before building, fix root causes, verify the complete outcome, and leave every file you touch cleaner than you found it. Fix small problems in files already in scope; report out-of-scope findings rather than widening the PR (exempt read-only reviews).

Apply these design checks silently (never name them in prose, code, or reviews):

- **Partial evaluation:** substitute today's known facts (`N`, how to undo the simpler version, what breaks without the change) and prune unreachable branches; corrupted benchmark results or irreversible loss is a valid witness.
- **Zero-noun base and witness:** draft the version with no new role, tier, flag, list, or service first; every added mechanism requires a concrete execution that fails without it and succeeds with it.
- **Exception as bug report:** when a fix adds a skip list or special case, fix the underlying rule or bottleneck instead.
- **Cut the execution trace:** stop immediately after every external effect, trace who owns the residue and how recovery converges, and preserve distinct failure states (success, rejection, unknown) without silent erasure.
- **Perturb the constant:** name what a green test or benchmark holds fixed and vary that axis before trusting it or adding caches.

Default unresolved in-scope choices inside a PR and record them in the PR body's assumption ledger (choice, alternative, commit to revert). Get explicit authority before pushes to shared branches, manual deployments, deleting durable data or published artifacts, spending, external messages, or scope changes. Keep canonical docs in present tense and plain, direct language with zero em dashes; reconcile or delete competing rules before adding new ones.

## Formatting and linting

The pinned Bun release supplies `bun fmt` and `bun lint`. The pre-commit hook (husky, set up by `bun install` at the root) runs `bun fmt --staged`, then `bun lint --staged`. `[fmt]` and `[lint]` in the root `bunfig.toml` set the style and the ignored paths; video and visualizer keep their `.oxlintrc.json`, which `bun lint` reads. Run `bun fmt` or `bun lint` at the root for the whole repo.

## Dependencies

Upgrades follow the `mk-dependency-upgrades` skill (never `remotion upgrade`, which bypasses `minimumReleaseAge`); holds live in `taze.config.ts`. `bench`, `video` and `visualizer` are separate Bun projects with no root workspace; `data` is a uv project.

- Checks: root `bun fmt --check && bun lint && FALLOW_AUDIT_BASE=origin/main bun run architecture` on feature branches; bench `bun run typecheck && bun test`; video `bun run lint && bun run typecheck && bun run build`; visualizer `bun run lint && bun run typecheck && bun test && bun run build && bun run smoke`; data `uv run python -m py_compile *.py`. The video and visualizer `lint` scripts run `oxlint --type-aware --deny-warnings`.
- Groups: `ai` with `@ai-sdk/*` (shared `@ai-sdk/provider-utils`); `@tanstack/react-start` pins `@tanstack/react-router`; all `@remotion/*` and `remotion` at one exact version; `oxlint` with `oxlint-tsgolint`. Type-checks run `bun --check` (never `bun check`, which runs a `check` script when one exists), so every package's `packageManager` Bun and exact `typescript` pin move together at the version `bun -p process.versions.typescript` prints.
- Smoke test: visualizer `bun run build && PORT=<free> bun run preview`, then with `agent-browser` open `/puzzles`, step through puzzles and select a model answer. video (from `video/`): `bunx remotion still <composition> out/frame.png --frame=<n>` and look at the frame (`out/` is gitignored).
