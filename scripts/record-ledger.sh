#!/usr/bin/env bash
# Commits a dispatch run's ledger entries to main. Run from the job's checkout,
# after the send steps; the one argument is a directory for the fallback file.
#
# The ledger is the only record of what Buffer and Gumroad already have, so this
# step must never lose an entry silently:
# - Only entries this run added or changed are written, each over main's ledger
#   as it is now. An edit made on main mid-run (a draft marked sent by hand, an
#   entry deleted to force a resend) is therefore kept, not reverted by the
#   run's stale copy. When both changed the same file and channel, this run's
#   entry wins whole: it records what Buffer or Gumroad actually did.
# - Every attempt runs inside `if`, so a failing fetch, jq or commit (GitHub runs
#   steps with bash -e) moves to the next attempt instead of ending the step.
# - The run's ledger is written to <out>/unrecorded-ledger.json first and removed
#   only once main holds it, so any failure leaves it behind for the workflow to
#   keep as an artifact, which stops later runs until someone merges it.
set -euo pipefail

out="$1"
ledger="content/dispatch-ledger.json"
delay="${RECORD_RETRY_DELAY:-5}"

if git diff --quiet -- "$ledger"; then
  echo "Ledger unchanged."
  exit 0
fi

base="$out/base-ledger.json"
ours="$out/unrecorded-ledger.json"
cp "$ledger" "$ours"
git show "HEAD:$ledger" > "$base"

attempt() {
  git fetch --quiet origin main &&
    git reset --quiet --hard origin/main &&
    jq -s '
      .[0] as $main | .[1] as $ours | .[2] as $base
      | reduce ($ours | to_entries[]) as $f ($main;
          reduce ($f.value | to_entries[]) as $k (.;
            if ($base[$f.key] // {})[$k.key] != $k.value then .[$f.key][$k.key] = $k.value else . end))
    ' "$ledger" "$ours" "$base" > "$out/merged.json" &&
    cp "$out/merged.json" "$ledger" || return 1
  if git diff --quiet -- "$ledger"; then
    echo "Main already holds this run's entries."
    return 0
  fi
  git add "$ledger" &&
    git commit --quiet -m "Record dispatch results" &&
    git push --quiet origin HEAD:main
}

for n in 1 2 3 4 5; do
  if attempt; then
    rm -f "$ours"
    exit 0
  fi
  sleep $((n * delay))
done

echo "::error::Could not record dispatch results on main. The run's ledger is in unrecorded-ledger.json; dispatch stays stopped until it is merged into $ledger and the artifact deleted."
exit 1
