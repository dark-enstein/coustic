#!/usr/bin/env bash
# coustic/start.sh — Start backend and frontend servers
# Usage: ./start.sh [--index]
#   --index   Run the FMA indexer before starting servers (one-time setup)
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PYTHON="$HOME/.pyenv/versions/3.10.18/bin/python3.10"
UVICORN="$HOME/.pyenv/versions/3.10.18/bin/uvicorn"

FMA_AUDIO_URL="https://os.unil.cloud.switch.ch/fma/fma_small.zip"
FMA_META_URL="https://os.unil.cloud.switch.ch/fma/fma_metadata.zip"

# ── Colour helpers ─────────────────────────────────────────────────────────────
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; NC='\033[0m'
info()  { echo -e "${GREEN}[coustic]${NC} $*"; }
warn()  { echo -e "${YELLOW}[coustic]${NC} $*"; }
error() { echo -e "${RED}[coustic]${NC} $*" >&2; }

# ── Prerequisite checks ────────────────────────────────────────────────────────
if [[ ! -x "$PYTHON" ]]; then
  error "Python not found at $PYTHON"
  error "Install with: pyenv install 3.10.18"
  exit 1
fi

if [[ ! -f "$REPO_ROOT/backend/.env" ]]; then
  error "backend/.env not found. Copy the example and fill in your keys:"
  error "  cp backend/.env.example backend/.env"
  exit 1
fi

# Source .env to validate required keys exist
set -a; source "$REPO_ROOT/backend/.env"; set +a
if [[ -z "${PINECONE_API_KEY:-}" ]]; then
  error "PINECONE_API_KEY is not set in backend/.env"
  exit 1
fi
if [[ -z "${PINECONE_INDEX_NAME:-}" ]]; then
  error "PINECONE_INDEX_NAME is not set in backend/.env"
  exit 1
fi

# ── Optional: index FMA dataset ───────────────────────────────────────────────
if [[ "${1:-}" == "--index" ]]; then

  mkdir -p "$REPO_ROOT/data"

  # ── Download + extract fma_small.zip → data/fma_small/ ───────────────────
  if [[ -d "$REPO_ROOT/data/fma_small" ]]; then
    info "data/fma_small/ already exists — skipping audio download."
  else
    if [[ ! -f "$REPO_ROOT/fma_small.zip" ]]; then
      info "Downloading fma_small.zip (~7.2 GB) from source..."
      curl -L --progress-bar -C - \
        -o "$REPO_ROOT/fma_small.zip" \
        "$FMA_AUDIO_URL"
    else
      info "fma_small.zip already downloaded — skipping."
    fi
    info "Extracting fma_small.zip → data/ (this may take a few minutes)..."
    unzip -q "$REPO_ROOT/fma_small.zip" -d "$REPO_ROOT/data/"
    info "Audio extraction complete."
  fi

  # ── Download + extract fma_metadata.zip → data/tracks.csv ────────────────
  if [[ -f "$REPO_ROOT/data/tracks.csv" ]]; then
    info "data/tracks.csv already exists — skipping metadata download."
  else
    if [[ ! -f "$REPO_ROOT/fma_metadata.zip" ]]; then
      info "Downloading fma_metadata.zip (~342 MB) from source..."
      curl -L --progress-bar -C - \
        -o "$REPO_ROOT/fma_metadata.zip" \
        "$FMA_META_URL"
    else
      info "fma_metadata.zip already downloaded — skipping."
    fi
    info "Extracting tracks.csv from fma_metadata.zip..."
    # The zip contains fma_metadata/tracks.csv; extract just that file flat
    unzip -q -j "$REPO_ROOT/fma_metadata.zip" "fma_metadata/tracks.csv" \
      -d "$REPO_ROOT/data/"
    info "Metadata extraction complete."
  fi

  info "Running FMA indexer (this takes a while on first run)..."
  cd "$REPO_ROOT"
  "$PYTHON" scripts/index_fma.py
  info "Indexing complete."
fi

# ── Start backend ──────────────────────────────────────────────────────────────
info "Starting backend on http://localhost:8003 ..."
cd "$REPO_ROOT/backend"
"$UVICORN" main:app --reload --port 8003 &
BACKEND_PID=$!

# Wait for backend to be ready (up to 30 s)
info "Waiting for backend to become healthy..."
for i in $(seq 1 30); do
  if curl -sf http://localhost:8003/health >/dev/null 2>&1; then
    info "Backend is healthy."
    break
  fi
  if [[ $i -eq 30 ]]; then
    error "Backend did not start within 30 seconds. Check logs above."
    kill "$BACKEND_PID" 2>/dev/null || true
    exit 1
  fi
  sleep 1
done

# ── Start frontend ─────────────────────────────────────────────────────────────
if ! command -v node >/dev/null 2>&1; then
  warn "node not found — skipping frontend. Install Node.js 18+ to run the UI."
else
  cd "$REPO_ROOT/frontend"
  if [[ ! -d node_modules ]]; then
    info "Installing frontend dependencies..."
    npm install
  fi
  info "Starting frontend on http://localhost:3000 ..."
  npm run dev &
  FRONTEND_PID=$!
fi

# ── Summary and graceful shutdown ──────────────────────────────────────────────
echo ""
info "Coustic is running:"
info "  Backend  → http://localhost:8003"
info "  Frontend → http://localhost:3000"
echo ""
info "Press Ctrl+C to stop both servers."

trap 'info "Shutting down..."; kill "$BACKEND_PID" "${FRONTEND_PID:-}" 2>/dev/null || true' INT TERM

wait
