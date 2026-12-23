"""Ball detection v1 — classic OpenCV, no ML (README roadmap: "OpenCV
color/Hough on an orange ball"). Finds the biggest round orange blob per
frame and returns it in the frontend's normalized shape {x, y, r} (r is a
fraction of frame WIDTH — the overlay draws r * width). Returns None when
nothing ball-like is visible; YOLO replaces this box later for robustness.
"""

from __future__ import annotations

import cv2
import numpy as np

# Basketball orange in HSV (OpenCV hue 0–180). Two bands cover lighting drift
# toward red; saturation/value floors drop skin and wooden floors, which are
# far less saturated than a ball.
LOWER_1 = np.array([2, 110, 90])
UPPER_1 = np.array([14, 255, 255])
LOWER_2 = np.array([14, 130, 110])
UPPER_2 = np.array([22, 255, 255])

MIN_R_FRAC = 0.008   # tinier than this is noise (ball ~1% of width when far)
MAX_R_FRAC = 0.12    # bigger than this is a jersey/background wash
MIN_CIRCULARITY = 0.55


def detect_ball(bgr: np.ndarray) -> dict | None:
    h, w = bgr.shape[:2]
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    mask = cv2.inRange(hsv, LOWER_1, UPPER_1) | cv2.inRange(hsv, LOWER_2, UPPER_2)

    kernel = np.ones((5, 5), np.uint8)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel)

    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    best: tuple[float, float, float] | None = None  # (cx, cy, radius) in px
    best_area = 0.0
    for c in contours:
        area = cv2.contourArea(c)
        if area < 30:
            continue
        perimeter = cv2.arcLength(c, True)
        if perimeter <= 0:
            continue
        circularity = 4 * np.pi * area / (perimeter * perimeter)
        if circularity < MIN_CIRCULARITY:
            continue
        (cx, cy), radius = cv2.minEnclosingCircle(c)
        r_frac = radius / w
        if not (MIN_R_FRAC <= r_frac <= MAX_R_FRAC):
            continue
        if area > best_area:
            best_area = area
            best = (cx, cy, radius)

    if best is None:
        return None
    cx, cy, radius = best
    return {"x": round(cx / w, 4), "y": round(cy / h, 4), "r": round(radius / w, 4)}
