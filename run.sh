#!/usr/bin/env bash
# Start Meridian. Usage: ./run.sh [port]
cd "$(dirname "$0")"
[ -d .venv ] || { python3 -m venv .venv && .venv/bin/pip install -q -r requirements.txt; }
exec .venv/bin/uvicorn server.app:app --host "${HOST:-127.0.0.1}" --port "${1:-8078}" --proxy-headers
