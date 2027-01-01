#!/usr/bin/env bash
# Runs the schema and role tests on a throwaway local Postgres (15+). Touches nothing else.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
bin=${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
dir=$(mktemp -d); as=(); [ "$(id -u)" = 0 ] && { chown postgres "$dir"; as=(runuser -u postgres --); }
trap '"${as[@]}" "$bin/pg_ctl" -D "$dir/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT
cd "$dir"
"${as[@]}" "$bin/initdb" -D "$dir/db" -A trust -U postgres >/dev/null
"${as[@]}" "$bin/pg_ctl" -D "$dir/db" -o "-k $dir -c listen_addresses=''" -l "$dir/log" -w start >/dev/null
q=(psql -h "$dir" -U postgres -X -q -v ON_ERROR_STOP=1)
"${q[@]}" -f "$here/supabase_stub.sql"
for m in "$here"/../migrations/*.sql; do "${q[@]}" -f "$m"; done
"${q[@]}" -t -A -f "$here/roles.sql" 2>&1 | sed -E 's/^.*NOTICE:  //' | grep -v '^$'
