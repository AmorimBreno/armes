#!/bin/bash
# uso: run-captured.sh <pasta-captura> <porta> <cwd> <args do claude...>   (stdin = prompt)
# Sobe o proxy de captura, roda a CLI com HTTPS_PROXY apontando para ele (e api.anthropic.com fora de NO_PROXY), e encerra o proxy.
OUT=$1; PORT=$2; CWD=$3; shift 3; HERE=$(cd "$(dirname "$0")" && pwd); CA=${CA_DIR:-/tmp/cap/ca}
REAL_HTTPS_PROXY=$HTTPS_PROXY node $HERE/mitm.mjs $PORT $OUT $CA >/dev/null 2>&1 & MP=$!; sleep 0.7
NP=$(echo "$NO_PROXY" | sed 's/api.anthropic.com,//')
cd $CWD && HTTPS_PROXY=http://127.0.0.1:$PORT https_proxy=http://127.0.0.1:$PORT NO_PROXY=$NP no_proxy=$NP NODE_EXTRA_CA_CERTS=$CA/bundle.crt claude "$@"
RC=$?; kill $MP 2>/dev/null; exit $RC
