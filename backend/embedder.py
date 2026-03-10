import logging
import openl3
import numpy as np
import soundfile as sf
import librosa
import io
import subprocess
import tempfile
import os

logger = logging.getLogger(__name__)

SEGMENT_DURATION = 10.0  # must match index_fma.py
SEGMENT_HOP = 5.0
SR = 22050
EMBEDDING_DIM = 512


def _decode_via_ffmpeg(audio_bytes: bytes) -> np.ndarray:
    """Decode any format ffmpeg supports (webm, mp3, ogg, etc.) to raw PCM."""
    with tempfile.NamedTemporaryFile(delete=False, suffix=".input") as tmp_in:
        tmp_in.write(audio_bytes)
        tmp_in_path = tmp_in.name
    tmp_out_path = tmp_in_path + ".wav"
    try:
        result = subprocess.run(
            [
                "ffmpeg", "-y", "-i", tmp_in_path,
                "-ar", str(SR), "-ac", "1", "-f", "wav", tmp_out_path,
            ],
            capture_output=True,
        )
        if result.returncode != 0:
            logger.error("ffmpeg stderr: %s", result.stderr.decode(errors="replace"))
            raise RuntimeError(f"ffmpeg exited with code {result.returncode}")
        audio, sr = sf.read(tmp_out_path)
        logger.debug("ffmpeg decode OK: shape=%s sr=%d", audio.shape, sr)
        return audio
    finally:
        os.unlink(tmp_in_path)
        if os.path.exists(tmp_out_path):
            os.unlink(tmp_out_path)


def _load_audio(audio_bytes: bytes) -> np.ndarray:
    logger.debug("_load_audio: received %d bytes", len(audio_bytes))
    audio_buf = io.BytesIO(audio_bytes)
    try:
        audio, sr = sf.read(audio_buf)
        logger.debug("soundfile read OK: shape=%s sr=%d", audio.shape, sr)
        if audio.ndim > 1:
            audio = np.mean(audio, axis=1)
            logger.debug("converted stereo to mono")
        if sr != SR:
            logger.debug("resampling from %d to %d", sr, SR)
            audio = librosa.resample(audio, orig_sr=sr, target_sr=SR)
    except Exception as sf_err:
        logger.warning("soundfile failed (%s), falling back to ffmpeg", sf_err)
        try:
            audio = _decode_via_ffmpeg(audio_bytes)
            logger.debug("ffmpeg fallback OK: shape=%s", audio.shape)
        except Exception as ff_err:
            logger.error("ffmpeg fallback also failed: %s", ff_err)
            raise
    logger.debug("_load_audio done: audio shape=%s", audio.shape)
    return audio


def _embed_chunk(chunk: np.ndarray) -> np.ndarray:
    logger.debug("_embed_chunk: chunk shape=%s", chunk.shape)
    emb, _ = openl3.get_audio_embedding(
        chunk, SR,
        content_type="music",
        embedding_size=EMBEDDING_DIM,
        hop_size=0.5,
    )
    result = np.mean(emb, axis=0)
    logger.debug("_embed_chunk done: embedding shape=%s", result.shape)
    return result


def get_segments(audio_bytes: bytes) -> list[tuple[float, float, list[float]]]:
    """
    Split input audio into overlapping windows and embed each one.
    Returns list of (start_s, end_s, embedding_vector).
    """
    logger.info("get_segments: loading audio (%d bytes)", len(audio_bytes))
    audio = _load_audio(audio_bytes)
    duration_s = len(audio) / SR
    logger.info("audio loaded: %.2fs, %d samples", duration_s, len(audio))

    seg_samples = int(SEGMENT_DURATION * SR)
    hop_samples = int(SEGMENT_HOP * SR)
    segments = []
    offset = 0

    if len(audio) < seg_samples:
        logger.info("audio shorter than segment window (%.2fs < %.2fs), embedding whole clip", duration_s, SEGMENT_DURATION)
        emb = _embed_chunk(audio)
        segments.append((0.0, round(duration_s, 2), emb.tolist()))
        return segments

    while offset + seg_samples <= len(audio):
        start_s = round(offset / SR, 2)
        end_s = round((offset + seg_samples) / SR, 2)
        logger.debug("embedding segment %.2fs–%.2fs", start_s, end_s)
        chunk = audio[offset: offset + seg_samples]
        emb = _embed_chunk(chunk)
        segments.append((start_s, end_s, emb.tolist()))
        offset += hop_samples

    remainder = audio[offset:]
    if len(remainder) / SR >= 2.0:
        start_s = round(offset / SR, 2)
        end_s = round(len(audio) / SR, 2)
        logger.debug("embedding remainder segment %.2fs–%.2fs", start_s, end_s)
        emb = _embed_chunk(remainder)
        segments.append((start_s, end_s, emb.tolist()))

    logger.info("get_segments done: %d segments produced", len(segments))
    return segments


def get_embedding(audio_bytes: bytes) -> list[float]:
    """Single embedding for the full clip (kept for backwards compatibility)."""
    audio = _load_audio(audio_bytes)
    return _embed_chunk(audio).tolist()
