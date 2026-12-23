"""Landmarks → phases, metrics, scores, feedback (the Analysis Engine box).

Rule-based on purpose (README: "Rule-based before AI") — every number here is
explainable from geometry: phase times come from the hip trajectory, angles
from joint vectors, scores from ideal ranges. Coordinates are MediaPipe
normalized image space: x right, y DOWN (smaller y = higher).
"""

from __future__ import annotations

import math
from typing import Any

# MediaPipe Pose indices
L_SHOULDER, R_SHOULDER = 11, 12
L_ELBOW, R_ELBOW = 13, 14
L_WRIST, R_WRIST = 15, 16
L_HIP, R_HIP = 23, 24
L_KNEE, R_KNEE = 25, 26
L_ANKLE, R_ANKLE = 27, 28

PHASE_ORDER = ["jump", "release", "peak", "landing"]


def _mid_y(lm: list[dict], a: int, b: int) -> float:
    return (lm[a]["y"] + lm[b]["y"]) / 2.0


def _angle(a: dict, b: dict, c: dict) -> float:
    """Angle at b (degrees) between vectors b->a and b->c."""
    v1 = (a["x"] - b["x"], a["y"] - b["y"])
    v2 = (c["x"] - b["x"], c["y"] - b["y"])
    n1 = math.hypot(*v1)
    n2 = math.hypot(*v2)
    if n1 < 1e-6 or n2 < 1e-6:
        return 0.0
    cos = max(-1.0, min(1.0, (v1[0] * v2[0] + v1[1] * v2[1]) / (n1 * n2)))
    return math.degrees(math.acos(cos))


def _smooth(values: list[float], window: int = 5) -> list[float]:
    half = window // 2
    out = []
    for i in range(len(values)):
        lo, hi = max(0, i - half), min(len(values), i + half + 1)
        out.append(sum(values[lo:hi]) / (hi - lo))
    return out


def _clamp_score(value: float, ideal_min: float, ideal_max: float, tolerance: float) -> int:
    """100 inside the ideal band, falling linearly to 40 at the tolerance edge."""
    if ideal_min <= value <= ideal_max:
        return 100
    distance = (ideal_min - value) if value < ideal_min else (value - ideal_max)
    return int(max(40, 100 - (distance / tolerance) * 60))


