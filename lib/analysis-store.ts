// Client-side session storage for completed analyses (README: History,
// Dashboard). Until the backend owns a database, finished analyses live in
// localStorage — everything EXCEPT frames: per-frame landmarks are ~1 MB per
// clip and would blow the ~5 MB quota after a handful of sessions. History
// therefore replays scores/metrics/feedback, not the overlay.

import type { Feedback, Metric, Phase, Scores } from "@/lib/types";

export interface StoredAnalysis {
  id: string;
  savedAt: string; // ISO date
  fileName: string;
  duration: number;
  overall: number;
  scores: Scores;
  phases: Phase[];
  metrics: Metric[];
  feedback: Feedback;
}

const KEY = "bball.sessions.v1";
const MAX_SESSIONS = 50; // oldest dropped first — keeps quota and lists sane

function read(): StoredAnalysis[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? (parsed as StoredAnalysis[]) : [];
  } catch {
    return [];
  }
}

function write(sessions: StoredAnalysis[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(sessions));
  } catch {
    // Quota exceeded: retry once with the oldest half dropped.
    try {
      window.localStorage.setItem(KEY, JSON.stringify(sessions.slice(0, Math.ceil(sessions.length / 2))));
    } catch {
      // storage unavailable — saving is best-effort by design
    }
  }
}

export function listSessions(): StoredAnalysis[] {
  return read(); // newest first (saveSession unshifts)
}

export function saveSession(s: Omit<StoredAnalysis, "id" | "savedAt">): StoredAnalysis {
  const session: StoredAnalysis = {
    ...s,
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    savedAt: new Date().toISOString(),
  };
  const sessions = [session, ...read()].slice(0, MAX_SESSIONS);
  write(sessions);
  return session;
}

export function deleteSession(id: string) {
  write(read().filter((s) => s.id !== id));
}
