"""FastAPI backend — the real analysis service behind the Next.js frontend.

Run it (from python/):

    .venv/bin/uvicorn app.main:app --reload --port 8000

The Next.js route /api/analyze proxies here when BACKEND_URL is set, so the
frontend consumes exactly one contract whether the analysis is mocked or real.
"""

import tempfile
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from pydantic import BaseModel

from .analysis import analyze, rescore
from .pose import extract_frames

app = FastAPI(title="basketball-analysis", version="0.1.0")

# The dev frontend calls from localhost:3000; the proxy route calls server-side.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict:
    return {"ok": True, "service": "basketball-analysis", "version": "0.1.0"}


MAX_BYTES = 200 * 1024 * 1024  # mirror the frontend's upload cap


@app.post("/analyze")
async def analyze_video(file: UploadFile = File(...)) -> dict:
    """Multipart video in → the analysis contract out (same JSON the
    frontend's mock serves, with real landmarks)."""
    data = await file.read()
    if len(data) == 0:
        raise HTTPException(400, "empty upload")
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "file exceeds 200 MB")

    suffix = Path(file.filename or "clip.mp4").suffix or ".mp4"
    with tempfile.NamedTemporaryFile(suffix=suffix) as tmp:
        tmp.write(data)
        tmp.flush()
        try:
            frames, duration, _fps = extract_frames(tmp.name)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc

    if not frames:
        raise HTTPException(422, "no decodable frames in the video")
    return analyze(frames, duration)


class RescoreRequest(BaseModel):
    frames: list[dict]
    duration: float
    phases: dict[str, float]  # {"jump": t, "release": t, "peak": t, "landing": t}


@app.post("/rescore")
def rescore_endpoint(req: RescoreRequest) -> dict:
    """The user dragged the phase markers into visual alignment with the
    skeleton — recompute metrics/scores/feedback at THEIR times, live."""
    try:
        return rescore(req.frames, req.duration, req.phases)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
