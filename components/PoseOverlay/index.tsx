"use client";

import { useEffect, useRef } from "react";
import type { FrameData } from "@/lib/types";

const EDGES: [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28],
];

type Props = {
  frameData: FrameData[];
  currentTime: number;
  width: number;
  height: number;
};

// The frame whose timestamp is closest to t without passing it — binary search,
// because video currentTime almost never equals a frame's t exactly.
function frameAt(frames: FrameData[], t: number): FrameData | null {
  if (frames.length === 0 || t < frames[0].t) return null;
  let lo = 0;
  let hi = frames.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (frames[mid].t <= t) lo = mid;
    else hi = mid - 1;
  }
  return frames[lo];
}

export function PoseOverlay({ frameData, currentTime, width, height }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);

    const frame = frameAt(frameData, currentTime);
    if (!frame) return;

    // No early return on missing landmarks: a frame may still have a ball.
    if (frame.landmarks) {
      ctx.strokeStyle = "#22c55e";
      ctx.lineWidth = 3;
      for (const [a, b] of EDGES) {
        const p1 = frame.landmarks[a];
        const p2 = frame.landmarks[b];
        if (!p1 || !p2) continue;
        ctx.beginPath();
        ctx.moveTo(p1.x * width, p1.y * height);
        ctx.lineTo(p2.x * width, p2.y * height);
        ctx.stroke();
      }
      ctx.fillStyle = "#22c55e";
      for (const p of frame.landmarks) {
        ctx.beginPath();
        ctx.arc(p.x * width, p.y * height, 5, 0, 2 * Math.PI);
        ctx.fill();
      }
    }
    if (frame.ball) {
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.arc(frame.ball.x * width, frame.ball.y * height, frame.ball.r * width, 0, 2 * Math.PI);
      ctx.fill();
    }
  }, [frameData, currentTime, width, height]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}
