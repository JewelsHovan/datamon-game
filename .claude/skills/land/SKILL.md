---
name: land
description: >-
  Finish a shipped change for Cardinal Clash: merge its pull request once CI is green, bring main up to date, clean up the branch and worktree, and with --release put it live with ./dm release and watch the deploy. Use when the user says "land it", "merge it", "merge the PR", "/land", "land and release", "ship it live", or asks to release after a PR is merged.
argument-hint: "[PR number or branch] [--release] [--no-merge]"
---

# land

The last step of the loop: `/change` -> `/ship` -> **`/land`**.

Typing `/land` is the user's go-ahead to merge the PR. `--release` is the go-ahead to deploy production. Without `--release`, never tag or deploy; offer it in one line at the end.

## Steps

1. **Find the PR.** Use the argument, else the current branch's PR: `gh pr view --json number,title,state,mergeable,mergeStateStatus,reviewDecision,headRefName,url,statusCheckRollup`. If there is no PR, say so and point to `/ship`. If the argument is only `--release` and there is nothing to merge, go to step 5.

2. **Check it is ready.** Stop and report, without merging, if:
   - any check is failing or still running (`gh pr checks <n>`): say which; offer `/steward` to fix them, or to wait with `gh pr checks <n> --watch`;
   - `reviewDecision` is `CHANGES_REQUESTED`, or the PR has unresolved review comments;
   - it is not mergeable (conflicts): offer `/steward`, which handles conflicts;
   - it is a draft.

3. **Merge.** Unless `--no-merge` (PR already merged): `gh pr merge <n> --squash --delete-branch`. Squash keeps `main` one commit per change; the PR title becomes the commit subject, so it should already read `type(scope): summary`. Confirm with `gh pr view <n> --json state,mergeCommit`.

4. **Clean up.**
   - **In a worktree this session entered** (`/change` made it): `ExitWorktree` with `action: "remove"`. A squash merge leaves the branch's own commits off `main`, so the tool lists them as unmerged; the PR is merged, so re-run with `discard_changes: true` only after `gh pr view` shows `MERGED` and `git status` in the worktree is clean. Anything uncommitted: stop and ask.
   - **In the main checkout**: if `git status --short` is clean, `git switch main && git pull --ff-only`, then `git branch -D <branch>` (safe: the PR is merged, and `-d` refuses squash merges). If the tree is dirty, leave the branch alone and tell the user.
   - `git fetch --prune` so the deleted remote branch disappears locally.

5. **Release** (only with `--release`, or when the user asked to release).
   - Must be on `main`, clean, and level with `origin/main` (`./dm release` refuses another branch or a dirty tree).
   - `./dm release --json > .dm/release.json 2>&1; echo "EXIT=$?"`, then read the tag from `.dm/release.json`. It checks the `CLOUDFLARE_API_TOKEN` secret (exit 3 if missing: relay its setup steps), runs the gates, pushes `main`, then tags and pushes `vYYYY.MM.DD` (`-2`, `-3` for more releases the same day). On failure read the newest `.dm/logs/release-*.log` or gate log.
   - Watch the deploy: `gh run list --workflow deploy.yml --limit 1`, then `gh run watch <id> --exit-status; echo "EXIT=$?"`. On failure, show the failing step (`gh run view <id> --log-failed | tail -40`) and stop.
   - Verify the live site answers: `curl -sS -o /dev/null -w "%{http_code}" https://datamon-game.julienh15.workers.dev/`.
   - Update the Project HQ: prepend a `hub/log` entry naming the tag and what went live, and refresh `hub/project` `nextAction` / `nextHint` (pin with `if_version`).

6. **Report** in a few lines: merged PR and commit, cleanup done, release tag and run result (or "not released: type `/land --release` to put it live").

## Rules

- Never merge a PR with failing or pending checks, requested changes or conflicts. Never use `--admin`.
- Never force-push, and never delete a branch whose PR is not `MERGED`.
- Production deploys only through `./dm release` (CI deploy). Use `./dm deploy` only if the user asks for a local deploy by name.
