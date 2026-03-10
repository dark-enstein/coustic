"""
Index FMA (Free Music Archive) dataset into Pinecone.

Each track is split into overlapping segments. Each segment gets its own
embedding vector stored with timestamp metadata so the UI can show exactly
where in the song the match occurs.

Run via: ./start.sh --index
"""

import os
import sys
import csv
import time
import numpy as np
import soundfile as sf
import librosa
import openl3
from pathlib import Path
from pinecone import Pinecone, ServerlessSpec
from dotenv import load_dotenv

REPO_ROOT = Path(__file__).parent.parent
sys.path.insert(0, str(REPO_ROOT / "backend"))

from embedder import SEGMENT_DURATION, SEGMENT_HOP, SR, EMBEDDING_DIM  # noqa: E402

load_dotenv(REPO_ROOT / "backend" / ".env")

PINECONE_API_KEY = os.environ["PINECONE_API_KEY"]
INDEX_NAME = os.environ["PINECONE_INDEX_NAME"]

FMA_AUDIO_DIR = REPO_ROOT / "data" / "fma_small"
FMA_METADATA_CSV = REPO_ROOT / "data" / "tracks.csv"

BATCH_SIZE = 100


def load_metadata(csv_path: Path) -> dict:
    metadata = {}
    with open(csv_path, newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            tid = row.get("track_id", "").strip().lstrip("0") or "0"
            metadata[tid] = {
                "title": row.get("track_title", "Unknown"),
                "artist": row.get("artist_name", "Unknown"),
                "album": row.get("album_title", ""),
                "genre": row.get("track_genre_top", ""),
            }
    return metadata


def load_audio(path: Path) -> tuple[np.ndarray, int]:
    audio, sr = sf.read(path)
    if audio.ndim > 1:
        audio = np.mean(audio, axis=1)
    if sr != SR:
        audio = librosa.resample(audio, orig_sr=sr, target_sr=SR)
    return audio, SR


def segment_audio(audio: np.ndarray, sr: int) -> list[tuple[float, float, np.ndarray]]:
    """Split audio into overlapping segments. Returns (start_s, end_s, samples)."""
    seg_samples = int(SEGMENT_DURATION * sr)
    hop_samples = int(SEGMENT_HOP * sr)
    segments = []
    offset = 0
    while offset + seg_samples <= len(audio):
        chunk = audio[offset : offset + seg_samples]
        start_s = offset / sr
        end_s = (offset + seg_samples) / sr
        segments.append((start_s, end_s, chunk))
        offset += hop_samples
    # Include a final short segment if there's leftover audio > 2s
    remainder = audio[offset:]
    if len(remainder) / sr >= 2.0:
        start_s = offset / sr
        end_s = len(audio) / sr
        segments.append((start_s, end_s, remainder))
    return segments


def embed_segment(audio_chunk: np.ndarray, sr: int) -> np.ndarray:
    emb, _ = openl3.get_audio_embedding(
        audio_chunk, sr,
        content_type="music",
        embedding_size=EMBEDDING_DIM,
        hop_size=0.5,
    )
    return np.mean(emb, axis=0)


def index_tracks():
    pc = Pinecone(api_key=PINECONE_API_KEY)

    existing = [i.name for i in pc.list_indexes()]
    if INDEX_NAME not in existing:
        print(f"Creating Pinecone index '{INDEX_NAME}'...")
        pc.create_index(
            name=INDEX_NAME,
            dimension=EMBEDDING_DIM,
            metric="cosine",
            spec=ServerlessSpec(cloud="aws", region="us-east-1"),
        )
        time.sleep(5)

    index = pc.Index(INDEX_NAME)
    metadata = load_metadata(FMA_METADATA_CSV)
    audio_files = sorted(FMA_AUDIO_DIR.rglob("*.mp3"))
    print(f"Found {len(audio_files)} tracks")

    batch: list[tuple] = []
    total_segments = 0

    for audio_path in audio_files:
        track_id = audio_path.stem.lstrip("0") or "0"
        track_meta = metadata.get(track_id, {"title": audio_path.stem, "artist": "Unknown", "album": "", "genre": ""})
        print(f"Processing track {track_id}: {track_meta['title'][:40]}")

        try:
            audio, sr = load_audio(audio_path)
            segments = segment_audio(audio, sr)
        except Exception as e:
            print(f"  Load failed: {e}")
            continue

        for i, (start_s, end_s, chunk) in enumerate(segments):
            try:
                emb = embed_segment(chunk, sr)
            except Exception as e:
                print(f"  Segment {i} embed failed: {e}")
                continue

            vector_id = f"{track_id}_seg{i}"
            meta = {
                **track_meta,
                "track_id": track_id,
                "segment_start": round(start_s, 2),
                "segment_end": round(end_s, 2),
            }
            batch.append((vector_id, emb.tolist(), meta))

            if len(batch) >= BATCH_SIZE:
                index.upsert(vectors=batch)
                total_segments += len(batch)
                print(f"  Upserted {total_segments} segments total")
                batch = []

    if batch:
        index.upsert(vectors=batch)
        total_segments += len(batch)

    print(f"\nDone. Indexed {total_segments} segments into '{INDEX_NAME}'.")


if __name__ == "__main__":
    index_tracks()
