"use client";

import { useCallback, useRef, useState } from "react";
import fixWebmDuration from "fix-webm-duration";

export type RecorderState = "idle" | "recording" | "stopped";

export interface RecordingResult {
  blob: Blob;
  url: string;
  durationMs: number;
}

export function useRecorder() {
  const [state, setState] = useState<RecorderState>("idle");
  const [recording, setRecording] = useState<RecordingResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startTimeRef = useRef<number>(0);
  const streamRef = useRef<MediaStream | null>(null);

  const start = useCallback(async () => {
    setError(null);
    setRecording(null);
    chunksRef.current = [];
    setState("recording"); // optimistic — show UI immediately

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      setStream(stream);

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : "audio/webm";

      const recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        const durationMs = Date.now() - startTimeRef.current;
        const raw = new Blob(chunksRef.current, { type: mimeType });
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        setStream(null);
        fixWebmDuration(raw, durationMs, (fixed: Blob) => {
          const url = URL.createObjectURL(fixed);
          setRecording({ blob: fixed, url, durationMs });
          setState("stopped");
        });
      };

      recorder.start(100); // collect chunks every 100ms
      startTimeRef.current = Date.now();
    } catch (err) {
      setState("idle"); // revert optimistic state on failure
      const msg = err instanceof Error ? err.message : "Microphone access denied";
      setError(msg);
    }
  }, []);

  const stop = useCallback(() => {
    if (mediaRecorderRef.current?.state === "recording") {
      mediaRecorderRef.current.stop();
    }
  }, []);

  const reset = useCallback(() => {
    if (recording) URL.revokeObjectURL(recording.url);
    setRecording(null);
    setError(null);
    setState("idle");
  }, [recording]);

  return { state, recording, error, stream, start, stop, reset };
}
