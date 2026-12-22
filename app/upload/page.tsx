"use client";

import { useEffect, useRef, useState } from "react";
import { VideoPlayer } from "@/components/VideoPlayer";
import { Timeline } from "@/components/Timeline";
import { ShotScore } from "@/components/ShotScore";
import { MetricsCard } from "@/components/MetricsCard";
import { FeedbackPanel } from "@/components/FeedbackPanel";
import { PoseOverlay } from "@/components/PoseOverlay";
import type { AnalysisResponse } from "@/app/api/analyze/route";

type Status = "idle" | "analyzing" | "done" | "error";

export default function UploadPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<File | null>(null);
  const [src, setSrc] = useState("");
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [status, setStatus] = useState<Status>("idle");
  const [analysis, setAnalysis] = useState<AnalysisResponse | null>(null);

  // Track the playhead only while a clip is loaded, in sync with the video's
  // own frames (requestVideoFrameCallback) instead of a free-running rAF loop
  // that re-rendered the page 60×/s even with no video on screen.
  useEffect(() => {
    const video = videoRef.current;
    if (!src || !video) return;
    let handle = 0;
    let cancelled = false;
    const useRVFC = "requestVideoFrameCallback" in video;
    const tick = () => {
      if (cancelled) return;
      setCurrentTime(video.currentTime);
      handle = useRVFC
        ? video.requestVideoFrameCallback(tick)
        : requestAnimationFrame(tick);
    };
    tick();
    return () => {
      cancelled = true;
      if (useRVFC) video.cancelVideoFrameCallback(handle);
      else cancelAnimationFrame(handle);
    };
  }, [src]);

  // The real data path: once the clip's duration is known, send the file to
  // /api/analyze and render whatever the contract returns. No local fakes.
  async function analyze(file: File, clipDuration: number) {
    setStatus("analyzing");
    setAnalysis(null);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("duration", String(clipDuration));
      const res = await fetch("/api/analyze", { method: "POST", body: form });
      if (!res.ok) throw new Error(`analyze failed: ${res.status}`);
      setAnalysis((await res.json()) as AnalysisResponse);
      setStatus("done");
    } catch {
      setStatus("error");
    }
  }

  function onFile(f: File) {
    fileRef.current = f;
    setStatus("idle");
    setAnalysis(null);
    setSrc((prev) => {
      if (prev) URL.revokeObjectURL(prev); // release the previous clip's blob URL
      return URL.createObjectURL(f);
    });
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-semibold">Upload</h1>
      <input
        type="file"
        accept="video/mp4,video/quicktime,video/webm"
        className="mt-4 block"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
        }}
      />
      {src && (
        <div className="mt-6 space-y-6">
          <div className="relative">
            <VideoPlayer
              src={src}
              ref={videoRef}
              onLoadedMetadata={(d) => {
                setDuration(d);
                if (fileRef.current) void analyze(fileRef.current, d);
              }}
              className="w-full rounded-lg bg-black"
            />
            {analysis && (
              <PoseOverlay
                frameData={analysis.frames}
                currentTime={currentTime}
                width={640}
                height={360}
              />
            )}
          </div>

          {status === "analyzing" && (
            <p className="animate-pulse text-center text-zinc-500">Analyzing…</p>
          )}
          {status === "error" && (
            <p className="text-center text-red-600">
              Analysis failed.{" "}
              <button
                className="underline"
                onClick={() => fileRef.current && void analyze(fileRef.current, duration)}
              >
                Try again
              </button>
            </p>
          )}

          {analysis && status === "done" && (
            <>
              <Timeline
                phases={analysis.phases}
                duration={duration}
                currentTime={currentTime}
                onSeek={(t) => {
                  if (videoRef.current) videoRef.current.currentTime = t;
                }}
              />
              <div className="flex flex-wrap justify-center gap-6">
                <ShotScore label="Overall" score={analysis.overall} />
                <ShotScore label="Release" score={analysis.scores.release} />
                <ShotScore label="Jump" score={analysis.scores.jump} />
                <ShotScore label="Balance" score={analysis.scores.balance} />
                <ShotScore label="Footwork" score={analysis.scores.footwork} />
              </div>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {analysis.metrics.map((m) => (
                  <MetricsCard key={m.key} metric={m} />
                ))}
              </div>
              <FeedbackPanel feedback={analysis.feedback} />
            </>
          )}
        </div>
      )}
    </main>
  );
}
