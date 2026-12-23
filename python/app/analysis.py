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


def _filter_ball_track(frames: list[dict[str, Any]]) -> None:
    """Drop ball detections that teleport. A detection is trusted when it sits
    near the previously trusted one (balls move smoothly at 30 fps); after a
    gap, it must agree with the NEXT frame's detection to re-seed the track.
    Single-frame jersey/floor false positives die here, in place."""
    MAX_STEP = 0.12  # normalized units per sampled frame
    last = None
    for i, f in enumerate(frames):
        ball = f.get("ball")
        if not ball:
            continue
        if last is not None and math.hypot(ball["x"] - last["x"], ball["y"] - last["y"]) < MAX_STEP:
            last = ball
            continue
        nxt = next((g.get("ball") for g in frames[i + 1 : i + 3] if g.get("ball")), None)
        if nxt and math.hypot(ball["x"] - nxt["x"], ball["y"] - nxt["y"]) < MAX_STEP:
            last = ball  # two agreeing frames: a real (re)appearance
        else:
            f["ball"] = None  # lone jumper: not a ball
    return None


def analyze(frames: list[dict[str, Any]], duration: float) -> dict[str, Any]:
    _filter_ball_track(frames)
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

    # --- phases ---
    # Take-off and landing come from the ANKLES, not the hips: hips start
    # rising while the feet are still planted (the crouch extending), so
    # hip-based timing marked "jump" too early and "landing" too late. Feet
    # off the floor is the physical definition of airborne.
    floor_level = sorted(ankle_y)[int(len(ankle_y) * 0.8)]  # robust "standing" ankle line
    ankle_apex_i = min(range(len(ankle_y)), key=lambda i: ankle_y[i])
    lift = floor_level - ankle_y[ankle_apex_i]
    airborne = floor_level - lift * 0.3  # ankles clearly off the floor line

    peak_i = min(range(len(hip_y)), key=lambda i: hip_y[i])  # body apex stays hip-based
    rise = (sorted(hip_y)[int(len(hip_y) * 0.8)]) - hip_y[peak_i]

    if lift > 0.01:  # a real jump: feet visibly left the floor
        jump_i = 0
        for i in range(ankle_apex_i, -1, -1):  # last planted frame before flight
            if ankle_y[i] >= airborne:
                jump_i = i
                break
        landing_i = len(ankle_y) - 1
        for i in range(ankle_apex_i, len(ankle_y)):  # first planted frame after flight
            if ankle_y[i] >= airborne:
                landing_i = i
                break
    else:  # set shot / barely-off-the-floor: fall back to the hip trajectory
        baseline = sorted(hip_y[: max(3, len(hip_y) // 5)])[len(hip_y[: max(3, len(hip_y) // 5)]) // 2]
        jump_i = next((i for i in range(peak_i, -1, -1) if hip_y[i] >= baseline - rise * 0.1), 0)
        landing_i = next((i for i in range(peak_i, len(hip_y)) if hip_y[i] >= baseline - rise * 0.1), len(hip_y) - 1)

    # Release = the shooting wrist's apex while it is actually a shot: wrist
    # above the shoulders (filters dribbles/wind-up), searched from just
    # before take-off to a touch past the body apex — a real release happens
    # around the apex, never on the way down to the landing.
    def wrist_y(f: dict) -> float:
        lm = f["landmarks"]
        return min(lm[L_WRIST]["y"], lm[R_WRIST]["y"])

    def shoulder_y(f: dict) -> float:
        return _mid_y(f["landmarks"], L_SHOULDER, R_SHOULDER)

    # "Holding the ball" = the detected ball sits within a hand's reach of a
    # wrist. This both verifies the person is actually the SHOOTER (ball and
    # skeleton together in shooting form) and pins the true release: the
    # first frame where the held ball separates from the hand.
    def holds_ball(f: dict) -> bool:
        ball = f.get("ball")
        if not ball or not f["landmarks"]:
            return False
        lm = f["landmarks"]
        reach = ball["r"] * 3 + 0.04  # ball radius plus a hand's width, normalized
        for w in (L_WRIST, R_WRIST):
            if math.hypot(ball["x"] - lm[w]["x"], ball["y"] - lm[w]["y"]) < reach:
                return True
        return False

    held_flags = [holds_ball(f) for f in tracked]
    held_total = sum(held_flags)

    # POSE-FIRST textbook grammar (user rule, revised for occlusion and odd
    # camera angles: the ball often hides behind the body, but MediaPipe sees
    # the PERSON from any angle). The sequence is read from the wrists:
    #   LOAD    — both hands clearly below the shoulders (the dip)
    #   LIFT    — the shooting wrist rises above the shoulders (set point)
    #   RELEASE — the wrist reaches its apex after the lift, still high.
    # The ball then only CONFIRMS (held near a hand at any moment up to the
    # release — even just during the load) and, when its track is dense,
    # refines the exact release frame. A pass never lifts; a dribble never
    # sets — both still fail, purely on pose.
    def wrists_below(i: int) -> bool:
        lm = tracked[i]["landmarks"]
        s = shoulder_y(tracked[i])
        return lm[L_WRIST]["y"] > s + 0.05 and lm[R_WRIST]["y"] > s + 0.05

    def wrist_above(i: int) -> bool:
        return wrist_y(tracked[i]) < shoulder_y(tracked[i]) - 0.02

    pose_load_i = next((i for i in range(len(tracked)) if wrists_below(i)), None)
    pose_lift_i = None
    if pose_load_i is not None:
        pose_lift_i = next((i for i in range(pose_load_i + 1, len(tracked)) if wrist_above(i)), None)

    pose_release_i = None
    if pose_lift_i is not None:
        seg_end = min(len(tracked) - 1, max(peak_i + 10, pose_lift_i + 1), landing_i if landing_i > pose_lift_i else len(tracked) - 1)
        seg = range(pose_lift_i, seg_end + 1)
        pose_release_i = min(seg, key=lambda i: wrist_y(tracked[i]))
    shot_form_ok = pose_release_i is not None

    # Ball refinement: if the ball track is dense around the set point, the
    # frame where the held ball separates is the exact release.
    shot_release_i = None
    if shot_form_ok:
        lifted_held = [i for i in range(pose_lift_i, pose_release_i + 1) if held_flags[i]]
        if lifted_held:
            cand = min(lifted_held[-1] + 1, len(tracked) - 1)
            b = tracked[cand].get("ball")
            if b is None or b["y"] < shoulder_y(tracked[cand]):
                shot_release_i = cand

    # Ball confirmation: held near a hand at least twice, any time from just
    # before the load through the release (occlusion at release is fine).
    confirm_lo = max(0, (pose_load_i or 0) - 15)
    confirm_hi = pose_release_i if pose_release_i is not None else len(tracked) - 1
    ball_confirmed = sum(1 for i in range(confirm_lo, confirm_hi + 1) if held_flags[i]) >= 2

    lo = max(0, jump_i - 3)
    hi = min(len(tracked) - 1, max(peak_i + 8, jump_i + 1), landing_i)
    window = range(lo, hi + 1)
    if shot_release_i is not None:
        # Ball-confirmed release: the ball left the hands after the set point.
        release_i = shot_release_i
    elif shot_form_ok:
        # Ball occluded around the release: the pose apex is the release.
        release_i = pose_release_i
    else:
        # Ball tracking too sparse here: fall back to the wrist apex.
        overhead = [i for i in window if wrist_y(tracked[i]) < shoulder_y(tracked[i])]
        release_i = min(overhead or window, key=lambda i: wrist_y(tracked[i]))
    release_i = max(release_i, jump_i)  # never before the take-off frame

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
    # Scoring requires BOTH detections: a shot can't be judged if the ball was
    # never seen (wrong-colored ball, bad light, out of frame). Phases and
    # pose metrics still render — only the verdict is withheld.
    ball_frames = sum(1 for f in frames if f.get("ball"))

    def withhold(reasons: list[str]) -> dict:
        return {
            "overall": 0,
            "scores": {"release": 0, "jump": 0, "balance": 0, "footwork": 0},
            "phases": phases,
            "metrics": metrics,
            "feedback": {"pros": [], "improve": reasons},
            "frames": frames,
        }

    if ball_frames < max(5, int(len(frames) * 0.03)):
        return withhold([
            "Ball not detected — scoring needs both the player and the ball visible",
            "Use a standard orange ball, good light, and keep it in frame through the shot",
        ])
    if not shot_form_ok:
        return withhold([
            "No textbook shooting form found — the pose never did load → lift → release",
            "The hands must start below the shoulders, set above them, and snap through the release",
        ])
    if not ball_confirmed:
        return withhold([
            "Shooting form found, but the ball was never in the player's hands before the release",
            "The ball may be mis-detected — orange ball and decent light help; occlusion at the release itself is fine",
        ])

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
