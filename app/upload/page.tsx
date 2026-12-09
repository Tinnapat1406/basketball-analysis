"use client";

import { useRef, useState } from "react"; 
import { useEffect } from "react";
import { VideoPlayer } from "@/components/VideoPlayer";
import { Timeline } from "@/components/Timeline";
import type { Phase } from "@/lib/types";

const FAKE_PHASES: Phase[] = [
  { name: "jump", t: 0.5, frame: 15 },
  { name: "release", t: 1.0, frame: 30 },
  { name: "peak", t: 1.5, frame: 45 },
  { name: "landing", t: 2.0, frame: 60 },
];

export default function UploadPage() {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [src, setSrc] = useState("")      
  const [duration, setDuration] = useState(0)
  const [currentTime, setCurrentTime] = useState(0)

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
  <main>
    <input type="file" accept="video/mp4,video/quicktime,video/webm"
           onChange={e => {
             const f = e.target.files?.[0];
             if (!f) return;
             setSrc(prev => {
               if (prev) URL.revokeObjectURL(prev); // release the previous clip's blob URL
               return URL.createObjectURL(f);
             });
           }} />
    {src && (
      <>
        <VideoPlayer src={src} ref={videoRef} onLoadedMetadata={setDuration} />
        <Timeline phases={FAKE_PHASES} duration={duration} currentTime={currentTime}
                  onSeek={(t) => { if (videoRef.current) videoRef.current.currentTime = t; }} />
      </>
    )}
  </main>
)
}
