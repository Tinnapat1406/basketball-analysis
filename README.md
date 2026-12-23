# basketball-analysis

# Basketball Analysis AI 🏀

Upload a clip of your jump shot — or stand in front of the webcam — and get a coach's breakdown: pose-tracked shot form, phase-by-phase timeline (jump → release → peak → landing), per-skill scores and concrete fixes. Rule-based first, Coach AI later.

> **Status: design document.** No code yet — this README is the blueprint the implementation will follow.

---

## High-level architecture

```
                        Basketball Analysis AI

                        ┌──────────────────────────┐
                        │        Next.js           │
                        │      React + TSX         │
                        └────────────┬─────────────┘
                                     │
             ┌───────────────────────┼────────────────────────┐
             │                       │                        │
             ▼                       ▼                        ▼
      Camera Upload           Live Webcam               Dashboard
             │                       │                        │
             └──────────────┬────────┘                        │
                            ▼                                 │
                    Video Processing                          │
                            │                                 │
                            ▼                                 │
                   FastAPI (Python)                           │
                            │                                 │
        ┌───────────────────┼────────────────────┐            │
        │                   │                    │            │
        ▼                   ▼                    ▼            │
     OpenCV          MediaPipe Pose        Ball Detection     │
        │                   │                    │            │
        └──────────────┬────┴────────────────────┘            │
                       ▼                                      │
              Feature Extraction                              │
                       │                                      │
                       ▼                                      │
               Analysis Engine                                │
                       │                                      │
       ┌───────────────┼──────────────────┐                   │
       ▼               ▼                  ▼                   │
   Shot Form       Footwork         Jump Analysis             │
       │               │                  │                   │
       └───────────────┼──────────────────┘                   │
                       ▼                                      │
              AI Feedback Engine                              │
                       │                                      │
                       ▼                                      │
                 JSON Response ───────────────────────────────┘
                       │
                       ▼
                  Next.js UI
```

Two worlds, one contract: the **Next.js frontend** owns upload, playback, overlays and dashboards; the **FastAPI backend** owns frames, pose, ball, features, scoring and feedback. They meet at a single JSON analysis response.

---

## Folder structure

```
basketball-analysis/
├─ app/                      Next.js App Router
│  ├─ upload/                Drag & drop a clip, watch analysis progress
│  ├─ live/                  Webcam mode with real-time feedback
│  ├─ history/               Past sessions, searchable
│  ├─ dashboard/             Progress over time, per-skill trends
│  └─ api/                   Route handlers (proxy to FastAPI, auth, uploads)
│
├─ components/
│  ├─ VideoPlayer/           Playback + frame-accurate seek
│  ├─ PoseOverlay/           Skeleton drawn over the video
│  ├─ MetricsCard/           One metric + its ideal range
│  ├─ Timeline/              Phase markers; click = jump to that frame
│  ├─ ShotScore/             Big per-skill score ring/number
│  ├─ FeedbackPanel/         Pros / improvements list
│  ├─ Chart/                 Trend lines for the dashboard
│  └─ SkeletonViewer/        Optional 3D view (React Three Fiber)
│
└─ python/                   FastAPI service
   ├─ main.py                App + routes
   ├─ pose.py                MediaPipe Pose per frame (33 landmarks)
   ├─ ball.py                Ball detection (x, y, radius)
   ├─ analysis.py            Features, phase detection, scoring
   ├─ feedback.py            Scores + rules → human sentences
   └─ utils.py               Frame extraction, geometry helpers
```

---

## User flows

**Upload**

```
Home → Upload Video → Drag & Drop → Analyzing… → Result
```

**Live**

```
Open Camera → Detect Person → Detect Ball → Live Feedback
```

---

## Analysis pipeline

