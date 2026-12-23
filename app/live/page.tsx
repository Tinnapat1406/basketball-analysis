"use client";

// Live webcam mode, step 1 of the README flow (Open Camera → Detect Person →
// Detect Ball → Live Feedback): the camera opens and previews mirrored, like
// a practice mirror. Pose/ball detection arrives with the Python backend —
// the status line is honest about that instead of pretending.

import { useEffect, useRef, useState } from "react";

type CamState = "starting" | "ready" | "denied" | "error";

export default function LivePage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<CamState>("starting");

  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 1280, height: 720, facingMode: "user" },
        });
        if (cancelled || !videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setState("ready");
      } catch (err) {
        setState(err instanceof DOMException && err.name === "NotAllowedError" ? "denied" : "error");
      }
    })();
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-2xl font-semibold">Live</h1>

      <div className="relative mt-6 overflow-hidden rounded-xl bg-black">
        <video ref={videoRef} playsInline muted className="aspect-video w-full -scale-x-100" />
        {state !== "ready" && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/70 px-6 text-center text-zinc-200">
            {state === "starting" && <span className="animate-pulse">Starting camera…</span>}
            {state === "denied" && <span>Camera access denied — allow it in the browser and reload.</span>}
            {state === "error" && <span>Could not start the camera.</span>}
          </div>
        )}
      </div>

      <p className="mt-3 text-sm text-zinc-500">
        {state === "ready"
          ? "Camera is live (mirrored). Pose and ball detection run on the analysis backend — live feedback lands here once it's wired up."
          : "The live view mirrors your webcam like a practice mirror."}
      </p>
    </main>
  );
}
