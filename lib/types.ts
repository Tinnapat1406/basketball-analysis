export type PhaseName = "jump" | "release" | "peak" | "landing";

export interface Phase {
  name: PhaseName;
  t: number;      
  frame: number; 
}

export interface Scores {
  release: number;   // each 0–100
  jump: number;
  balance: number;
  footwork: number;
}

export interface Metric {
  key: string;                            
  label: string;                          
  value: number;                          
  unit: string;                           
  ideal?: { min: number; max: number };   }
