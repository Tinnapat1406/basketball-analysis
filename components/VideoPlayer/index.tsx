"use client";

import React from "react";

// Playback + frame-accurate seek (README: VideoPlayer)

type Props = {
  src: string;
  ref? : React.Ref<HTMLVideoElement> | undefined;
  onLoadedMetadata?: (duration: number) => void;
  className?: string;
};

export function VideoPlayer({ src, ref, onLoadedMetadata, className }: Props) {
  return (<video 
          src={src}
          ref={ref}
          controls
          playsInline
          preload="metadata"
          onLoadedMetadata={(e) => onLoadedMetadata?.(e.currentTarget.duration)}
          className={className}/> );
}
