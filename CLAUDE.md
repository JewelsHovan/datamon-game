# CLAUDE.md

A 2D pixel-art 1v1 fighting game ("Compass: Cardinal Clash"; the repo and earlier docs call it "Datamon: Merge Conflict") built from the Datamon assets: Compass people fight and summon "battlemon" creatures for supers.

## Status

Playable and live at https://datamon-game.julienh15.workers.dev; specs are in progress (`./dm specs`). `docs/game-design.md` holds every design decision, the binding game loop architecture rules, and the spec roadmap. Read it before writing or tackling a spec.

## Commands

Use `./dm` (`scripts/dm.mjs`) rather than raw npm, vite or wrangler. Every command has an exit code, logs to `.dm/logs/`, and takes `--json`.

- `./dm doctor` before anything else in a fresh checkout; `./dm check` (typecheck, test, build) before handing work off.
- `./dm dev` / `./dm dev stop`: background dev server on a free port. Use its printed URL; other sessions may hold 5173.
- `./dm preview`: a Cloudflare preview URL that is not live. Use it to show work or to point `game-qa` at a deployed build.
- `./dm deploy`: local production deploy. Only from `main`, with a clean tree, after the gates; it smoke-tests the live URL.
- `./dm release [vX.Y.Z]`: pushes `main` + a `v*` git tag (auto-naming `vYYYY.MM.DD` when omitted) so `.github/workflows/deploy.yml` runs the gates, deploys to Cloudflare using the repo's `CLOUDFLARE_API_TOKEN` secret (no local `wrangler login` account switching), and smoke-tests the live URL. Deploy/release only when the user asks.

Stack: Vite + TypeScript + Canvas 2D (no engine), Vitest, npm. `src/sim` is a pure, deterministic 60 Hz simulation and must stay free of DOM, clock and `Math.random`.

## Assets

- `public/datamon/portraits/<slug>.webp`: 40 people portraits.
- `public/datamon/walk/<slug>.webp`: 4-direction walk sheets for the same 40 people (down, up, left, right; 4 frames each).
- `public/datamon/battlemons/<slug>.webp` and `battlemons/icons/<slug>.webp`: 35 creatures, 7 in each of 5 domains (AGENT, CONFIG, CONTEXT, MCP, PROMPT).
- `src/data/datamonCatalog.js`: registry with names, colors, sprite cell sizes and per-frame metrics. Asset URLs are relative (`./datamon/...`), so they resolve when `public/` is served at the root. Ids 0..5 are leftover voxel skins from the project the assets came from (`../minecraft-clone`) and can be ignored.

People are real colleagues: keep their portrayal friendly.

## Project HQ

A private artifact shows progress and holds decisions the user can change: https://claude.ai/artifact/TFmTP3paD4poGDEpNrJkq6

- Its data lives in the artifact's database (ArtifactData tool, that URL): `hub/project` (`phase`, `nextAction`, `nextHint`), `hub/log` (`entries`, newest first, keep at most 30), `specs/<NNN>` (`status`, `criteria` and `tasks` as `{done, total}`, `file`; `planned` means not written yet), `decisions/<id>` (`options`, `choice`, `appliedChoice`, `state`, `note`).
- **Keep it current.** Whenever a spec is created or changes status, update its `specs/<NNN>` doc, the `hub/project` phase and next action, and prepend a `hub/log` entry. Pin writes with `if_version`.
- **Apply the user's picks.** At the start of a session, or when the user says "apply my HQ decisions", list `decisions` whose `state` is `decided` or `changed`. Fold each choice (and its `note`) into `docs/game-design.md` and any affected spec, then set `appliedChoice` to the choice and `state` to `applied`. Tell the user what changed.
- The page itself is `hq/template.html`. Rebuild with `uv run --with pillow python -I hq/build_hq.py` (writes the gitignored `hq/index.html`), then republish with the Artifact tool passing the URL above. Layout changes only; data never goes in the page source.

## Dev loop

Every change ships through a pull request: `/change` -> `/ship` -> `/land`.

- `/change <request>`: when the user asks for a change, use this skill. It puts the change on its own `<type>/<slug>` branch (a worktree if the checkout is dirty or on someone else's branch), implements it, runs `./dm check` (plus `game-qa` for visible changes), commits by path, and hands off.
- `/ship` (the user types it; never invoke it): pushes, opens the PR, reviews it, and fixes CI failures and comments until it is merged or closed. `/steward` does the same for an existing PR without the review.
- `/land`: squash-merges the green PR, updates `main` and removes the branch or worktree. `/land --release` then runs `./dm release` and watches the deploy.
- `/flow`: where things stand and the next command to type (`/flow help` for the cheat sheet).

CI (`.github/workflows/ci.yml`) runs typecheck, test and build on every PR and push to `main`. Merging never deploys; only a `v*` tag does.

## Workflow

Spec-driven. Specs live in `specs/` (see `specs/README.md`). When `/spec-tackle` finishes, `/change finish` packages its work for `/ship`.

- `/spec-create <idea>`: write a spec with testable acceptance criteria.
- `/spec-tackle [N]`: implement a ready spec and prove its criteria.
- `/spec-review [N]`: verify independently, then mark done or send back.
