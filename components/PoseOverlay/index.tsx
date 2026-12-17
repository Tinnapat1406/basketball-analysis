"use client";

import { useEffect, useRef } from "react";
import type { FrameData } from "@/lib/types";

const EDGES: [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28],
];

type Props = {
    frameData: FrameData[];
    currentTime: number;
    width: number;
    height: number;
}

export function PoseOverlay({ frameData, currentTime, width, height }: Props) {
    const canvasRef = useRef<HTMLCanvasElement>(null)
    
    
    useEffect(() => {
        const ctx = canvasRef.current?.getContext("2d");
        if (!ctx) return ;
        ctx.clearRect(0, 0, width, height);

        if (frameData.length === 0) return;
        let frame = frameData[0];
        for (const f of frameData) {
            if (Math.abs(f.t - currentTime) < Math.abs(frame.t - currentTime)) frame = f;
        }
        // No early return on missing landmarks: a frame may still have a ball.
        if (frame.landmarks) {
            ctx.strokeStyle = "#22c55e";
            ctx.lineWidth = 3;
            for (const [a, b] of EDGES){
                const p1 = frame.landmarks[a];
                const p2 = frame.landmarks[b];
                ctx.beginPath();
                ctx.moveTo(p1.x * width, p1.y * height);
                ctx.lineTo(p2.x * width, p2.y * height);
                ctx.stroke();
            }
            ctx.fillStyle = "#22c55e";
            for (const p of frame.landmarks){
                ctx.beginPath();
                ctx.arc(p.x * width, p.y * height, 5, 0, 2 * Math.PI);
                ctx.fill();
            }
        }
        if (frame.ball) {
            ctx.fillStyle = "#ef4444";
            ctx.beginPath();
            ctx.arc(frame.ball.x * width, frame.ball.y * height, frame.ball.r * width, 0, 2 * Math.PI);
            ctx.fill();
        }
    }

    , [frameData, currentTime, width, height]);
    
    return (
        <canvas ref={canvasRef} width={width} height={height} className="pointer-events-none absolute inset-0 h-full w-full" />
    )

}