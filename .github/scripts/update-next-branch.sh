#!/usr/bin/env bash
# Points release/next, the branch that collects changes for the next release, at
# main. Commits on it that weren't released yet are put back on top of main.
# Creates the branch if it is missing. Safe to run again.
# Usage: update-next-branch.sh
# Needs: a full clone that may push to origin, GH_TOKEN, GITHUB_REPOSITORY
set -euo pipefail
branch=release/next

git fetch --prune origin "+refs/heads/*:refs/remotes/origin/*"
old=$(git rev-parse -q --verify "refs/remotes/origin/$branch" || true)
git checkout --quiet --detach "${old:-origin/main}"

# Everything up to the head of the last merged release PR is on main, with other
# hashes. Once the branch was rebuilt that head isn't in it anymore, and all it
# has on top of main is unreleased.
shipped=$("$(dirname "$0")/retry.sh" gh api \
  "repos/$GITHUB_REPOSITORY/pulls?state=closed&base=main&head=${GITHUB_REPOSITORY%%/*}:$branch&sort=updated&direction=desc&per_page=100" \
  --jq 'map(select(.merged_at)) | max_by(.merged_at) | .head.sha // ""')
from=origin/main
if [ -n "$shipped" ] && git merge-base --is-ancestor "$shipped" HEAD 2>/dev/null \
  && ! git merge-base --is-ancestor "$shipped" origin/main; then
  from=$shipped
fi

if ! git -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" \
  rebase --quiet --onto origin/main "$from"; then
  git rebase --abort || true
  echo "::error::Commits on $branch conflict with main, so it was left as it was. Rebase it by hand: git rebase --onto origin/main $from"
  exit 1
fi

new=$(git rev-parse HEAD)
[ "$new" != "$old" ] || { echo "$branch is up to date."; exit; }
# Refuses if someone merged into the branch, or created it, since the fetch.
git push --force-with-lease="refs/heads/$branch:$old" origin "$new:refs/heads/$branch" \
  || { echo "::error::$branch was not updated. If it just changed, run this again. If a commit on it changes a workflow file, GitHub may not let this job push it: rebase it by hand."; exit 1; }
unreleased=$(git rev-list --count origin/main..HEAD)
echo "$branch was ${old:-missing}, now main plus $unreleased unreleased commit(s)."
# GitHub starts no workflows for a push made with a workflow's own token.
[ "$unreleased" = 0 ] || gh workflow run ci.yml --repo "$GITHUB_REPOSITORY" --ref "$branch"
