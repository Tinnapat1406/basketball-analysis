"use client";

// Progress over time (README: dashboard/) — one line: Overall per session,
// plus a stat tile per skill (latest value and change vs the previous
// session). Single series → the title names it, no legend needed.
// Line colors validated for both surfaces: #2563eb (light) / #3b82f6 (dark).

import { useMemo, useState } from "react";
import Link from "next/link";
import { useSessions } from "@/lib/analysis-store";
import type { Scores } from "@/lib/types";

const W = 640;
const H = 220;
const PAD = { top: 12, right: 16, bottom: 24, left: 34 };

const SKILLS: { key: keyof Scores; label: string }[] = [
  { key: "release", label: "Release" },
  { key: "jump", label: "Jump" },
  { key: "balance", label: "Balance" },
  { key: "footwork", label: "Footwork" },
];

export default function DashboardPage() {
  const stored = useSessions();
  const [hover, setHover] = useState<number | null>(null);
  // store is newest-first; the chart reads left→right
  const sessions = useMemo(() => stored.slice().reverse(), [stored]);

  const pts = useMemo(() => {
    const innerW = W - PAD.left - PAD.right;
    const innerH = H - PAD.top - PAD.bottom;
    const n = sessions.length;
    return sessions.map((s, i) => ({
      x: PAD.left + (n === 1 ? innerW / 2 : (i / (n - 1)) * innerW),
      y: PAD.top + innerH - (s.overall / 100) * innerH,
      s,
    }));
  }, [sessions]);

  const latest = sessions[sessions.length - 1];
  const prev = sessions[sessions.length - 2];

  if (sessions.length < 2) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-12">
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="mt-3 text-zinc-600 dark:text-zinc-400">
          Trends need at least two analyzed sessions — you have {sessions.length}.{" "}
          <Link href="/upload" className="underline">
            Analyze a shot
          </Link>{" "}
          and come back.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-2xl font-semibold">Dashboard</h1>

      {latest && prev && (
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {SKILLS.map(({ key, label }) => {
            const now = latest.scores[key];
            const delta = now - prev.scores[key];
            return (
              <div key={key} className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
                <div className="text-sm text-zinc-500">{label}</div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">{now}</div>
                <div className="mt-0.5 text-sm tabular-nums text-zinc-500">
                  {delta === 0 ? "— vs last" : `${delta > 0 ? "▲" : "▼"} ${Math.abs(delta)} vs last`}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <h2 className="mt-10 text-sm font-medium text-zinc-500">Overall score per session</h2>
      <div className="mt-2 overflow-x-auto">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full min-w-[480px]"
          role="img"
          aria-label="Line chart of overall score across sessions"
          onMouseLeave={() => setHover(null)}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const x = ((e.clientX - rect.left) / rect.width) * W;
            let best = 0;
            pts.forEach((p, i) => {
              if (Math.abs(p.x - x) < Math.abs(pts[best].x - x)) best = i;
            });
            setHover(best);
          }}
        >
          {/* recessive grid: quartile lines, labels in muted ink */}
          {[0, 25, 50, 75, 100].map((v) => {
            const y = PAD.top + (H - PAD.top - PAD.bottom) * (1 - v / 100);
            return (
              <g key={v}>
                <line x1={PAD.left} x2={W - PAD.right} y1={y} y2={y} className="stroke-zinc-200 dark:stroke-zinc-800" strokeWidth={1} />
                <text x={PAD.left - 6} y={y + 3} textAnchor="end" className="fill-zinc-400 text-[10px] tabular-nums">
                  {v}
                </text>
              </g>
            );
          })}

          {/* the series: 2px line, >=8px markers */}
          <polyline
            points={pts.map((p) => `${p.x},${p.y}`).join(" ")}
            fill="none"
            strokeWidth={2}
            className="stroke-[#2563eb] dark:stroke-[#3b82f6]"
          />
          {pts.map((p, i) => (
            <circle
              key={p.s.id}
              cx={p.x}
              cy={p.y}
              r={hover === i ? 5 : 4}
              className="fill-[#2563eb] stroke-white dark:fill-[#3b82f6] dark:stroke-zinc-950"
              strokeWidth={2}
            />
          ))}

          {/* crosshair + tooltip on the hovered session */}
          {hover !== null && pts[hover] && (
            <g>
              <line x1={pts[hover].x} x2={pts[hover].x} y1={PAD.top} y2={H - PAD.bottom} className="stroke-zinc-300 dark:stroke-zinc-700" strokeWidth={1} />
              <g transform={`translate(${Math.min(pts[hover].x + 8, W - 150)}, ${Math.max(pts[hover].y - 36, 4)})`}>
                <rect width={142} height={32} rx={6} className="fill-white stroke-zinc-200 dark:fill-zinc-900 dark:stroke-zinc-700" />
                <text x={8} y={13} className="fill-zinc-500 text-[9px]">
                  {new Date(pts[hover].s.savedAt).toLocaleDateString()} · {pts[hover].s.fileName.slice(0, 18)}
                </text>
                <text x={8} y={26} className="fill-zinc-900 text-[11px] font-semibold tabular-nums dark:fill-zinc-100">
                  Overall {pts[hover].s.overall}
                </text>
              </g>
            </g>
          )}

          {/* sparse x labels: first and last session dates */}
          {pts.length > 0 && (
            <>
              <text x={pts[0].x} y={H - 8} textAnchor="start" className="fill-zinc-400 text-[10px]">
                {new Date(pts[0].s.savedAt).toLocaleDateString()}
              </text>
              <text x={pts[pts.length - 1].x} y={H - 8} textAnchor="end" className="fill-zinc-400 text-[10px]">
                {new Date(pts[pts.length - 1].s.savedAt).toLocaleDateString()}
              </text>
            </>
          )}
        </svg>
      </div>
      <p className="mt-1 text-xs text-zinc-400">{sessions.length} sessions · hover a point for details</p>
    </main>
  );
}
