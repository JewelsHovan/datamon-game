---
name: flow
description: >-
  Show where Cardinal Clash work stands in the dev loop (/change -> /ship -> /land) and the one next command to type: current branch and worktree, uncommitted work, open PRs with CI and review state, what is merged but not released, and the live version. Use for "flow", "/flow", "where am I", "what's next", "what's the status of my PR", "is it released", "what's not live yet", or "how do I ship".
argument-hint: "[help]"
---

# flow

Read-only. Never commit, push, merge or deploy from here.

With the argument `help`, print the cheat sheet below and stop.

## Steps

Gather in parallel:

- `git branch --show-current`, `git status --short`, `git worktree list`
- `git fetch --quiet --prune` then `git log --oneline origin/main..HEAD` (local commits not on main) and `git rev-list --left-right --count origin/main...HEAD`
- `gh pr list --state open --json number,title,headRefName,isDraft,reviewDecision,mergeStateStatus,url` and, for the current branch's PR, `gh pr checks`
- Released vs merged: `git describe --tags --abbrev=0 origin/main` for the last release tag, `git log --oneline <tag>..origin/main` for what is merged but not live, `gh run list --workflow deploy.yml --limit 1` for the last deploy

Then answer in this shape, short:

```
Branch   fix/pause-guide-trap  (worktree .claude/worktrees/pause-guide-trap)
Local    2 commits not pushed, tree clean
PR       #12 fix(pause): ... - checks passing, no review yet
Main     3 merged changes not released (last release v2026.12.18, deploy ok)

Next: /land
```

Pick the single next action:

| State | Next |
|---|---|
| Uncommitted changes from this work | `/change finish` |
| Commits on a branch, no PR | `/ship` |
| PR open, checks failing, conflicts or review comments | `/steward` |
| PR open, checks pending | wait, or `gh pr checks <n> --watch` |
| PR open and green | `/land` |
| Merged on main but not released | `/land --release` |
| Everything live, nothing open | `/change <what next>`, or `/spec-review N` for specs in review |

## Cheat sheet

```
/change <request>    branch (or worktree), implement, ./dm check, commit
/change finish       package work already in the tree (e.g. after /spec-tackle)
/ship                push, open the PR, review, fix CI and comments until merged or closed (you type it)
/steward             same watch-and-fix loop for an existing PR, no review (you type it)
/land                merge the green PR (squash), update main, clean up branch/worktree
/land --release      ...then ./dm release: tag vYYYY.MM.DD, CI deploys, smoke-test live
/flow                where am I, what next

./dm check           typecheck + test + build (what CI runs on every PR)
./dm dev             local dev server on a free port (./dm dev stop)
./dm preview         Cloudflare preview URL, not live
```

Merging never deploys; only a `v*` tag on `main` does (`.github/workflows/deploy.yml`). CI (`.github/workflows/ci.yml`) runs the gates on every PR and push to `main`.