| Step | Stage | Detail |
|---|---|---|
| 1 | **Upload** | Accepts `.mp4`, `.mov`, `.webm` |
| 2 | **Extract frames** | 30 FPS → e.g. a 30 s clip = 900 frames (OpenCV) |
| 3 | **Pose detection** | MediaPipe Pose per frame → **33 landmarks** each |
| 4 | **Ball detection** | Per frame → ball `x`, `y`, `radius` (color/Hough first, YOLO later) |
| 5 | **Feature extraction** | Elbow / shoulder / knee / hip angles, release height, jump height, landing, balance |
| 6 | **Scoring** | Per-skill 0–100, e.g. Release 94 · Balance 88 · Jump 81 · Footwork 92 |
| 7 | **Feedback** | Overall 89/100 · Pros (✓ great balance, ✓ high release) · Improve (• bend knees earlier, • don't drift left) |

**Phase detection** rides on steps 3–5: hip-height velocity marks **Jump**, ball leaving the hand marks **Release**, the hip apex marks **Peak**, and feet re-contact marks **Landing**. Every metric and every piece of feedback is anchored to one of these phases so the UI can always answer "when?".

---

## API contract (FastAPI → Next.js)

```
POST /analyze            multipart video  → analysis JSON (below)
GET  /analysis/{id}      stored result
WS   /live               webcam frames in → incremental feedback out
```

One analysis response carries everything the UI needs:

```
{
  overall: 92,
  scores:   { release: 95, jump: 89, balance: 91, footwork: 92 },
  phases:   [ { name: "jump", t: 0.40, frame: 12 }, … ],
  metrics:  { releaseAngle: 53, jumpHeight_cm: 43, releaseHeight_m: 2.71, hangTime_s: 0.52, … },
  feedback: { pros: [...], improve: [...] },
  frames:   [ { t, landmarks[33], ball {x, y, r} }, … ]   // for the overlay + timeline
}
```

---

## Database

| Table | Holds |
|---|---|
| `users` | Accounts, profiles |
| `videos` | Uploaded clips: file ref, duration, fps, owner |
| `analysis` | One row per run: overall score, per-skill scores, phase timestamps |
| `frames` | Per-frame landmarks + ball position (for replaying overlays without re-processing) |
| `metrics` | Named measurements per analysis (angle, height, time) with units |
| `feedback` | Generated pros / improvements, linked to a metric and a phase |

---

## Video analysis screen

```
------------------------------------------------
                    VIDEO
          (pose skeleton drawn on top)
                      ▶
------------------------------------------------
 Timeline  |---Jump----Release----Peak--Landing---|
            click a marker → video jumps to that frame
------------------------------------------------
 Overall                                      92
------------------------------------------------
 Release 95      Jump 89      Balance 91
------------------------------------------------
 Suggestions
   ✓ Great elbow alignment
   ✗ Left shoulder opens early
   ✗ Release 0.04 sec early
------------------------------------------------
```

**Timeline detail** — phase markers on a real time axis; each is clickable and seeks the video to that exact frame:

```
0.0      0.4       0.8      1.2       1.6  (s)
          Jump      Release  Peak      Landing
```

**Metrics panel** — every number ships with its ideal range so a score is never a mystery:

| Metric | Example | Ideal |
|---|---|---|
| Release angle | 53° | 50–55° |
| Jump height | 43 cm | — |
| Release height | 2.71 m | — |
| Hang time | 0.52 s | — |

---

## Roadmap

**Phase 1 — Rule-based (build this first)**
- [ ] Upload flow end-to-end: video → frames → pose → features → scores → feedback JSON
- [ ] Analysis screen: player, pose overlay, clickable phase timeline, score cards, suggestions
- [ ] Ball detection v1 (OpenCV color/Hough on an orange ball)
- [ ] History + dashboard with trend charts
- [ ] Live webcam mode with reduced metric set (what's computable in real time)

**Phase 2 — Coach AI (only after rule-based works)**
- [ ] Form similarity: *"Your shooting form is most similar to → Klay Thompson 78%, Ray Allen 72%"* (compare normalized pose sequences)
- [ ] Weakness → drill chain: *biggest weakness → left shoulder rotation → recommended drill → form shooting*
- [ ] YOLO ball detection (robust to lighting/occlusion)
- [ ] Optional 3D skeleton viewer (React Three Fiber)

---

## Tech stack

**Frontend**
- Next.js (App Router) + TypeScript
- Tailwind CSS
- React Three Fiber — only for the optional 3D overlay

**Backend**
- Python + FastAPI

**AI / Computer Vision**
- OpenCV — frames, geometry, ball v1
- MediaPipe Pose — 33 landmarks per frame
- YOLO — future ball detection
- NumPy, Pandas — feature math and aggregation

---

## Design principles

1. **Rule-based before AI.** Every score must be explainable by a named metric and its ideal range before any model gets involved.
2. **Phases anchor everything.** A metric, a score or a suggestion without a timeline position isn't actionable.
3. **Process once, replay forever.** Landmarks and ball positions are stored per frame, so overlays and re-scoring never re-run the vision pipeline.
4. **One JSON contract.** The frontend never computes basketball logic; the backend never renders. The analysis response is the whole interface.

## Running the real backend

The analysis service is FastAPI + MediaPipe (see `python/`). To use it instead of the built-in mock:

```bash
# 1) one-time setup
cd python
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
# download the pose model into python/models/pose_landmarker_full.task
curl -L -o models/pose_landmarker_full.task \
  https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task

# 2) run it
.venv/bin/uvicorn app.main:app --port 8000

# 3) point the frontend at it
BACKEND_URL=http://127.0.0.1:8000 npm run dev
```

Without `BACKEND_URL` the frontend falls back to the mock analysis, so the UI always works.
