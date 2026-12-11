"use client";

import { useEffect, useRef, useState } from "react";
import { VideoPlayer } from "@/components/VideoPlayer";
import { Timeline } from "@/components/Timeline";
import { ShotScore } from "@/components/ShotScore";
import { MetricsCard } from "@/components/MetricsCard";
import { FeedbackPanel } from "@/components/FeedbackPanel";
import type { Feedback, Metric, Phase, Scores } from "@/lib/types";

// Placeholder data until the FastAPI backend returns the real analysis JSON.
const FAKE_PHASES: Phase[] = [
  { name: "jump", t: 0.5, frame: 15 },
  { name: "release", t: 1.0, frame: 30 },
  { name: "peak", t: 1.5, frame: 45 },
  { name: "landing", t: 2.0, frame: 60 },
];

const FAKE_SCORES: Scores = { release: 95, jump: 89, balance: 91, footwork: 92 };

const FAKE_METRICS: Metric[] = [
  { key: "releaseAngle", label: "Release angle", value: 53, unit: "°", ideal: { min: 50, max: 55 } },
  { key: "jumpHeight", label: "Jump height", value: 43, unit: " cm" },
  { key: "releaseHeight", label: "Release height", value: 2.71, unit: " m" },
  { key: "hangTime", label: "Hang time", value: 0.52, unit: " s" },
];

const FAKE_FEEDBACK: Feedback = {
  pros: ["Great balance", "High release"],
  improve: ["Bend knees earlier", "Don't drift left"],
};

export default function UploadPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [src, setSrc] = useState("");
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);

  useEffect(() => {
    let raf: number;
    const tick = () => {
      if (videoRef.current) setCurrentTime(videoRef.current.currentTime);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-semibold">Upload</h1>
      <input
        type="file"
        accept="video/mp4,video/quicktime,video/webm"
        className="mt-4 block"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          setSrc((prev) => {
            if (prev) URL.revokeObjectURL(prev); // release the previous clip's blob URL
            return URL.createObjectURL(f);
          });
        }}
      />
      {src && (
        <div className="mt-6 space-y-6">
          <VideoPlayer src={src} ref={videoRef} onLoadedMetadata={setDuration} className="w-full rounded-lg bg-black" />
          <Timeline
            phases={FAKE_PHASES}
            duration={duration}
            currentTime={currentTime}
            onSeek={(t) => {
              if (videoRef.current) videoRef.current.currentTime = t;
            }}
          />

          {/* Result section — placeholder numbers until /api/analyze is wired up */}
          <div className="flex flex-wrap justify-center gap-6">
            <ShotScore label="Release" score={FAKE_SCORES.release} />
            <ShotScore label="Jump" score={FAKE_SCORES.jump} />
            <ShotScore label="Balance" score={FAKE_SCORES.balance} />
            <ShotScore label="Footwork" score={FAKE_SCORES.footwork} />
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {FAKE_METRICS.map((m) => (
              <MetricsCard key={m.key} metric={m} />
            ))}
          </div>
          <FeedbackPanel feedback={FAKE_FEEDBACK} />
        </div>
      )}
    </main>
  );
}
