#!/usr/bin/env bash
# Create one git worktree per agent next to the repo (ORCHESTRATION.md §2). Safe to re-run.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
WT="../MANANDES-wt"
mkdir -p "$WT"
for r in engine client content city art qa; do
  if [ -d "$WT/$r" ]; then
    echo "skip $r (exists)"
  elif git show-ref --verify --quiet "refs/heads/agent/$r"; then
    git worktree add "$WT/$r" "agent/$r"
  else
    git worktree add "$WT/$r" -b "agent/$r"
  fi
done
git worktree list
echo "Each worktree needs its own install: (cd $WT/<role> && npm install)"
