// The one JSON contract (README: FastAPI → Next.js).
// The frontend never computes basketball logic; these types mirror the
// backend's /analyze response.

export type PhaseName = "jump" | "release" | "peak" | "landing";
export interface Landmark { x: number; y: number; z: number; v: number } // normalized 0–1
export interface Ball { x: number; y: number; r: number } 

export interface FrameData {
  t: number;
  landmarks : Landmark[] | null;
  ball : Ball | null;
}

export interface Phase {
  name: PhaseName;
  t: number;
  frame: number;
}

export interface Scores {
  release: number; 
  jump: number;
  balance: number;
  footwork: number;
}

export interface Metric {
  key: string; 
  label: string; 
  value: number; 
  unit: string; 
  ideal?: { min: number; max: number };
}

export interface Feedback {
  pros: string[];
  improve: string[];
}
