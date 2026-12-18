# 022: CPU vs CPU spectator mode

Status: review
Created: 2026-12-04

## Goal
Watch two CPUs fight in a standalone match or watch four CPUs play through Office Cup without taking a fighter seat.

## Context
[CPU opponent](008-cpu-opponent.md) provides the three difficulty levels. [Office Cup](019-office-cup.md) already supports CPU ownership in either seat, including CPU-only bouts. This spec exposes that behavior in VS CPU and makes an all-CPU Cup easy to set up. It uses the existing roster and [stage flow](021-stage-expansion-and-polish.md).

## Requirements
- R1. Under **VS CPU**, offer **Play vs CPU** (default) and **Watch CPU vs CPU**. In watch mode, one person uses the menus to choose both fighters, one shared CPU difficulty, and the stage.
- R2. In **Office Cup** setup, offer an **All CPU** action that sets every slot to CPU without changing fighter picks or difficulty. Leave the slots editable. Label the bracket action **Watch** for CPU-only bouts and **Play** for bouts with a human.
- R3. Both CPUs drive their own fighter slots; spectator devices only control navigation and pause. Identify the bout as **CPU vs CPU** on the versus card and in the fight HUD and accessible fight description. Keep touch Pause available, but hide movement and combat controls during the active bout. Restore controls needed for menus and human bouts.
- R4. Keep standard match rules and results. Standalone rematch and return-to-select retain watch mode; Cup results advance the winning entrant through the existing bracket with manual confirmation before each bout. Distinguish the winning fighter and seat or entrant even in a mirror match.
- R5. Keep regular VS CPU, direct `?cpu=` matches, VS Player, Training and mixed Office Cup behavior intact.

## Acceptance criteria
- [x] A1. (R1) From the title, select **VS CPU → Watch CPU vs CPU** using one set of controls. Pick two fighters (including Random as an option), Hard and a stage. The chosen stage loads and both fighters are marked CPU Hard. Back on the VS CPU choice returns to the title.
- [x] A2. (R2, R4) Set a fixed fighter and a non-default difficulty in Cup setup, activate **All CPU**, and verify both choices are unchanged and all four slots are CPU. Start the Cup and confirm the two semifinals and final one at a time from actions labeled **Watch**. All three bouts have zero human seats and the bracket names one champion.
- [x] A3. (R3) In a scene test with two fake controllers, verify each receives its own seat and a shared match seed, and both output masks reach the sim even while both humans hold gameplay inputs. During an active spectator bout in the browser, neither human can steer; Esc and menu-owner Start pause, and Resume continues the same match.
- [x] A4. (R3) At phone landscape size, enter a CPU-only fight via touch; confirm only Pause is visible, the pause menu is navigable, and the menu controls return on results. The versus card, in-fight HUD and accessible fight description all identify CPU vs CPU in standalone and Cup bouts.
- [x] A5. (R4) Complete a spectator mirror match and verify the winning seat is identified alongside the fighter. Rematch keeps both CPUs, fighters, difficulty and stage; returning to select keeps watch mode and the previous picks. In Cup, a mirror bout advances the winning entrant ID, not whichever entrant first matches the fighter name.
- [x] A6. (R5) Scene tests verify regular VS CPU and `?cpu=hard` leave P1 human, VS Player still has two human seats and Training still works. In a mixed Cup, a bout with one human still says **Play** and routes the first physical control seat to that human even when their fighter is on the right.

## Out of scope
- Unattended bracket advancement, repeat playback, fast-forward, replays and online spectating.
- AI tuning, combat rule changes, new art and new URL shortcuts.

## Decisions
- One difficulty drives both CPUs in standalone mode, matching the shared difficulty in Cup.
- Cup setup keeps its existing defaults. **All CPU** is a setup shortcut, not a separate tournament type; mixed Cups can contain watchable bouts.
- Keep results and bracket confirmation manual so spectators can see who won before continuing.

## Open questions
- None.

## Tasks
- [x] T1. Add the VS CPU choice and carry watch state through `src/scenes/title.ts`, `manager.ts`, `select.ts`, and `stageSelect.ts`, including Back and repeat flows.
- [x] T2. Update `src/scenes/cup.ts` with the setup shortcut and bout-specific action labels; use the same CPU-only detection in both entry paths.
- [x] T3. Wire fight ownership and spectator presentation through `src/scenes/fight.ts`, `versus.ts`, `results.ts`, `game.ts`, `src/render/hud.ts`, `src/input/touch.ts` and `src/a11y/announcer.ts` as needed.
- [x] T4. Add scene/input regression tests and verify the keyboard and landscape touch flows in the browser; run `./dm check`.

## Implementation notes

- `./dm check` exited 0 (typecheck, 564 Vitest tests and production build). `git diff --check` exited 0.
- A2/A5: `src/scenes/flow.test.ts` runs all three Cup matches with real Hard controllers and no human fighter input, on mirror picks. The standalone scene test verifies that results name the winner's seat and fighter and that rematch and select restore the watch configuration.
- A3/A4 automated coverage: `src/scenes/flow.test.ts` checks both controller masks and menu-only pause/resume. `src/input/touch.test.ts` checks Pause-only visibility, restoration on pause/results, and release of hidden touch inputs.
- A1–A5: [Chrome QA report](../.qa/2026-12-04-1305-spec-022/report.md) records keyboard and 844×390 emulated touch runs, including five natural match completions. Follow-up polish: the landscape touch D-pad partly overlaps a Cup bracket portrait and some versus move text; navigation and mode labels remain readable.
- A6: the existing regular VS CPU, VS Player, Training and mixed Cup flows remain covered in `src/scenes/flow.test.ts`, including the mixed Cup's right-seat human. `src/scenes/fight.test.ts` now also asserts controller ownership for direct CPU matches.

## Review

- Independent code review found no blockers in controller ownership, menu routing, Cup advancement, or touch input handling. Ready for `/spec-review 022`.
