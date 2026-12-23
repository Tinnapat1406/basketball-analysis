"use client";

// Past sessions (README: history/) — reads the client-side session store.
// Replays scores/metrics/feedback; the clip itself isn't kept (blob URLs die
// with the page), so there is no video here by design.

import { useEffect, useState } from "react";
import { listSessions, deleteSession, type StoredAnalysis } from "@/lib/analysis-store";
import { ShotScore } from "@/components/ShotScore";
import { MetricsCard } from "@/components/MetricsCard";
import { FeedbackPanel } from "@/components/FeedbackPanel";

export default function HistoryPage() {
  const [sessions, setSessions] = useState<StoredAnalysis[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setSessions(listSessions()); // localStorage is client-only — read after mount
    setLoaded(true);
  }, []);

  function remove(id: string) {
    deleteSession(id);
    setSessions(listSessions());
    if (openId === id) setOpenId(null);
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-2xl font-semibold">History</h1>

      {loaded && sessions.length === 0 && (
        <p className="mt-3 text-zinc-600 dark:text-zinc-400">
          No sessions yet. Analyze a shot on the Upload page and it will show up here.
        </p>
      )}

      <ul className="mt-6 space-y-3">
        {sessions.map((s) => (
          <li key={s.id} className="rounded-xl border border-zinc-200 dark:border-zinc-800">
            <button
              className="flex w-full items-center justify-between gap-4 px-4 py-3 text-left"
              onClick={() => setOpenId(openId === s.id ? null : s.id)}
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{s.fileName}</span>
                <span className="text-sm text-zinc-500">
                  {new Date(s.savedAt).toLocaleString()} · {s.duration.toFixed(1)}s
                </span>
              </span>
              <span className="shrink-0 text-xl font-semibold tabular-nums">{s.overall}</span>
            </button>

            {openId === s.id && (
              <div className="space-y-6 border-t border-zinc-200 px-4 py-5 dark:border-zinc-800">
                <div className="flex flex-wrap justify-center gap-6">
                  <ShotScore label="Release" score={s.scores.release} />
                  <ShotScore label="Jump" score={s.scores.jump} />
                  <ShotScore label="Balance" score={s.scores.balance} />
                  <ShotScore label="Footwork" score={s.scores.footwork} />
                </div>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  {s.metrics.map((m) => (
                    <MetricsCard key={m.key} metric={m} />
                  ))}
                </div>
                <FeedbackPanel feedback={s.feedback} />
                <div className="text-right">
                  <button
                    onClick={() => remove(s.id)}
                    className="text-sm text-red-600 underline hover:text-red-700"
                  >
                    Delete session
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </main>
  );
}