def analyze(frames: list[dict[str, Any]], duration: float) -> dict[str, Any]:
    tracked = [f for f in frames if f["landmarks"]]

    # A clip with no (or barely any) person: answer honestly instead of
    # inventing a shot. Phases fall back to clip fractions so the timeline
    # still renders, and the feedback says what happened.
    if len(tracked) < 10:
        at = lambda f: round(f * duration, 2)  # noqa: E731
        return {
            "overall": 0,
            "scores": {"release": 0, "jump": 0, "balance": 0, "footwork": 0},
            "phases": [
                {"name": n, "t": at(f), "frame": int(f * len(frames))}
                for n, f in zip(PHASE_ORDER, (0.2, 0.45, 0.6, 0.85))
            ],
            "metrics": [],
            "feedback": {
                "pros": [],
                "improve": ["No person detected in the clip — film the full body, well lit, and try again"],
            },
            "frames": frames,
        }

    ts = [f["t"] for f in tracked]
    hip_y = _smooth([_mid_y(f["landmarks"], L_HIP, R_HIP) for f in tracked])
    ankle_y = _smooth([_mid_y(f["landmarks"], L_ANKLE, R_ANKLE) for f in tracked])
    hip_x = _smooth([(f["landmarks"][L_HIP]["x"] + f["landmarks"][R_HIP]["x"]) / 2 for f in tracked])

    # Body scale for converting normalized units to meters: shoulder-to-ankle
    # length in the image ≈ 0.80 of standing height; assume a 1.75 m athlete.
    first = tracked[0]["landmarks"]
    body_norm = abs(_mid_y(first, L_ANKLE, R_ANKLE) - _mid_y(first, L_SHOULDER, R_SHOULDER))
    m_per_unit = (1.75 * 0.80) / body_norm if body_norm > 0.05 else 0.0

    # --- phases from the hip trajectory ---
    baseline = sorted(hip_y[: max(3, len(hip_y) // 5)])[len(hip_y[: max(3, len(hip_y) // 5)]) // 2]
    peak_i = min(range(len(hip_y)), key=lambda i: hip_y[i])
    rise = baseline - hip_y[peak_i]  # how far the hips actually rose

    jump_i = 0
    for i in range(peak_i, -1, -1):  # walk back from the peak to the take-off
        if hip_y[i] >= baseline - rise * 0.1:
            jump_i = i
            break
    landing_i = len(hip_y) - 1
    for i in range(peak_i, len(hip_y)):
        if hip_y[i] >= baseline - rise * 0.1:
            landing_i = i
            break

    # Release = the shooting wrist's highest point up to just after the peak.
    def wrist_y(f: dict) -> float:
        lm = f["landmarks"]
        return min(lm[L_WRIST]["y"], lm[R_WRIST]["y"])

    search_end = min(len(tracked) - 1, landing_i)
    release_i = min(range(jump_i, search_end + 1), key=lambda i: wrist_y(tracked[i]), default=peak_i)

    def phase(name: str, i: int) -> dict:
        return {"name": name, "t": round(ts[i], 2), "frame": i}

    phases = [
        phase("jump", jump_i),
        phase("release", release_i),
        phase("peak", peak_i),
        phase("landing", landing_i),
    ]

    # --- metrics at those moments ---
    rl = tracked[release_i]["landmarks"]
    right_handed = rl[R_WRIST]["y"] <= rl[L_WRIST]["y"]
    sh, el, wr = (R_SHOULDER, R_ELBOW, R_WRIST) if right_handed else (L_SHOULDER, L_ELBOW, L_WRIST)

    elbow_at_release = _angle(rl[sh], rl[el], rl[wr])
    forearm_dx = rl[wr]["x"] - rl[el]["x"]
    forearm_dy = rl[el]["y"] - rl[wr]["y"]  # flip: positive = wrist above elbow
    release_angle = abs(math.degrees(math.atan2(forearm_dy, abs(forearm_dx) + 1e-6)))

    knee_bend = max(
        (180 - _angle(f["landmarks"][L_HIP], f["landmarks"][L_KNEE], f["landmarks"][L_ANKLE]))
        for f in tracked[: max(jump_i, 1)]
    ) if jump_i > 0 else 0.0

    jump_height_m = max(0.0, rise * m_per_unit)
    release_height_m = max(0.0, (1.0 - rl[wr]["y"]) * m_per_unit * 1.25)  # wrist height over the floor line
    hang_time = max(0.0, ts[landing_i] - ts[jump_i])
    drift = abs(hip_x[landing_i] - hip_x[jump_i])

    metrics = [
        {"key": "releaseAngle", "label": "Release angle", "value": round(release_angle), "unit": "°", "ideal": {"min": 45, "max": 60}},
        {"key": "elbowAngle", "label": "Elbow at release", "value": round(elbow_at_release), "unit": "°", "ideal": {"min": 150, "max": 180}},
        {"key": "jumpHeight", "label": "Jump height (est.)", "value": round(jump_height_m * 100), "unit": " cm"},
        {"key": "hangTime", "label": "Hang time", "value": round(hang_time, 2), "unit": " s"},
    ]
    if release_height_m > 0:
        metrics.insert(2, {"key": "releaseHeight", "label": "Release height (est.)", "value": round(release_height_m, 2), "unit": " m"})

    # --- scores: distance from the ideal band, never a black box ---
    scores = {
        "release": _clamp_score(release_angle, 45, 60, 30),
        "jump": _clamp_score(jump_height_m * 100, 25, 80, 40),
        "balance": _clamp_score(drift * 100, 0, 4, 10),  # lateral hip drift, % of frame width
        "footwork": _clamp_score(knee_bend, 25, 70, 35),
    }
    overall = round(sum(scores.values()) / len(scores))

    pros, improve = [], []
    (pros if scores["release"] >= 85 else improve).append(
        "Clean release angle" if scores["release"] >= 85 else f"Release angle {round(release_angle)}° — aim for 45–60°"
    )
    (pros if scores["footwork"] >= 85 else improve).append(
        "Good knee bend loading the jump" if scores["footwork"] >= 85 else "Bend the knees more before take-off"
    )
    (pros if scores["balance"] >= 85 else improve).append(
        "Balanced landing" if scores["balance"] >= 85 else "Drifting sideways in the air — land where you took off"
    )
    if elbow_at_release < 150:
        improve.append("Extend the elbow fully at release")

    return {
        "overall": overall,
        "scores": scores,
        "phases": phases,
        "metrics": metrics,
        "feedback": {"pros": pros, "improve": improve},
        "frames": frames,
    }
