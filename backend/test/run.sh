#!/bin/sh
set -eu
dir=$(mktemp -d)
export DB_SOCKET="$dir/test.sock" DATABASE=flooring_test DB_USER="$(id -un)" PASSWORD=''
mariadb-install-db --no-defaults --datadir="$dir" --auth-root-socket-user="$DB_USER" > "$dir/setup.log"
mariadbd --no-defaults --datadir="$dir" --socket="$DB_SOCKET" --skip-networking \
  --user="$DB_USER" --log-error="$dir/server.log" &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" || true; rm -rf "$dir"' EXIT
for i in $(seq 1 100); do
  if mariadb --no-defaults --socket="$DB_SOCKET" -e 'CREATE DATABASE flooring_test' 2>/dev/null; then
    node --test
    exit
  fi
  sleep 0.1
done
cat "$dir/server.log"
exit 1
