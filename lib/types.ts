// The one JSON contract (README: FastAPI → Next.js).
// The frontend never computes basketball logic; these types mirror the
// backend's /analyze response.

export type PhaseName = "jump" | "release" | "peak" | "landing";

export interface Phase {
  name: PhaseName;
  /** Seconds from the start of the clip. */
  t: number;
  /** Frame index at the analysis FPS. */
  frame: number;
}

export interface Scores {
  release: number; // each 0–100
  jump: number;
  balance: number;
  footwork: number;
}

export interface Metric {
  key: string; // "releaseAngle"
  label: string; // "Release angle"
  value: number; // 53
  unit: string; // "°", "cm", "m", "s"
  /** Optional — not every metric has an ideal range. */
  ideal?: { min: number; max: number };
}

export interface Feedback {
  pros: string[];
  improve: string[];
}
