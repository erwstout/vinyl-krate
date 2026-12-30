#!/usr/bin/env bash
# Points release/next, the branch that collects changes for the next release, at
# main. Commits on it that main doesn't have yet (merged while a release was
# waiting for approval, or before a hotfix) are put back on top of main.
# Creates the branch if it is missing. Safe to run again.
# Usage: update-next-branch.sh
# Needs: a full clone that may push to origin
set -euo pipefail
branch=release/next

git fetch --prune origin "+refs/heads/*:refs/remotes/origin/*"
old=$(git rev-parse -q --verify "refs/remotes/origin/$branch" || true)
git checkout --quiet --detach "${old:-origin/main}"

# Leaves out commits main already has: "Rebase and merge" gives them new hashes,
# but their changes are the same.
if ! git -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" \
  rebase --quiet origin/main; then
  git rebase --abort || true
  echo "::error::Commits on $branch conflict with main, so it was left as it was. Rebase it on main by hand."
  exit 1
fi

new=$(git rev-parse HEAD)
[ "$new" != "$old" ] || { echo "$branch is up to date."; exit; }
# Refuses if someone merged into the branch, or created it, since the fetch.
git push --force-with-lease="refs/heads/$branch:$old" origin "$new:refs/heads/$branch"
echo "$branch is main plus $(git rev-list --count origin/main..HEAD) unreleased commit(s)."
