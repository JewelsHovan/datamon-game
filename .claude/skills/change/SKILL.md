---
name: change
description: >-
  Make one requested change to Cardinal Clash and get it ready to ship: put it on its own branch (or worktree), implement it, prove it with ./dm check and the game when it is visible, commit it by path, then hand off to /ship. Use when the user asks for a change, fix, tweak or small feature ("change X", "fix Y", "make Z do W", "/change ..."), or says "commit this for shipping" / "get this ready to ship" about work already in the tree. For a whole new feature with acceptance criteria, use /spec-create first; after /spec-tackle, run /change to package the result.
argument-hint: "<what to change> | finish (package work already in the tree)"
---

# change

One change, from request to a commit that `/ship` can push. The full loop is:

```
/change <request>  ->  /ship  ->  (review, CI)  ->  /land [--release]
```

`/ship` and `/steward` only start when the user types them. Never try to invoke them, and never push or open the PR yourself: `/ship` does that and then watches the PR.

## Steps

1. **Read the request.** If it is really a new feature with several moving parts and no spec, say so and suggest `/spec-create`; continue only if the user wants the quick path. With the argument `finish`, the code is already written (by you, `/spec-tackle`, or the user): skip to step 5.

2. **Pick where to work.** Run `git status --short` and `git branch --show-current`.
   - **Clean `main`**: `git pull --ff-only`, then `git switch -c <type>/<slug>`.
   - **Already on a feature branch with this session's work**: stay on it if the request belongs to that change; otherwise ask whether to stack it there or start fresh.
   - **Dirty tree or another branch you did not make**: someone else (another session, or the user) owns that state. Do not switch branches under them. Work in a worktree instead: call `EnterWorktree` with `name: <slug>`, then `git branch -m <type>/<slug>` and `ln -s <main checkout>/node_modules node_modules` so the gates run without a fresh install.

   Branch names: `<type>/<slug>`, where type is `feat`, `fix`, `perf`, `refactor`, `docs`, `chore`, `art` or `ci` and the slug is 2 to 5 kebab-case words (`fix/pause-guide-trap`).

3. **Ground.** Read `CLAUDE.md`, the relevant part of `docs/game-design.md` (the game loop architecture rules are binding), and the code you will touch. `src/sim` stays pure: no DOM, clock or `Math.random`.

4. **Implement.** Keep to the request. Add or update a test for any logic change (Vitest, next to the file). Note anything extra you spot as a follow-up instead of doing it.

5. **Prove it.**
   - `./dm check > /dev/null 2>&1; echo "EXIT=$?"`: typecheck, test, build. Fix until `EXIT=0`; read `.dm/logs/<gate>.log` on failure.
   - If the change touches `art/`, also run `uv run --with pillow --with pytest python -I -m pytest art/pipeline/tests -q; echo "EXIT=$?"`.
   - If a player would see the change (scenes, render, HUD, input, audio, stages), check it in the running game: `./dm dev` for a URL, then the `game-qa` agent with a narrow focus (the change, not the whole game), or a quick look with the browser tools. Stop the dev server you started (`./dm dev stop`).
   - Report by exit code, never by grepping output.

6. **Commit.** Stage this change's files by path (`git add <paths>`, never `-A` or `.`), then commit as `type(scope): summary` with a short body saying why. No AI attribution. Several logical commits are fine for a larger change; each one should pass the gates.

7. **Keep the books** (only when they apply). A spec's status changed: update `specs/README.md`, the spec file, and the Project HQ (`specs/<NNN>`, `hub/project`, a `hub/log` entry; see `CLAUDE.md`). A design decision changed: fold it into `docs/game-design.md`. Commit those with the change.

8. **Hand off.** Reply with:
   - the branch, the commits (`git log --oneline main..HEAD`) and the check results;
   - what the user can try, with the dev URL if it is still useful;
   - the next action, on its own line: **Type `/ship` to push this and open the PR.**

## Rules

- One change per branch. A second, unrelated request gets its own `/change`.
- Never `git stash`, `reset`, `restore`, `checkout --` or `clean`. Undo your own edits with targeted edits.
- Never push, merge, tag, deploy or release from this skill. `/ship` pushes, `/land` merges and releases.
- If `./dm check` fails on something unrelated to the change, say so with the log line and stop; do not paper over it.
