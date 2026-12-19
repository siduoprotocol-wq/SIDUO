#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
d=$(mktemp -d /tmp/siduo-merchant.XXXXXXXX)
mkdir -m 700 "$d/socket"
export npm_config_cache="$d/cache"
npm install --prefix "$d" --ignore-scripts --no-audit --no-fund --save-exact @embedded-postgres/linux-x64@17.12.0-beta.19 pg@8.16.3 playwright-core@1.55.0
p="$d/node_modules/@embedded-postgres/linux-x64"
node "$p"/scripts/*.js
n="$p/native"
export LD_LIBRARY_PATH="$n/lib" NODE_PATH="$d/node_modules"
"$n/bin/initdb" -D "$d/data" -A trust -U checkout_test --no-locale --encoding=UTF8 >"$d/init.log"
trap '"$n/bin/pg_ctl" -D "$d/data" -m fast -w stop >/dev/null && rm -rf "$d"' EXIT
"$n/bin/pg_ctl" -D "$d/data" -l "$d/postgres.log" -o "-k $d/socket -p 55428 -c listen_addresses='' -c unix_socket_permissions=0700" -w start
case "${1:-merchant}" in
  merchant) node merchant.test.cjs "$d/socket" ;;
  catalog) node catalog-test/run.cjs "$d/socket" ;;
  staging-reservations) node staging-reservations/test.cjs "$d/socket" ;;
  *) exit 2 ;;
esac
