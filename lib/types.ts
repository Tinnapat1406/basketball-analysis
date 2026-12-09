export type PhaseName = "jump" | "release" | "peak" | "landing";

export interface Phase {
  name: PhaseName;
  t: number;      
  frame: number; 
}
