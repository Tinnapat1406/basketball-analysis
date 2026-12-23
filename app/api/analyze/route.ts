import type { Ball, Feedback, FrameData, Landmark, Metric, Phase, Scores } from "@/lib/types";

// Mock implementation of the analysis contract (README: POST /analyze —
// multipart video → analysis JSON). It accepts the upload, ignores the pixels,
// and synthesizes a plausible jump-shot analysis sized to the clip's duration —
// so the whole frontend runs the REAL data path (upload → analyzing → result)
// until the FastAPI backend takes this route's place.

export interface AnalysisResponse {
  overall: number;
  scores: Scores;
  phases: Phase[];
  metrics: Metric[];
  feedback: Feedback;
  frames: FrameData[];
}

const FPS = 30;

// An upright shooter in normalized coords, indexed like MediaPipe Pose (0–32).
// Only the joints the overlay draws (11–16, 23–28) need real positions.
function skeletonAt(progress: number): Landmark[] {
  const lift = Math.sin(progress * Math.PI) * 0.1; // crouch → jump → land
  const arm = Math.min(1, progress * 2); // arms extend through the shot
  const pts: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, v: 1 }));
  const y = (base: number) => base - lift;
  pts[11] = { x: 0.45, y: y(0.42), z: 0, v: 1 }; // shoulders
  pts[12] = { x: 0.55, y: y(0.42), z: 0, v: 1 };
  pts[13] = { x: 0.41, y: y(0.42 - 0.08 * arm), z: 0, v: 1 }; // elbows rise
  pts[14] = { x: 0.59, y: y(0.42 - 0.08 * arm), z: 0, v: 1 };
  pts[15] = { x: 0.43, y: y(0.42 - 0.17 * arm), z: 0, v: 1 }; // wrists rise
  pts[16] = { x: 0.57, y: y(0.42 - 0.17 * arm), z: 0, v: 1 };
  pts[23] = { x: 0.46, y: y(0.62), z: 0, v: 1 }; // hips
  pts[24] = { x: 0.54, y: y(0.62), z: 0, v: 1 };
  pts[25] = { x: 0.46, y: y(0.78), z: 0, v: 1 }; // knees
  pts[26] = { x: 0.54, y: y(0.78), z: 0, v: 1 };
  pts[27] = { x: 0.46, y: 0.94, z: 0, v: 1 }; // ankles stay near the floor
  pts[28] = { x: 0.54, y: 0.94, z: 0, v: 1 };
  return pts;
}

function ballAt(progress: number, releaseAt: number): Ball | null {
  if (progress < releaseAt) {
    return { x: 0.57, y: 0.42 - 0.17 * Math.min(1, progress * 2), r: 0.02 };
  }
  const t = (progress - releaseAt) / Math.max(0.0001, 1 - releaseAt);
  return { x: 0.57 + t * 0.3, y: 0.25 - Math.sin(t * Math.PI) * 0.15 + t * 0.1, r: 0.02 };
}

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) {
    return Response.json({ error: "expected multipart form data with a 'file' field" }, { status: 400 });
  }

  // Real backend first: when BACKEND_URL points at the FastAPI service the
  // clip is forwarded there and its answer (same contract, real landmarks)
  // is returned untouched. Without it, the mock below keeps the UI alive.
  const backend = process.env.BACKEND_URL;
  if (backend) {
    const upstream = new FormData();
    upstream.append("file", file, file.name);
    const res = await fetch(`${backend.replace(/\/$/, "")}/analyze`, {
      method: "POST",
      body: upstream,
    }).catch(() => null);
    if (!res) {
      return Response.json({ error: "analysis backend unreachable" }, { status: 502 });
    }
    return Response.json(await res.json(), { status: res.status });
  }

  const duration = Number(form?.get("duration")) || 2.4;

  // Phases as fractions of the clip, mirroring a real shot's shape.
  const at = (f: number) => Math.round(f * duration * 100) / 100;
  const phases: Phase[] = [
    { name: "jump", t: at(0.2), frame: Math.round(0.2 * duration * FPS) },
    { name: "release", t: at(0.45), frame: Math.round(0.45 * duration * FPS) },
    { name: "peak", t: at(0.6), frame: Math.round(0.6 * duration * FPS) },
    { name: "landing", t: at(0.85), frame: Math.round(0.85 * duration * FPS) },
  ];

  const releaseAt = 0.45;
  const frames: FrameData[] = Array.from({ length: Math.ceil(duration * FPS) }, (_, i) => {
    const t = i / FPS;
    const progress = Math.min(1, t / duration);
    return { t, landmarks: skeletonAt(progress), ball: ballAt(progress, releaseAt) };
  });

  const scores: Scores = { release: 95, jump: 89, balance: 91, footwork: 92 };
  const body: AnalysisResponse = {
    overall: Math.round((scores.release + scores.jump + scores.balance + scores.footwork) / 4),
    scores,
    phases,
    metrics: [
      { key: "releaseAngle", label: "Release angle", value: 53, unit: "°", ideal: { min: 50, max: 55 } },
      { key: "jumpHeight", label: "Jump height", value: 43, unit: " cm" },
      { key: "releaseHeight", label: "Release height", value: 2.71, unit: " m" },
      { key: "hangTime", label: "Hang time", value: Math.round(duration * 0.22 * 100) / 100, unit: " s" },
    ],
    feedback: {
      pros: ["Great balance", "High release"],
      improve: ["Bend knees earlier", "Don't drift left"],
    },
    frames,
  };
  return Response.json(body);
}
