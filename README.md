# Coustic

Hum a tune, record a snippet, or drop an audio file — Coustic finds songs that sound like it.

![Coustic UI](ui.png)

---

## What it does

You give it a sound. It tells you what song it sounds like.

Hold the microphone button and sing, hum, or play something for a few seconds. The moment you let go, Coustic analyses the audio and searches through thousands of tracks to find the closest matches. Each result shows you the song, how confident the match is (e.g. **87%**), and exactly which part of the song matched (e.g. `0:25 – 0:30`). Hit the play button on any result to hear that exact segment.

You can also upload an audio file instead of recording — useful if you have a clip saved on your phone or computer.

---

## Setup

### 1. Get your Pinecone API key

Coustic stores its music knowledge in [Pinecone](https://www.pinecone.io), a free vector database. Sign up, create a project, and copy your API key.

```bash
cp backend/.env.example backend/.env
# Open backend/.env and paste your key:
#   PINECONE_API_KEY=your-key-here
#   PINECONE_INDEX_NAME=coustic-songs
```

### 2. Install dependencies

```bash
# Python (backend + indexer)
~/.pyenv/versions/3.10.18/bin/pip install -r backend/requirements.txt

# Node (frontend)
cd frontend && npm install && cd ..
```

> Requires Python 3.10.18 via pyenv, Node 18+, and ffmpeg (`brew install ffmpeg` on Mac).

### 3. Index the music library (one-time, takes a few hours)

This step downloads ~7.5 GB of music from the Free Music Archive, breaks every track into 10-second clips, runs each clip through an audio AI model, and saves the results to Pinecone. You only ever do this once.

```bash
./start.sh --index
```

The script handles everything — downloading, extracting, and uploading. If it gets interrupted, just run it again; it picks up where it left off.

### 4. Start the app

```bash
./start.sh
```

Then open **http://localhost:3000** in your browser.

---

## How to use it

1. **Record** — hold the microphone button at the bottom of the screen and make some noise (hum, sing, play audio near your mic). Release to search.
2. **Upload** — click the upload icon to search with an audio file from your device.
3. **Browse results** — each card shows the song name, a similarity score, and a timestamp. Click the play button to hear that part of the song.
4. **Adjust results** — use the "Top N" dropdown to show more or fewer matches.
5. **New search** — click the `+` button in the sidebar to start a fresh session. Old sessions are saved so you can go back.

---

## Startup script reference

```
./start.sh [--index]
```

| Command | What it does |
|---------|-------------|
| `./start.sh` | Start backend (port 8003) and frontend (port 3000) |
| `./start.sh --index` | Download data, index into Pinecone, then start servers |

Both servers shut down cleanly when you press `Ctrl+C`.

---

## Troubleshooting

**`ModuleNotFoundError: pinecone`**
```bash
rm -rf ~/.pyenv/versions/3.10.18/lib/python3.10/site-packages/pinecone
~/.pyenv/versions/3.10.18/bin/pip install --force-reinstall pinecone
```

**Backend won't start / health check times out**
Check that `backend/.env` exists and `PINECONE_API_KEY` is filled in. Look at the Uvicorn output in your terminal for the actual error.

**Indexing is slow**
That's normal — the audio AI model (OpenL3) runs on CPU. Leave it running overnight in a `tmux` or `screen` session.
