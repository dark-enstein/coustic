"use client";

import { useEffect, useRef } from "react";

interface Props {
  stream: MediaStream | null;
}

export function Waveform({ stream }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;

    if (!stream) {
      cancelAnimationFrame(rafRef.current);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const W = canvas.width;
    const H = canvas.height;
    const MID = H / 2;

    // Time-domain analyser — large fftSize = more samples per frame
    const audioCtx = new AudioContext();
    const source = audioCtx.createMediaStreamSource(stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.3;
    source.connect(analyser);

    const bufLen = analyser.fftSize;
    const timeDomain = new Float32Array(bufLen);

    // Ring buffer of amplitude samples — one per pixel column
    const history = new Float32Array(W).fill(0);
    let head = 0; // next column to write
    let active = true;

    // How many audio frames to average before advancing one pixel
    const FRAMES_PER_PX = 2;
    let frameCount = 0;
    let accumulated = 0;

    function draw() {
      if (!active) return;
      rafRef.current = requestAnimationFrame(draw);

      analyser.getFloatTimeDomainData(timeDomain);

      // RMS of current frame
      let sum = 0;
      for (let i = 0; i < bufLen; i++) sum += timeDomain[i] * timeDomain[i];
      const rms = Math.sqrt(sum / bufLen);
      accumulated += rms;
      frameCount++;

      if (frameCount >= FRAMES_PER_PX) {
        history[head] = accumulated / frameCount;
        head = (head + 1) % W;
        accumulated = 0;
        frameCount = 0;
      }

      // Clear
      ctx.clearRect(0, 0, W, H);

      // Draw continuous waveform line from oldest → newest sample
      ctx.beginPath();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "rgba(167,139,250,0.9)";
      ctx.lineJoin = "round";

      for (let col = 0; col < W; col++) {
        // Map col to history index: head is the next write position (oldest readable)
        const idx = (head + col) % W;
        const amp = Math.min(history[idx] * 4, 1); // scale + clamp
        const y = MID - amp * MID * 0.85;

        if (col === 0) ctx.moveTo(col, y);
        else ctx.lineTo(col, y);
      }

      // Mirror bottom half
      for (let col = W - 1; col >= 0; col--) {
        const idx = (head + col) % W;
        const amp = Math.min(history[idx] * 4, 1);
        const y = MID + amp * MID * 0.85;
        ctx.lineTo(col, y);
      }

      ctx.closePath();

      // Gradient fill
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, "rgba(139,92,246,0.35)");
      grad.addColorStop(0.5, "rgba(167,139,250,0.15)");
      grad.addColorStop(1, "rgba(139,92,246,0.35)");
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.stroke();

      // Playhead — vertical line at current write position
      const playX = ((head - 1 + W) % W);
      ctx.beginPath();
      ctx.strokeStyle = "rgba(167,139,250,0.6)";
      ctx.lineWidth = 1;
      ctx.moveTo(playX, 4);
      ctx.lineTo(playX, H - 4);
      ctx.stroke();
    }

    draw();

    return () => {
      active = false;
      cancelAnimationFrame(rafRef.current);
      audioCtx.close();
    };
  }, [stream]);

  return (
    <canvas
      ref={canvasRef}
      width={400}
      height={40}
      className="w-full h-10 rounded-md"
    />
  );
}
