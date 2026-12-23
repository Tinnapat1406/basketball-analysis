"use client";

import { useRef } from "react";
import type { Phase, PhaseName } from "@/lib/types";

// Phase markers on a time axis. Click = seek. DRAG a marker to correct the
// AI's timing: the video scrubs live underneath so the skeleton can be
// aligned by eye, and the parent re-scores at the corrected times.

type Props = {
  phases: Phase[];
  duration: number;
  currentTime: number;
  onSeek: (time: number) => void;
  onPhaseChange?: (name: PhaseName, time: number) => void;
};

export function Timeline({ phases, duration, currentTime, onSeek, onPhaseChange }: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragging = useRef<PhaseName | null>(null);

  if (duration <= 0) return null;

  function timeAt(clientX: number): number {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect) return 0;
    const frac = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return frac * duration;
  }

  return (
    <div ref={trackRef} className="relative mt-8 mb-6 h-2 rounded-full bg-zinc-200 dark:bg-zinc-800">
      {/* playhead */}
      <div
        className="absolute top-1/2 h-5 w-0.5 -translate-x-1/2 -translate-y-1/2 bg-zinc-900 dark:bg-zinc-100"
        style={{ left: `${(currentTime / duration) * 100}%` }}
      />
      {phases.map((phase) => (
        <button
          key={phase.name}
          className={`group absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-blue-500 hover:bg-blue-600 ${
            onPhaseChange ? "cursor-ew-resize touch-none" : ""
          }`}
          style={{ left: `${Math.min((phase.t / duration) * 100, 100)}%` }}
          aria-label={`${phase.name} at ${phase.t.toFixed(2)}s${onPhaseChange ? " — drag to adjust" : ""}`}
          onClick={() => onSeek(Math.min(phase.t, duration))}
          onPointerDown={(e) => {
            if (!onPhaseChange) return;
            dragging.current = phase.name;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (dragging.current !== phase.name || !onPhaseChange) return;
            const t = timeAt(e.clientX);
            onSeek(t); // scrub the video live so the skeleton can be eyeballed
            onPhaseChange(phase.name, t);
          }}
          onPointerUp={(e) => {
            dragging.current = null;
            e.currentTarget.releasePointerCapture(e.pointerId);
          }}
        >
          <span className="absolute left-1/2 top-5 -translate-x-1/2 text-xs capitalize text-zinc-600 group-hover:text-zinc-900 dark:text-zinc-400 dark:group-hover:text-zinc-100">
            {phase.name}
          </span>
        </button>
      ))}
    </div>
  );
}
