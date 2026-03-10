"use client";

import { useRef, useState } from "react";
import { SongResult } from "../types";
import { API_URL } from "../lib/config";

interface Props {
  result: SongResult;
  rank: number;
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function ResultCard({ result, rank }: Props) {
  const pct = Math.round(result.score * 100);
  const { start, end } = result.matched_segment;
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);

  const audioUrl = `${API_URL}/audio/${result.track_id}?start=${start}&end=${end}`;

  function togglePlay() {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
    } else {
      el.src = audioUrl;
      el.play();
    }
  }

  return (
    <div className="rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 px-3 py-2.5 transition-colors">
      <audio
        ref={audioRef}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />

      <div className="flex items-center gap-3">
        {/* Rank */}
        <span className="text-xs font-mono text-zinc-400 dark:text-zinc-600 w-4 shrink-0 text-right">{rank}</span>

        {/* Play button */}
        <button
          onClick={togglePlay}
          className={`shrink-0 w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
            playing
              ? "bg-violet-600 text-white"
              : "bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 hover:bg-violet-100 dark:hover:bg-violet-900/40 hover:text-violet-600 dark:hover:text-violet-400"
          }`}
          aria-label={playing ? "Pause" : "Play segment"}
        >
          {playing ? (
            // Pause icon
            <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24">
              <rect x="6" y="4" width="4" height="16" rx="1" />
              <rect x="14" y="4" width="4" height="16" rx="1" />
            </svg>
          ) : (
            // Play icon
            <svg className="w-3.5 h-3.5 ml-0.5" fill="currentColor" viewBox="0 0 24 24">
              <path d="M8 5v14l11-7z" />
            </svg>
          )}
        </button>

        {/* Track info */}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-zinc-900 dark:text-white truncate leading-snug">{result.title}</p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
            {result.artist}{result.album ? ` · ${result.album}` : ""}
          </p>
          <div className="mt-0.5 flex items-center gap-2 flex-wrap">
            {result.genre && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400">
                {result.genre}
              </span>
            )}
            <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400 dark:text-zinc-500">
              <svg className="w-3 h-3 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <circle cx="12" cy="12" r="10" />
                <path d="M12 6v6l4 2" />
              </svg>
              {formatTime(start)} – {formatTime(end)}
            </span>
            <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
              #{result.track_id}
            </span>
          </div>
        </div>

        {/* Score badge */}
        <div className={`shrink-0 px-2 py-1 rounded-lg text-xs font-semibold tabular-nums ${
          pct >= 80 ? "bg-violet-100 dark:bg-violet-600/20 text-violet-600 dark:text-violet-300" :
          pct >= 60 ? "bg-blue-100 dark:bg-blue-600/20 text-blue-600 dark:text-blue-300" :
          "bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400"
        }`}>
          {pct}%
        </div>
      </div>
    </div>
  );
}
