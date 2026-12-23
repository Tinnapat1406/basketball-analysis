"""Video → per-frame pose landmarks (the MediaPipe box in the README diagram).

Produces the exact shape the frontend's FrameData expects: one entry per
sampled frame with t (seconds) and 33 normalized landmarks (x, y, z, v) —
or landmarks=None on frames where no person is found. Ball detection is a
separate future box (YOLO); frames carry ball=None until then.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import cv2
import mediapipe as mp
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision

from .ball import detect_ball

MODEL_PATH = Path(__file__).resolve().parent.parent / "models" / "pose_landmarker_full.task"

# Analysis doesn't need every frame of a 60 fps phone clip: ~30 samples/second
# keeps phase timing sharp while bounding work; MAX_FRAMES bounds a long upload
# (we analyze the first ~20 s rather than letting one request hog the worker).
TARGET_FPS = 30.0
MAX_FRAMES = 600


def _make_landmarker() -> vision.PoseLandmarker:
    options = vision.PoseLandmarkerOptions(
        base_options=mp_python.BaseOptions(model_asset_path=str(MODEL_PATH)),
        running_mode=vision.RunningMode.VIDEO,
    )
    return vision.PoseLandmarker.create_from_options(options)


def extract_frames(video_path: str) -> tuple[list[dict[str, Any]], float, float]:
    """Run pose detection over the clip.

    Returns (frames, duration_s, fps_used) where frames is a list of
    {"t": float, "landmarks": [{x,y,z,v} x33] | None, "ball": None}.
    """
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        raise ValueError("could not open the video")

    src_fps = cap.get(cv2.CAP_PROP_FPS) or TARGET_FPS
    if src_fps <= 0 or src_fps > 240:
        src_fps = TARGET_FPS
    frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    duration = frame_count / src_fps if frame_count > 0 else 0.0

    # Sample every Nth source frame to land near TARGET_FPS.
    step = max(1, round(src_fps / TARGET_FPS))
    fps_used = src_fps / step

    landmarker = _make_landmarker()
    frames: list[dict[str, Any]] = []
    index = 0
    try:
        while len(frames) < MAX_FRAMES:
            ok, bgr = cap.read()
            if not ok:
                break
            if index % step != 0:
                index += 1
                continue
            t = index / src_fps
            rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
            image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
            # VIDEO mode wants strictly increasing integer timestamps (ms).
            result = landmarker.detect_for_video(image, int(t * 1000))
            if result.pose_landmarks:
                person = result.pose_landmarks[0]  # single-athlete assumption
                landmarks = [
                    {"x": lm.x, "y": lm.y, "z": lm.z, "v": lm.visibility if lm.visibility is not None else 1.0}
                    for lm in person
                ]
            else:
                landmarks = None
            frames.append({"t": round(t, 4), "landmarks": landmarks, "ball": detect_ball(bgr)})
            index += 1
    finally:
        cap.release()
        landmarker.close()

    if duration == 0.0 and frames:
        duration = frames[-1]["t"]
    return frames, duration, fps_used
