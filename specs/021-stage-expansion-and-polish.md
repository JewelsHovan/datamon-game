# 021: Stage roster expansion and refinement pass

Status: review
Created: 2026-11-20

## Goal
Expand the game from a single arena to six distinct Compass pixel-art stages with a dedicated Stage Select screen, stage-matched floors, ambient life, chiptune fight themes, Office Cup venue progression, and seamless preloading.

## Context
Spec 009 delivered one living parallax stage ("Open-plan office at dusk") and explicitly deferred additional stages and stage selection. With all 40 fighters playable (specs 016–018) and Office Cup live (spec 019), every fight still happened in the same room with one fight track, lazy stage loading flashed the blue fallback sky on frame 1, and Character Select still displayed a stale `"DIMMED: COMING SOON"` footer.

## Requirements
- R1. Expand the stage roster to 6 distinct Compass arenas (`office`, `rooftop`, `server-vault`, `espresso-lounge`, `metro-platform`, `cardinal-plaza`), each with generated `far` (864x360, factor 0.35, opaque, <= 64 colors) and `mid` (1088x360, factor 0.70, transparent cut-out, <= 64 colors) layers, a curated 9-person walker strip, and a composited `160x90` lossless WebP thumbnail (`thumb.webp`) matching PNG masters under `art/stages/`.
- R2. Add a dedicated Stage Select screen (`stageSelect`) between Character Select and Versus showing a 2x pixel-crisp preview card, arena name/subtitle/tagline, a 7-tile strip (6 arenas + Random), and locked matchup banner; support `?stage=<id|random>` URL shortcuts.
- R3. Refine atmosphere and floor rendering across all 6 stages: material-matched floors (`wood`, `slate`, `grid`, `cafe`, `platform`, `plaza`), stage-calibrated readability veils and walker depth tints, bespoke per-stage ambient effects respecting `reducedEffects`, and walker hype reactions on `guard_break` / `wall_bounce` alongside K.O.
- R4. Compose stage-matched chiptune fight themes (`fight`, `fightRooftop`, `fightVault`, `fightLounge`) routed from the active stage, and progress Office Cup bouts across three distinct arenas (`office` -> `server-vault` -> `rooftop`) with venues labeled on the bracket.
- R5. Preload the selected stage during Versus (eliminating the fallback flash on normal matches while keeping direct URL boot within Spec 013's 1.2 s / 24 MB budgets), show the arena on Versus and Round 1 intro, and replace the stale `"DIMMED: COMING SOON"` footer on Character Select when the full roster is playable.

## Acceptance criteria
- [x] A1. (R1) All 6 stages ship lossless WebP `far`, `mid`, `thumb`, and `walkers` files matching PNG masters; `art/pipeline/tests/test_stage.py`, `test_shipped_art.py`, and `src/render/shippedArt.test.ts` pass for all 6 stages.
- [x] A2. (R2, R5) Unit and headless Chrome checks verify Title -> Select -> Stage Select (browsing all 6 arenas + Random, Back-to-Select cursor preservation, Rematch stage preservation, touch hints) -> Versus (`ARENA:` banner) -> Fight (`loaded: true` on frame 1), plus `?stage=` URL parsing and clean Select footer.
- [x] A3. (R3) Unit and browser checks verify differential parallax, custom floors, ambient effects (normal and reduced-effects), walkers, and steady 60 fps across all 6 arenas with zero console errors or 404s.
- [x] A4. (R4) All 4 chiptune fight themes compile and pass `music.test.ts`; Office Cup advances bouts through `office`, `server-vault`, and `rooftop` in `flow.test.ts`.
- [x] A5. (R5) Production build passes every Spec 013 load-speed and memory budget (`specs/evidence/013/perf-check.mjs`) and `./dm check` passes cleanly.

## Out of scope
Interactive stage hazards, destructible walls, and selectable stage music overrides.

## Decisions
- Generate `160x90` composited `thumb.webp` previews in `art/pipeline/stage.py` (~5–7 KB each) and scale 2x nearest-neighbor (`320x180`) on Stage Select so browsing all 6 arenas adds <0.35 MB decoded memory instead of decoding 6 full parallax layer sets.
- Deduplicate stage loading via `preloadStageArt` in `src/render/stage.ts`: Versus splash (`splash = true`) awaits the stage before Fight frame 1; direct URL shortcuts (`splash = false`) load fighters first so Spec 013's 1.2 s first-sim-frame budget keeps generous headroom.
- Anchor walkers to `WALKER_FLOOR` (308 px) independent of per-stage `mid.y` baseline offsets so background coworkers always sit cleanly behind the 320 px fight floor.

## Open questions
None.

## Tasks
- [x] T1. Extend `art/stages.json` and `art/pipeline/stage.py` with 5 new arenas, walker offsets, and 160x90 thumbnail generation.
- [x] T2. Generate, process, align, and validate all 5 new stages (`rooftop`, `server-vault`, `espresso-lounge`, `metro-platform`, `cardinal-plaza`).
- [x] T3. Add `src/data/stages.ts` catalog and upgrade `src/render/stage.ts` for multi-stage loading, 6 floor materials, stage ambience, reduced-effects support, and hype walker reactions.
- [x] T4. Implement `src/scenes/stageSelect.ts`, stage preloading, Versus/Round 1 arena callouts, Select footer polish, Office Cup 3-venue tour, and 3 new chiptune stage themes.
- [x] T5. Expand Vitest & pytest suites and verify all 6 stages + Spec 013 budgets in headless Chrome.

## Implementation notes
- Art pipeline: generated 10 new layers (`far` + `mid` for `rooftop`, `server-vault`, `espresso-lounge`, `metro-platform`, `cardinal-plaza`), aligned `mid.y` baselines (`rooftop` +12, `metro-platform` +8) to match `office`'s floor grounding, calibrated per-stage readability veils, and built 64-color `160x90` `thumb.webp` previews (~5.2–7.1 KB each). `pytest art/pipeline/tests -q`: 421 passed.
- Runtime & UI: `src/data/stages.ts`, `src/render/stage.ts`, `src/scenes/stageSelect.ts`, `src/audio/patterns.ts` (`FIGHT_ROOFTOP_SONG`, `FIGHT_VAULT_SONG`, `FIGHT_LOUNGE_SONG`), `src/scenes/cup.ts`, `src/scenes/versus.ts`, `src/scenes/select.ts`, `src/render/hud.ts`, `src/scenes/fight.ts`, `src/scenes/game.ts`, `src/a11y/announcer.ts`, `src/main.ts`.
- Verification: `./dm check` passed; `specs/evidence/021/stage-pack-check.mjs` passed across Stage Select + all 6 stages (~60 fps, differential parallax, zero 404s, zero console errors, screenshots saved under `specs/evidence/021/`); `specs/evidence/013/perf-check.mjs` passed all production load-speed and memory budgets.

## Review
