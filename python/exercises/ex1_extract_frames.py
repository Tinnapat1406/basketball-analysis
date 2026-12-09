"""Exercise 1 — OpenCV: video -> frames (the "Video Processing" box).

YOUR TASK: fill in every TODO. Run it with:

    cd python
    .venv/bin/python exercises/ex1_extract_frames.py samples/shot.mp4

DONE WHEN: out/ex1/ contains JPEGs and, flipping through them,
you can see your shot step by step.

Things to look up (don't copy code, read the docs for these 4 names):
  - cv2.VideoCapture(path)
  - cap.get(cv2.CAP_PROP_FPS) and cv2.CAP_PROP_FRAME_COUNT
  - cap.read()   -> returns (ok: bool, frame: numpy array, BGR order!)
  - cv2.imwrite(path, frame)
"""

import sys
from pathlib import Path

import cv2

OUT_DIR = Path(__file__).resolve().parent.parent / "out" / "ex1"
SAVE_EVERY = 10  # save every 10th frame


def main(video_path: str) -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    # TODO 1: open the video with cv2.VideoCapture.
    #         If it fails to open (cap.isOpened() is False), print an error and exit.

    # TODO 2: read FPS and total frame count from the capture and print them, e.g.
    #         "30.0 fps, 127 frames, 4.2 s"
    #         (duration = frame count / fps)

    # TODO 3: loop over cap.read() until it returns ok=False.
    #         Keep a frame counter i. For every SAVE_EVERY-th frame,
    #         save it as out/ex1/frame_0000.jpg, frame_0010.jpg, ...
    #         Hint: f"frame_{i:04d}.jpg"

    # TODO 4: release the capture and print how many images you saved.
    raise NotImplementedError("fill in the TODOs")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print("usage: ex1_extract_frames.py <video>")
        sys.exit(1)
    main(sys.argv[1])
