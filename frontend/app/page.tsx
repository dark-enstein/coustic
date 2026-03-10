"use client";

import { useEffect, useRef, useState } from "react";
import { useRecorder } from "./hooks/useRecorder";
import { useSearch } from "./hooks/useSearch";
import { useSessions } from "./hooks/useSessions";
import { Waveform } from "./components/Waveform";
import { ResultCard } from "./components/ResultCard";
import { Sidebar } from "./components/Sidebar";
import { Message } from "./types";

// Always fetch this many from the server; slice client-side per query
const POOL_SIZE = 20;

export default function Home() {
  const { state, recording, error: recorderError, stream, start, stop, reset } = useRecorder();
  const { searchState, results, errorMsg, search, reset: resetSearch } = useSearch();
  const { sessions, activeId, activeSession, newSession, setActiveId, updateMessages, deleteSession } = useSessions();
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const messages = activeSession.messages;

  function setMessages(updater: (prev: Message[]) => Message[]) {
    updateMessages(activeId, updater(messages));
  }

  // When a recording is ready, add it as a user message and auto-search
  useEffect(() => {
    if (state === "stopped" && recording && recording.blob.size > 0) {
      const next: Message[] = [
        ...messages,
        { type: "user", url: recording.url, durationMs: recording.durationMs },
        { type: "searching" },
      ];
      updateMessages(activeId, next);
      search(recording.blob, POOL_SIZE);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording]);

  // Replace "searching" with results or error
  useEffect(() => {
    if (searchState === "done") {
      setMessages((prev) =>
        prev.map((m) =>
          m.type === "searching"
            ? { type: "results", allItems: results, topK: 5 }
            : m
        )
      );
      reset();
      resetSearch();
    }
    if (searchState === "error" && errorMsg) {
      setMessages((prev) =>
        prev.map((m) => (m.type === "searching" ? { type: "error", text: errorMsg } : m))
      );
      reset();
      resetSearch();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchState]);

  // Scroll to bottom on new message
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Handle file upload
  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const next: Message[] = [
      ...messages,
      { type: "user", url, durationMs: 0 },
      { type: "searching" },
    ];
    updateMessages(activeId, next);
    search(file, POOL_SIZE);
    e.target.value = "";
  }

  // Update topK for a specific results message in-place
  function setResultTopK(msgIndex: number, topK: number) {
    setMessages((prev) =>
      prev.map((m, i) => (i === msgIndex && m.type === "results" ? { ...m, topK } : m))
    );
  }

  const isRecording = state === "recording";
  const isProcessing = (state === "stopped" && searchState === "loading") || searchState === "loading";
  const canRecord = state === "idle" && !isProcessing;

  return (
    <div className="flex h-screen bg-white dark:bg-[#0a0a0f] overflow-hidden">
      {/* Sidebar */}
      <Sidebar
        sessions={sessions}
        activeId={activeId}
        onSelect={setActiveId}
        onNew={newSession}
        onDelete={deleteSession}
      />

      {/* Main chat area */}
      <div className="flex flex-col flex-1 min-w-0">
        {/* Header */}
        <header className="shrink-0 flex items-center px-5 py-3 border-b border-zinc-200 dark:border-zinc-800/60">
          <span className="text-sm font-medium text-zinc-600 dark:text-zinc-300 truncate">{activeSession.label}</span>
        </header>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-5">
          <div className="max-w-2xl mx-auto flex flex-col gap-5">

            {messages.length === 0 && (
              <div className="flex flex-col items-center justify-center min-h-[50vh] text-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center">
                  <svg className="w-6 h-6 text-violet-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 18.75a6 6 0 006-6v-1.5m-6 7.5a6 6 0 01-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 01-3-3V4.5a3 3 0 116 0v8.25a3 3 0 01-3 3z" />
                  </svg>
                </div>
                <p className="text-zinc-700 dark:text-zinc-300 font-medium text-sm">What are you listening to?</p>
                <p className="text-zinc-400 dark:text-zinc-500 text-xs max-w-xs">Hold the mic button to record a snippet, or upload an audio file.</p>
              </div>
            )}

            {messages.map((msg, i) => {
              if (msg.type === "user") {
                return (
                  <div key={i} className="flex justify-end">
                    <div className="bg-violet-600 rounded-2xl rounded-br-sm px-3 py-2.5 flex flex-col gap-1.5 max-w-xs">
                      <audio src={msg.url} controls className="h-7 w-52" />
                      {msg.durationMs > 0 && (
                        <span className="text-[11px] text-violet-200 text-right">
                          {(msg.durationMs / 1000).toFixed(1)}s recording
                        </span>
                      )}
                    </div>
                  </div>
                );
              }

              if (msg.type === "searching") {
                return (
                  <div key={i} className="flex justify-start">
                    <div className="flex items-start gap-2.5">
                      <Avatar />
                      <div className="bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl rounded-bl-sm px-3 py-2.5 flex items-center gap-2">
                        <span className="text-zinc-500 dark:text-zinc-400 text-sm">Searching</span>
                        <span className="flex gap-1">
                          {[0, 1, 2].map((d) => (
                            <span key={d} className="w-1.5 h-1.5 rounded-full bg-violet-400 animate-bounce" style={{ animationDelay: `${d * 0.15}s` }} />
                          ))}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              }

              if (msg.type === "error") {
                return (
                  <div key={i} className="flex justify-start">
                    <div className="flex items-start gap-2.5">
                      <Avatar />
                      <div className="bg-zinc-100 dark:bg-zinc-900 border border-red-300/50 dark:border-red-900/50 rounded-2xl rounded-bl-sm px-3 py-2.5">
                        <p className="text-red-400 text-sm">{msg.text}</p>
                      </div>
                    </div>
                  </div>
                );
              }

              if (msg.type === "results") {
                const visible = msg.allItems.slice(0, msg.topK);
                return (
                  <div key={i} className="flex justify-start">
                    <div className="flex items-start gap-2.5 w-full max-w-lg">
                      <Avatar />
                      <div className="flex-1 flex flex-col gap-1.5">
                        {/* Per-query top-K control */}
                        <div className="flex items-center justify-between px-1 mb-0.5">
                          <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
                            Showing {visible.length} of {msg.allItems.length}
                          </p>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] text-zinc-400 dark:text-zinc-500">Top</span>
                            <select
                              value={msg.topK}
                              onChange={(e) => setResultTopK(i, Number(e.target.value))}
                              className="bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded px-1.5 py-0.5 text-[11px] text-zinc-700 dark:text-zinc-200 focus:outline-none focus:ring-1 focus:ring-violet-500"
                            >
                              {[1, 2, 3, 5, 10, 15, 20]
                                .filter((n) => n <= msg.allItems.length)
                                .map((n) => (
                                  <option key={n} value={n}>{n}</option>
                                ))}
                            </select>
                          </div>
                        </div>
                        {visible.map((r, j) => (
                          <ResultCard key={r.track_id + j} result={r} rank={j + 1} />
                        ))}
                      </div>
                    </div>
                  </div>
                );
              }
            })}

            <div ref={bottomRef} />
          </div>
        </div>

        {/* Input bar */}
        <div className="shrink-0 border-t border-zinc-200 dark:border-zinc-800/60 px-4 py-2.5">
          <div className="max-w-2xl mx-auto">
            {recorderError && (
              <p className="text-red-400 text-xs text-center mb-1.5">{recorderError}</p>
            )}

            <div className="flex items-center gap-2 bg-zinc-100 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2">
              {/* Upload button */}
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={isProcessing || isRecording}
                title="Upload audio file"
                className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-zinc-700 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M18.375 12.739l-7.693 7.693a4.5 4.5 0 01-6.364-6.364l10.94-10.94A3 3 0 1119.5 7.372L8.552 18.32m.009-.01l-.01.01m5.699-9.941l-7.81 7.81a1.5 1.5 0 002.112 2.13" />
                </svg>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={handleFileUpload}
              />

              {/* Waveform or hint text */}
              <div className={`flex-1 transition-all duration-200 ${isRecording ? "opacity-100" : "opacity-0 w-0 overflow-hidden pointer-events-none absolute"}`}>
                <Waveform stream={stream} />
              </div>
              {!isRecording && (
                <p className="flex-1 text-zinc-400 dark:text-zinc-500 text-xs select-none">
                  {isProcessing ? "Processing…" : "Hold mic to record · or upload a file"}
                </p>
              )}

              {/* Mic button */}
              <button
                onMouseDown={canRecord ? start : undefined}
                onMouseUp={isRecording ? stop : undefined}
                onTouchStart={canRecord ? (e) => { e.preventDefault(); start(); } : undefined}
                onTouchEnd={isRecording ? stop : undefined}
                disabled={isProcessing}
                className={`shrink-0 w-8 h-8 rounded-full flex items-center justify-center transition-all duration-150 ${
                  isRecording
                    ? "bg-red-600 scale-110 shadow-lg shadow-red-900/50"
                    : isProcessing
                      ? "bg-zinc-700 cursor-not-allowed"
                      : "bg-violet-600 hover:bg-violet-500 active:scale-95"
                }`}
                aria-label={isRecording ? "Stop recording" : "Start recording"}
              >
                {isRecording ? (
                  <span className="w-3 h-3 rounded-sm bg-white" />
                ) : (
                  <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 18.75a6 6 0 006-6v-1.5m-6 7.5a6 6 0 01-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 01-3-3V4.5a3 3 0 116 0v8.25a3 3 0 01-3 3z" />
                  </svg>
                )}
              </button>
            </div>

            <p className="text-center text-[10px] text-zinc-400 dark:text-zinc-600 mt-1.5">
              {isRecording ? "Release to search" : "Hold to record · release to search"}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function Avatar() {
  return (
    <div className="w-6 h-6 rounded-md bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center shrink-0 mt-1">
      <svg className="w-3.5 h-3.5 text-violet-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2z" />
      </svg>
    </div>
  );
}
