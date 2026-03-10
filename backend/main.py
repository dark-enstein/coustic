import logging
import os
import subprocess
import tempfile
from pathlib import Path
from fastapi import FastAPI, File, UploadFile, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from pinecone import Pinecone
from dotenv import load_dotenv
from embedder import get_segments

load_dotenv()

FMA_AUDIO_DIR = Path(__file__).parent.parent / "data" / "fma_small"

logging.basicConfig(
    level=logging.DEBUG,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)

app = FastAPI(title="Coustic API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_methods=["POST", "GET"],
    allow_headers=["*"],
)

pc = Pinecone(api_key=os.environ["PINECONE_API_KEY"])
index = pc.Index(os.environ["PINECONE_INDEX_NAME"])
logger.info("Pinecone index '%s' connected", os.environ["PINECONE_INDEX_NAME"])


@app.post("/search")
async def search_similar(file: UploadFile = File(...), top_k: int = 5):
    logger.info("POST /search — filename=%s content_type=%s", file.filename, file.content_type)

    if not file.content_type or not file.content_type.startswith("audio/"):
        logger.warning("Rejected file: content_type=%s", file.content_type)
        raise HTTPException(status_code=400, detail="File must be an audio file")

    audio_bytes = await file.read()
    logger.info("Read %d bytes from upload", len(audio_bytes))

    try:
        segments = get_segments(audio_bytes)
    except Exception as e:
        logger.exception("get_segments failed")
        raise HTTPException(status_code=422, detail=f"Could not process audio: {e}")

    logger.info("Querying Pinecone for %d segments, top_k=%d", len(segments), top_k)

    seen = set()
    matches = []

    for i, (query_start, query_end, embedding) in enumerate(segments):
        logger.debug("Querying segment %d (%.2fs–%.2fs)", i, query_start, query_end)
        try:
            results = index.query(vector=embedding, top_k=top_k, include_metadata=True)
        except Exception as e:
            logger.error("Pinecone query failed for segment %d: %s", i, e)
            raise HTTPException(status_code=502, detail=f"Vector search failed: {e}")

        logger.debug("Segment %d: got %d matches", i, len(results.get("matches", [])))
        for match in results["matches"]:
            meta = match.get("metadata", {})
            dedup_key = match["id"]
            if dedup_key in seen:
                continue
            seen.add(dedup_key)
            matches.append({
                "score": match["score"],
                "title": meta.get("title", "Unknown"),
                "artist": meta.get("artist", "Unknown"),
                "album": meta.get("album", ""),
                "genre": meta.get("genre", ""),
                "track_id": meta.get("track_id", match["id"]),
                "matched_segment": {
                    "start": meta.get("segment_start", 0.0),
                    "end": meta.get("segment_end", 0.0),
                },
                "query_segment": {
                    "start": query_start,
                    "end": query_end,
                },
            })

    matches.sort(key=lambda m: m["score"], reverse=True)
    final = matches[:top_k * len(segments)]
    logger.info("Returning %d matches", len(final))
    return {"results": final}


@app.get("/health")
def health():
    logger.debug("GET /health")
    return {"status": "ok"}


@app.get("/audio/{track_id}")
def get_audio_segment(track_id: str, start: float = Query(0.0), end: float = Query(-1.0)):
    """Stream a trimmed segment of a track as WAV using ffmpeg."""
    padded = track_id.zfill(6)
    subdir = padded[:3]
    mp3_path = FMA_AUDIO_DIR / subdir / f"{padded}.mp3"

    if not mp3_path.exists():
        logger.warning("Audio file not found: %s", mp3_path)
        raise HTTPException(status_code=404, detail=f"Track {track_id} not found")

    logger.info("GET /audio/%s start=%.2f end=%.2f", track_id, start, end)

    cmd = ["ffmpeg", "-y", "-i", str(mp3_path), "-ss", str(start)]
    if end > start:
        cmd += ["-to", str(end)]
    cmd += ["-ac", "1", "-ar", "22050", "-f", "wav", "pipe:1"]

    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)

    def stream():
        try:
            while chunk := proc.stdout.read(4096):
                yield chunk
        finally:
            proc.stdout.close()
            proc.wait()

    return StreamingResponse(stream(), media_type="audio/wav")
