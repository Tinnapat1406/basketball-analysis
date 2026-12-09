"use client";

import type { Phase } from "@/lib/types";

// Phase markers on a time axis; click a marker -> seek the video (README: Timeline)

type Props = {
  phases: Phase[];
  duration: number;
  currentTime: number;
  onSeek: (time: number) => void;
};

export function Timeline({ phases, duration, currentTime, onSeek }: Props) {
  if (duration <= 0) return null;

  return (
    <div className="relative mt-8 mb-6 h-2 rounded-full bg-zinc-200 dark:bg-zinc-800">
      {/* playhead */}
      <div
        className="absolute top-1/2 h-5 w-0.5 -translate-x-1/2 -translate-y-1/2 bg-zinc-900 dark:bg-zinc-100"
        style={{ left: `${(currentTime / duration) * 100}%` }}
      />
      {phases.map((phase) => (
        <button
          key={phase.name}
          className="group absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-blue-500 hover:bg-blue-600"
          style={{ left: `${Math.min((phase.t / duration) * 100, 100)}%` }}
          onClick={() => onSeek(Math.min(phase.t, duration))}
        >
          <span className="absolute left-1/2 top-5 -translate-x-1/2 text-xs capitalize text-zinc-600 group-hover:text-zinc-900 dark:text-zinc-400 dark:group-hover:text-zinc-100">
            {phase.name}
          </span>
        </button>
      ))}
    </div>
  );
}
