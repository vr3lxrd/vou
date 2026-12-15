#!/usr/bin/env bash
# Benchmark de latência: compila a política de benchmark, sobe o serviço e
# aplica 300 req/s constantes. Uso: bench/run.sh [duração]  (padrão 30s)
set -euo pipefail

cd "$(dirname "$0")/.."
DURATION="${1:-30s}"
PORT="${PORT:-18099}"
OUT="$(mktemp -d)"
trap 'kill "${SRV_PID:-0}" 2>/dev/null || true; rm -rf "$OUT"' EXIT

go build -o "$OUT/vou" ./cmd/vou
go build -o "$OUT/loadtest" ./bench/loadtest
"$OUT/vou" build examples/bench-pricing.yaml -o "$OUT/pricing"

PORT="$PORT" "$OUT/pricing/vou-bench-pricing" >"$OUT/server.log" 2>&1 &
SRV_PID=$!
for _ in $(seq 1 50); do
  curl -sf "http://127.0.0.1:$PORT/healthz" >/dev/null && break
  sleep 0.1
done

"$OUT/loadtest" -url "http://127.0.0.1:$PORT/decide" -rate 300 -duration "$DURATION" \
  -report bench/report.md
