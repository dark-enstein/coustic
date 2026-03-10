"use client";

import { useState, useCallback } from "react";
import { Message } from "../types";

export interface Session {
  id: string;
  label: string;
  messages: Message[];
  createdAt: number;
}

function makeId() {
  return Math.random().toString(36).slice(2, 9);
}

export function useSessions() {
  const [sessions, setSessions] = useState<Session[]>(() => [
    { id: makeId(), label: "Session 1", messages: [], createdAt: Date.now() },
  ]);
  const [activeId, setActiveId] = useState<string>(() => sessions[0].id);

  const activeSession = sessions.find((s) => s.id === activeId) ?? sessions[0];

  const newSession = useCallback(() => {
    const id = makeId();
    const label = `Session ${sessions.length + 1}`;
    setSessions((prev) => [...prev, { id, label, messages: [], createdAt: Date.now() }]);
    setActiveId(id);
  }, [sessions.length]);

  const updateMessages = useCallback((id: string, messages: Message[]) => {
    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        // Auto-label from first user message
        const first = messages.find((m) => m.type === "user");
        const time = new Date(s.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        const label = first
          ? first.durationMs > 0
            ? `${(first.durationMs / 1000).toFixed(1)}s · ${time}`
            : `Upload · ${time}`
          : s.label;
        return { ...s, messages, label };
      })
    );
  }, []);

  const deleteSession = useCallback((id: string) => {
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (next.length === 0) {
        const fresh = { id: makeId(), label: "Session 1", messages: [], createdAt: Date.now() };
        setActiveId(fresh.id);
        return [fresh];
      }
      if (id === activeId) setActiveId(next[next.length - 1].id);
      return next;
    });
  }, [activeId]);

  return { sessions, activeId, activeSession, newSession, setActiveId, updateMessages, deleteSession };
}
