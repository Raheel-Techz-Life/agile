#!/usr/bin/env bash
# Linux x86_64 only. Runs FerretDB (MongoDB wire protocol) on a local SQLite file as a "virtual" MongoDB.
set -e; DIR="${1:-./vmongo}"; mkdir -p "$DIR/data"
[ -x "$DIR/ferretdb" ] || { curl -L -o "$DIR/ferretdb" https://github.com/FerretDB/FerretDB/releases/download/v1.24.0/ferretdb-linux-amd64; chmod +x "$DIR/ferretdb"; }
exec "$DIR/ferretdb" --handler=sqlite --sqlite-url="file:$PWD/$DIR/data/" --listen-addr=127.0.0.1:27017 --telemetry=disable --state-dir="$DIR/data"
