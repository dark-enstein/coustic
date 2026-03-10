# Coustic — Claude Instructions

## Project Overview

Coustic is an audio similarity search app:
- **backend/** — FastAPI server (`main.py`) using OpenL3 embeddings + Pinecone vector search
- **frontend/** — Next.js app
- **scripts/index_fma.py** — indexes FMA dataset into Pinecone
- **backend/embedder.py** — OpenL3 512-dim audio embedding logic

## Python Environments

There are two Python 3.10 environments. Always be explicit about which one to use:

- **Backend + scripts**: pyenv `~/.pyenv/versions/3.10.18/bin/python3.10`
  - Run backend: `cd backend && ~/.pyenv/versions/3.10.18/bin/uvicorn main:app --reload --port 8003`
  - Run scripts: `~/.pyenv/versions/3.10.18/bin/python scripts/index_fma.py`
- **Base conda**: `~/miniconda3/bin/python` (used when terminal shows `(base)`)

When a script fails with an import error, check WHICH Python is actually resolving the import — the `(base)` prompt does NOT mean conda python is used if pyenv intercepts it. Verify with `python -c "import sys; print(sys.executable)"`.

## Testing Mandate

**Every implementation must be verified working before it is considered done.**

1. After any code change, run the relevant test/verification command immediately.
2. If it fails, diagnose the root cause, fix it, and run again. Repeat until it passes.
3. Do not declare success based on "it should work" — only based on observed passing output.
4. For backend changes: verify with a live import check or curl the `/health` endpoint.
5. For dependency changes: verify the import works in the exact Python environment the code runs in.

### Verification commands

```bash
# Verify pinecone import (pyenv)
~/.pyenv/versions/3.10.18/bin/python3.10 -c "from pinecone import Pinecone, ServerlessSpec; print('OK')"

# Verify embedder import (pyenv)
~/.pyenv/versions/3.10.18/bin/python3.10 -c "from embedder import get_embedding; print('OK')"

# Health check (backend must be running)
curl -s http://localhost:8003/health

# Verify script imports (pyenv)
~/.pyenv/versions/3.10.18/bin/python3.10 -c "import scripts.index_fma" 2>&1 || \
  ~/.pyenv/versions/3.10.18/bin/python3.10 scripts/index_fma.py --help 2>&1 | head -5

# Frontend build check
cd frontend && npm run build 2>&1 | tail -20
```

## Known Issues & Fixes

- **`pinecone-client` vs `pinecone`**: `pinecone-client` leaves a stub `pinecone/` directory that raises an exception on import. Fix:
  ```bash
  rm -rf ~/.pyenv/versions/3.10.18/lib/python3.10/site-packages/pinecone
  ~/.pyenv/versions/3.10.18/bin/pip install --force-reinstall pinecone
  # Verify:
  ~/.pyenv/versions/3.10.18/bin/python3.10 -c "from pinecone import Pinecone; print('OK')"
  ```
  Apply the same fix to conda if needed: `rm -rf ~/miniconda3/lib/python3.10/site-packages/pinecone && ~/miniconda3/bin/pip install --force-reinstall pinecone`

## Key Files

- [backend/main.py](backend/main.py) — FastAPI app, `/search`, `/health`, and `/audio/{track_id}` endpoints
- [backend/embedder.py](backend/embedder.py) — OpenL3 512-dim embedding; defines shared constants (`SR`, `SEGMENT_DURATION`, `SEGMENT_HOP`, `EMBEDDING_DIM`)
- [backend/.env](backend/.env) — `PINECONE_API_KEY`, `PINECONE_INDEX_NAME`
- [scripts/index_fma.py](scripts/index_fma.py) — FMA dataset indexer; imports constants from `embedder.py`
- [frontend/app/types.ts](frontend/app/types.ts) — canonical TypeScript types (`SongResult`, `Segment`, `Message`)
- [frontend/app/lib/config.ts](frontend/app/lib/config.ts) — shared `API_URL` (reads `NEXT_PUBLIC_API_URL`, falls back to `http://localhost:8003`)
- [frontend/app/layout.tsx](frontend/app/layout.tsx) — Next.js root layout

## Repo Conventions

- **Shared constants live once**: audio processing constants (`SR`, `SEGMENT_DURATION`, etc.) are defined in `backend/embedder.py` and imported by `scripts/index_fma.py`. Do not duplicate them.
- **Shared types live once**: all TypeScript types are defined in `frontend/app/types.ts`. Do not redefine `SongResult` or `Segment` in hooks or components.
- **API base URL**: always use `API_URL` from `frontend/app/lib/config.ts`. Never hardcode `http://localhost:8003` in component or hook files.
- **`scripts/requirements.txt` is removed**: the indexer shares the same Python environment as the backend. Install deps via `backend/requirements.txt` only.
