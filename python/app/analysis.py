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

    # --- phases, anchored on the shot apex ---
    # Long clips contain dribbling and setup before the actual shot; "first
    # load->lift found" latched onto those. The strongest signal of the real
    # shot is the WRIST APEX — the hands are never higher than at the
    # release. Anchor there, then read everything else in a window around it.
    def wrist_y(f: dict) -> float:
        lm = f["landmarks"]
        return min(lm[L_WRIST]["y"], lm[R_WRIST]["y"])

    def shoulder_y(f: dict) -> float:
        return _mid_y(f["landmarks"], L_SHOULDER, R_SHOULDER)

    wy = _smooth([wrist_y(f) for f in tracked], 3)
    apex_candidates = [i for i in range(len(tracked)) if wy[i] < shoulder_y(tracked[i]) - 0.02]
    pose_release_i = min(apex_candidates, key=lambda i: wy[i]) if apex_candidates else None
    shot_form_ok = pose_release_i is not None

    # Everything else lives within ±2 s of the apex — scale drift from the
    # player walking around earlier in the clip can't contaminate it.
    if pose_release_i is not None:
        w_lo = next(i for i in range(len(tracked)) if ts[i] >= ts[pose_release_i] - 2.0)
        w_hi = max(i for i in range(len(tracked)) if ts[i] <= ts[pose_release_i] + 2.0)
    else:
        w_lo, w_hi = 0, len(tracked) - 1

    # LIFT = start of the contiguous above-shoulder run that contains the
    # apex; LOAD = last both-hands-down frame in the 3 s before the lift.
    pose_lift_i = None
    pose_load_i = None
    if shot_form_ok:
        i = pose_release_i
        while i > 0 and wy[i - 1] < shoulder_y(tracked[i - 1]) - 0.02:
            i -= 1
        pose_lift_i = i

        def wrists_below(j: int) -> bool:
            lm = tracked[j]["landmarks"]
            s = shoulder_y(tracked[j])
            return lm[L_WRIST]["y"] > s + 0.05 and lm[R_WRIST]["y"] > s + 0.05

        back_lo = next((j for j in range(len(tracked)) if ts[j] >= ts[pose_lift_i] - 3.0), 0)
        pose_load_i = next((j for j in range(pose_lift_i, back_lo - 1, -1) if wrists_below(j)), None)
        if pose_load_i is None:
            shot_form_ok = False  # hands never came down before the set: not a textbook shot

    # Take-off / landing from the ankles, inside the shot window only.
    win_ankle = ankle_y[w_lo : w_hi + 1]
    floor_level = sorted(win_ankle)[int(len(win_ankle) * 0.8)]
    ankle_apex_rel = min(range(len(win_ankle)), key=lambda k: win_ankle[k])
    ankle_apex_i = w_lo + ankle_apex_rel
    lift_amt = floor_level - win_ankle[ankle_apex_rel]
    airborne = floor_level - lift_amt * 0.3

    win_hip = hip_y[w_lo : w_hi + 1]
    peak_i = w_lo + min(range(len(win_hip)), key=lambda k: win_hip[k])
    rise = sorted(win_hip)[int(len(win_hip) * 0.8)] - hip_y[peak_i]

    if lift_amt > 0.01:  # a real jump inside the shot window
        jump_i = w_lo
        for i in range(ankle_apex_i, w_lo - 1, -1):
            if ankle_y[i] >= airborne:
                jump_i = i
                break
        landing_i = w_hi
        for i in range(ankle_apex_i, w_hi + 1):
            if ankle_y[i] >= airborne:
                landing_i = i
                break
    else:  # set shot: fall back to the hip dip around the apex
        baseline = sorted(win_hip)[len(win_hip) // 2]
        jump_i = next((i for i in range(peak_i, w_lo - 1, -1) if hip_y[i] >= baseline - rise * 0.1), w_lo)
        landing_i = next((i for i in range(peak_i, w_hi + 1) if hip_y[i] >= baseline - rise * 0.1), w_hi)

    # Ball: confirmation + exact release, same roles as before but shot-local.
    def holds_ball(f: dict) -> bool:
        ball = f.get("ball")
        if not ball or not f["landmarks"]:
            return False
        lm = f["landmarks"]
        reach = ball["r"] * 3.5 + 0.06  # hands often half-occlude a held ball
        mid = {
            "x": (lm[L_WRIST]["x"] + lm[R_WRIST]["x"]) / 2,
            "y": (lm[L_WRIST]["y"] + lm[R_WRIST]["y"]) / 2,
        }
        for pt in (lm[L_WRIST], lm[R_WRIST], mid):  # two-hand hold sits between wrists
            if math.hypot(ball["x"] - pt["x"], ball["y"] - pt["y"]) < reach:
                return True
        return False

    held_flags = [holds_ball(f) for f in tracked]
    held_total = sum(held_flags)

    shot_release_i = None
    if shot_form_ok:
        lifted_held = [i for i in range(pose_lift_i, pose_release_i + 1) if held_flags[i]]
        if lifted_held:
            cand = min(lifted_held[-1] + 1, len(tracked) - 1)
            b = tracked[cand].get("ball")
            if b is None or b["y"] < shoulder_y(tracked[cand]):
                shot_release_i = cand

    if shot_form_ok:
        confirm_lo = max(0, (pose_load_i if pose_load_i is not None else w_lo) - 15)
        ball_confirmed = sum(1 for i in range(confirm_lo, pose_release_i + 1) if held_flags[i]) >= 2
    else:
        ball_confirmed = False

    release_i = shot_release_i if shot_release_i is not None else (pose_release_i if shot_form_ok else peak_i)
    release_i = max(release_i, jump_i) if release_i is not None else peak_i

    def phase(name: str, i: int) -> dict:
        return {"name": name, "t": round(ts[i], 2), "frame": i}

    phases = [
        phase("jump", jump_i),
        phase("release", release_i),
        phase("peak", peak_i),
        phase("landing", landing_i),
    ]

    def phase(name: str, i: int) -> dict:
        return {"name": name, "t": round(ts[i], 2), "frame": i}

    phases = [
        phase("jump", jump_i),
        phase("release", release_i),
        phase("peak", peak_i),
        phase("landing", landing_i),
    ]

    # --- scores: distance from the ideal band, never a black box ---
    # Scoring requires BOTH detections: a shot can't be judged if the ball was
    # never seen (wrong-colored ball, bad light, out of frame). Phases and
    # pose metrics still render — only the verdict is withheld.
    ball_frames = sum(1 for f in frames if f.get("ball"))

    def withhold(reasons: list[str]) -> dict:
        print(f"[trace] WITHHELD: {reasons[0]}", flush=True)
        return {
            "overall": 0,
            "scores": {"release": 0, "jump": 0, "balance": 0, "footwork": 0},
            "phases": phases,
            "metrics": [],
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

    return _verdict(frames, tracked, ts, hip_y, hip_x, m_per_unit,
                    w_lo, jump_i, release_i, peak_i, landing_i, rise, phases,
                    trace=dict(duration=duration,
                               pose_load_i=pose_load_i, pose_lift_i=pose_lift_i,
                               pose_release_i=pose_release_i, shot_release_i=shot_release_i,
                               held_total=held_total))


def _verdict(frames, tracked, ts, hip_y, hip_x, m_per_unit,
             w_lo, jump_i, release_i, peak_i, landing_i, rise, phases=None, trace=None):
    if phases is None:
        phases = [
            {"name": n, "t": round(ts[i], 2), "frame": i}
            for n, i in (("jump", jump_i), ("release", release_i), ("peak", peak_i), ("landing", landing_i))
        ]
    """Metrics + scores + feedback for GIVEN phase indices — shared by the
    automatic pipeline and /rescore (user-corrected markers)."""
    # --- metrics at those moments ---
    rl = tracked[release_i]["landmarks"]
    right_handed = rl[R_WRIST]["y"] <= rl[L_WRIST]["y"]
    sh, el, wr = (R_SHOULDER, R_ELBOW, R_WRIST) if right_handed else (L_SHOULDER, L_ELBOW, L_WRIST)

    elbow_at_release = _angle(rl[sh], rl[el], rl[wr])
    forearm_dx = rl[wr]["x"] - rl[el]["x"]
    forearm_dy = rl[el]["y"] - rl[wr]["y"]  # flip: positive = wrist above elbow
    release_angle = abs(math.degrees(math.atan2(forearm_dy, abs(forearm_dx) + 1e-6)))

    knee_window = tracked[w_lo : max(jump_i, w_lo + 1)]
    knee_bend = max(
        (180 - _angle(f["landmarks"][L_HIP], f["landmarks"][L_KNEE], f["landmarks"][L_ANKLE]))
        for f in knee_window
    ) if knee_window else 0.0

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

    def _t(i):
        return None if i is None else round(ts[i], 2)
    if trace is not None:
        print(
            "[trace] dur={:.1f}s tracked={}/{} held={} | pose load={} lift={} apex={} | ball_sep={} | "
            "final jump={} release={} peak={} landing={}".format(
                trace["duration"], len(tracked), len(frames), trace["held_total"],
                _t(trace["pose_load_i"]), _t(trace["pose_lift_i"]), _t(trace["pose_release_i"]),
                _t(trace["shot_release_i"]), _t(jump_i), _t(release_i), _t(peak_i), _t(landing_i),
            ),
            flush=True,
        )
    else:
        print(f"[trace] RESCORE jump={_t(jump_i)} release={_t(release_i)} peak={_t(peak_i)} landing={_t(landing_i)}", flush=True)

    return {
        "overall": overall,
        "scores": scores,
        "phases": phases,
        "metrics": metrics,
        "feedback": {"pros": pros, "improve": improve},
        "frames": frames,
    }


def rescore(frames: list[dict[str, Any]], duration: float, phase_times: dict[str, float]) -> dict[str, Any]:
    """User-corrected phase markers → fresh metrics/scores/feedback.

    The user has visually aligned jump/release/peak/landing against the
    skeleton overlay, so their times are TRUTH here: no form gates, no
    auto-detection — just honest computation at the given moments."""
    tracked = [f for f in frames if f.get("landmarks")]
    if len(tracked) < 5:
        raise ValueError("not enough tracked frames to rescore")
    ts = [f["t"] for f in tracked]
    hip_y = _smooth([_mid_y(f["landmarks"], L_HIP, R_HIP) for f in tracked])
    hip_x = _smooth([(f["landmarks"][L_HIP]["x"] + f["landmarks"][R_HIP]["x"]) / 2 for f in tracked])
    first = tracked[0]["landmarks"]
    body_norm = abs(_mid_y(first, L_ANKLE, R_ANKLE) - _mid_y(first, L_SHOULDER, R_SHOULDER))
    m_per_unit = (1.75 * 0.80) / body_norm if body_norm > 0.05 else 0.0

    def idx_at(t: float) -> int:
        return min(range(len(ts)), key=lambda i: abs(ts[i] - t))

    jump_i = idx_at(phase_times.get("jump", 0.0))
    release_i = idx_at(phase_times.get("release", phase_times.get("jump", 0.0)))
    peak_i = idx_at(phase_times.get("peak", phase_times.get("release", 0.0)))
    landing_i = idx_at(phase_times.get("landing", duration))
    w_lo = idx_at(max(0.0, ts[jump_i] - 2.0))
    win_hip = hip_y[w_lo : max(landing_i, w_lo + 1) + 1]
    rise = (sorted(win_hip)[int(len(win_hip) * 0.8)] - hip_y[peak_i]) if win_hip else 0.0

    return _verdict(frames, tracked, ts, hip_y, hip_x, m_per_unit,
                    w_lo, jump_i, release_i, peak_i, landing_i, max(0.0, rise))
