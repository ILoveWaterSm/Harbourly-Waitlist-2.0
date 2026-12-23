#!/usr/bin/env bash
# The gate every slice passes before it is committed: npm run check [-- flow-name ...]
# With flow names, only those click-throughs run; with none, all of them.
set -uo pipefail
cd "$(dirname "$0")/.."
log="$(mktemp -d)"; bash scripts/db.sh up || exit 1
run() { local name=$1; shift; "$@" >"$log/$name" 2>&1; echo $? >"$log/$name.code"; }
run design node scripts/design-lint.mjs &
run rules bash -c 'bash scripts/db.sh reset harbourly_test && npx vitest run' &
run e2e-db bash scripts/db.sh reset harbourly_e2e &
run build npx next build &      # also type-checks
wait
fail=0
report() { if [ "$(cat "$log/$1.code")" = 0 ]; then echo "ok    $1"; else echo "FAIL  $1"; tail -60 "$log/$1"; fail=1; fi; }
for n in design rules e2e-db build; do report $n; done
[ $fail = 0 ] && { run flows node e2e/run.mjs "$@"; report flows; [ $fail = 0 ] && tail -1 "$log/flows"; }
exit $fail
