"use client";

import { useEffect, useRef, useState } from "react";
import { VideoPlayer } from "@/components/VideoPlayer";
import { Timeline } from "@/components/Timeline";
import { ShotScore } from "@/components/ShotScore";
import { MetricsCard } from "@/components/MetricsCard";
import { FeedbackPanel } from "@/components/FeedbackPanel";
import { PoseOverlay } from "@/components/PoseOverlay";
import Link from "next/link";
import type { AnalysisResponse } from "@/app/api/analyze/route";
import { saveSession } from "@/lib/analysis-store";
import type { Feedback, Metric, Phase, PhaseName, Scores } from "@/lib/types";

type Status = "idle" | "analyzing" | "done" | "error";

export default function UploadPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<File | null>(null);
  const [src, setSrc] = useState("");
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [status, setStatus] = useState<Status>("idle");
  const [analysis, setAnalysis] = useState<AnalysisResponse | null>(null);
  // The live verdict: starts as the AI's answer, replaced when the user drags
  // a phase marker into alignment and the backend re-scores at their times.
  const [phases, setPhases] = useState<Phase[]>([]);
  const [verdict, setVerdict] = useState<{
    overall: number; scores: Scores; metrics: Metric[]; feedback: Feedback;
  } | null>(null);
  const [rescoreNote, setRescoreNote] = useState("");
  const [saved, setSaved] = useState(false);
  const [markersDirty, setMarkersDirty] = useState(false);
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
      setPhases(body.phases); // seed the draggable markers with the AI's times
      setVerdict({ overall: body.overall, scores: body.scores, metrics: body.metrics, feedback: body.feedback });
      setRescoreNote("");
      setSaved(false); // a fresh analysis is unsaved until the user says so
      setMarkersDirty(false);
      setStatus("done");
    } catch {
      setStatus("error");
    }
  }

  // Drag a marker: update locally at once, re-score on the backend after the
  // hand settles (400 ms) — the user's corrected times are the truth.
  function onPhaseChange(name: PhaseName, t: number) {
    setSaved(false);
    setMarkersDirty(true); // adjusted but not yet applied
    setPhases((prev) => prev.map((p) => (p.name === name ? { ...p, t: Math.round(t * 100) / 100 } : p)));
  }

  // "Save & re-analyze": the user has finished placing the markers — run the
  // verdict at exactly these times. Explicit, not fired mid-drag.
  async function rescoreAtMarkers() {
    if (!analysis) return;
    setRescoreNote("Re-analyzing at your markers…");
    try {
      const times = Object.fromEntries(phases.map((p) => [p.name, p.t]));
      const res = await fetch("/api/rescore", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ frames: analysis.frames, duration, phases: times }),
      });
      if (res.status === 501) {
        setRescoreNote("Re-analysis at markers needs the Python backend (BACKEND_URL)");
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      const v = await res.json();
      setVerdict({ overall: v.overall, scores: v.scores, metrics: v.metrics, feedback: v.feedback });
      setMarkersDirty(false);
      setRescoreNote("Re-analyzed at your corrected timing ✓");
    } catch {
      setRescoreNote("Re-analysis failed — markers kept, scores unchanged");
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

          <div className="flex items-center justify-center gap-3">
            <button
              onClick={() => fileRef.current && duration > 0 && void analyze(fileRef.current, duration)}
              disabled={status === "analyzing" || duration === 0}
              className="rounded-full bg-blue-600 px-6 py-2 font-medium text-white transition hover:bg-blue-700 disabled:opacity-40"
            >
              {status === "analyzing" ? "Analyzing…" : analysis ? "Re-analyze" : "Analyze"}
            </button>
            {analysis && status === "done" && markersDirty && (
              <button
                onClick={() => void rescoreAtMarkers()}
                className="rounded-full bg-emerald-600 px-6 py-2 font-medium text-white transition hover:bg-emerald-700"
              >
                Re-analyze at markers
              </button>
            )}
            {analysis && status === "done" && (
              <button
                onClick={() => {
                  const v = verdict ?? analysis;
                  saveSession({
                    fileName: fileRef.current?.name ?? "clip",
                    duration,
                    overall: v.overall,
                    scores: v.scores,
                    phases, // the corrected marker times, not the AI's first guess
                    metrics: v.metrics,
                    feedback: v.feedback,
                  });
                  setSaved(true);
                }}
                disabled={saved}
                className="rounded-full border border-zinc-300 px-6 py-2 font-medium transition hover:border-zinc-400 disabled:opacity-50 dark:border-zinc-700"
              >
                {saved ? "Saved to History ✓" : "Save to History"}
              </button>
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

          {analysis && status === "done" && (verdict ?? analysis).overall === 0 && (verdict ?? analysis).feedback.improve.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
              <p className="font-medium">Scores withheld:</p>
              <ul className="mt-1 list-disc pl-5">
                {(verdict ?? analysis).feedback.improve.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
              <p className="mt-2">
                If the timing markers below look right (drag them until the skeleton matches), you can override:
              </p>
              <button
                onClick={() => void rescoreAtMarkers()}
                className="mt-2 rounded-full bg-amber-600 px-4 py-1.5 font-medium text-white transition hover:bg-amber-700"
              >
                Score at my markers
              </button>
            </div>
          )}

          {analysis && status === "done" && (
            <>
              <Timeline
                phases={phases}
                duration={duration}
                currentTime={currentTime}
                onSeek={(t) => {
                  if (videoRef.current) videoRef.current.currentTime = t;
                }}
                onPhaseChange={onPhaseChange}
              />
              <p className="-mt-3 text-center text-xs text-zinc-400">
                Drag a marker until the skeleton matches the moment, then press “Re-analyze at markers”
                {rescoreNote && <span className="block text-zinc-500">{rescoreNote}</span>}
              </p>
              <div className="flex flex-wrap justify-center gap-6">
                <ShotScore label="Overall" score={(verdict ?? analysis).overall} />
                <ShotScore label="Release" score={(verdict ?? analysis).scores.release} />
                <ShotScore label="Jump" score={(verdict ?? analysis).scores.jump} />
                <ShotScore label="Balance" score={(verdict ?? analysis).scores.balance} />
                <ShotScore label="Footwork" score={(verdict ?? analysis).scores.footwork} />
              </div>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {(verdict ?? analysis).metrics.map((m) => (
                  <MetricsCard key={m.key} metric={m} />
                ))}
              </div>
              <FeedbackPanel feedback={(verdict ?? analysis).feedback} />
              {saved && (
                <p className="text-center text-sm text-zinc-500">
                  Saved — see{" "}
                  <Link href="/history" className="underline hover:text-zinc-700 dark:hover:text-zinc-300">
                    History
                  </Link>
                </p>
              )}
            </>
          )}
        </div>
      )}
    </main>
  );
}
