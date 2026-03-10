"use client";

import { useState } from "react";
import { SongResult } from "../types";
import { API_URL } from "../lib/config";

export type { SongResult } from "../types";

interface SearchResponse {
  results: SongResult[];
}

export type SearchState = "idle" | "loading" | "done" | "error";

export function useSearch(apiUrl = API_URL) {
  const [searchState, setSearchState] = useState<SearchState>("idle");
  const [results, setResults] = useState<SongResult[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function search(audioBlob: Blob, topK = 10) {
    setSearchState("loading");
    setResults([]);
    setErrorMsg(null);

    const formData = new FormData();
    formData.append("file", audioBlob, "snippet.webm");

    try {
      const res = await fetch(`${apiUrl}/search?top_k=${topK}`, {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail ?? `Server error ${res.status}`);
      }

      const data: SearchResponse = await res.json();
      setResults(data.results);
      setSearchState("done");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unknown error");
      setSearchState("error");
    }
  }

  function reset() {
    setSearchState("idle");
    setResults([]);
    setErrorMsg(null);
  }

  return { searchState, results, errorMsg, search, reset };
}
