#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
# Local isolated PostgreSQL only. Never runs on production or accepts arbitrary DB_URL.
d="$(mktemp -d /tmp/siduo-qa-postgres.XXXXXX)"
export SIDUO_QA_PORT="${SIDUO_QA_PORT:-55432}"
bin="node_modules/@embedded-postgres/linux-x64/native/bin"
printf '%s\n' 'local-isolated-qa-only' > "$d/pw"
cleanup(){ "$bin/pg_ctl" -D "$d/db" -m fast stop >/dev/null 2>&1 || true; rm -rf "$d"; }
trap cleanup EXIT
"$bin/initdb" -D "$d/db" -U siduo_qa --pwfile="$d/pw" --auth=scram-sha-256 --no-locale >/dev/null
"$bin/pg_ctl" -D "$d/db" -o "-h 127.0.0.1 -p $SIDUO_QA_PORT -c unix_socket_directories=''" -l "$d/pg.log" -w start
node --input-type=module -e "import pg from 'pg';let c=new pg.Client({host:'127.0.0.1',port:Number(process.env.SIDUO_QA_PORT),user:'siduo_qa',password:'local-isolated-qa-only',database:'postgres'});await c.connect();await c.query('CREATE DATABASE siduo_race');await c.end()"
node race.mjs
