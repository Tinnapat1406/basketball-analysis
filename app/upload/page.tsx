"use client";

import { useEffect, useRef, useState } from "react";
import { VideoPlayer } from "@/components/VideoPlayer";
import { Timeline } from "@/components/Timeline";
import { ShotScore } from "@/components/ShotScore";
import { MetricsCard } from "@/components/MetricsCard";
import { FeedbackPanel } from "@/components/FeedbackPanel";
import { PoseOverlay } from "@/components/PoseOverlay";
import type { AnalysisResponse } from "@/app/api/analyze/route";
import { saveSession } from "@/lib/analysis-store";
import Link from "next/link";

type Status = "idle" | "analyzing" | "done" | "error";

export default function UploadPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<File | null>(null);
  const [src, setSrc] = useState("");
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [status, setStatus] = useState<Status>("idle");
  const [analysis, setAnalysis] = useState<AnalysisResponse | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [fileError, setFileError] = useState("");
  const [dims, setDims] = useState({ w: 0, h: 0 });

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
      const body = (await res.json()) as AnalysisResponse;
      setAnalysis(body);
      setStatus("done");
      // Every finished analysis lands in History (frames stay out of storage)
      saveSession({
        fileName: file.name,
        duration: clipDuration,
        overall: body.overall,
        scores: body.scores,
        phases: body.phases,
        metrics: body.metrics,
        feedback: body.feedback,
      });
    } catch {
      setStatus("error");
    }
  }

  const ACCEPTED = ["video/mp4", "video/quicktime", "video/webm"];
  const MAX_MB = 200;

  function onFile(f: File) {
    if (!ACCEPTED.includes(f.type)) {
      setFileError(`"${f.name}" is not a supported video — use .mp4, .mov or .webm`);
      return;
    }
    if (f.size > MAX_MB * 1024 * 1024) {
      setFileError(`"${f.name}" is ${(f.size / 1024 / 1024).toFixed(0)} MB — the limit is ${MAX_MB} MB`);
      return;
    }
    setFileError("");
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
      <label
        className={`mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition ${
          dragOver
            ? "border-blue-500 bg-blue-50 dark:bg-blue-950/30"
            : "border-zinc-300 hover:border-zinc-400 dark:border-zinc-700"
        }`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) onFile(f);
        }}
      >
        <span className="font-medium">Drag a clip here, or click to choose</span>
        <span className="mt-1 text-sm text-zinc-500">.mp4 · .mov · .webm — up to {MAX_MB} MB</span>
        <input
          type="file"
          accept="video/mp4,video/quicktime,video/webm"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onFile(f);
            e.target.value = ""; // allow re-choosing the same file
          }}
        />
      </label>
      {fileError && <p className="mt-2 text-sm text-red-600">{fileError}</p>}
      {src && (
        <div className="mt-6 space-y-6">
          <div className="relative">
            <VideoPlayer
              src={src}
              ref={videoRef}
              onLoadedMetadata={(d) => {
                setDuration(d);
                if (fileRef.current) void analyze(fileRef.current, d);
                const v = videoRef.current;
                if (v) setDims({ w: v.videoWidth, h: v.videoHeight });
              }}
              className="w-full rounded-lg bg-black"
            />
            {analysis && dims.w > 0 && (
              <PoseOverlay
                frameData={analysis.frames}
                currentTime={currentTime}
                width={dims.w}
                height={dims.h}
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
              <p className="text-center text-sm text-zinc-500">
                Saved to{" "}
                <Link href="/history" className="underline hover:text-zinc-700 dark:hover:text-zinc-300">
                  History
                </Link>
              </p>
            </>
          )}
        </div>
      )}
    </main>
  );
}
