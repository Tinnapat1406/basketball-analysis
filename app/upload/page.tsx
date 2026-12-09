"use client";

// Upload flow (README: Home → Upload Video → Drag & Drop → Analyzing… → Result)

export default function UploadPage() {
  // TODO: state — idle | uploading | analyzing | done | error
  // TODO: drag & drop + file picker (.mp4 .mov .webm)
  // TODO: POST the file to /api/analyze, show progress
  // TODO: on done, render the analysis result (VideoPlayer + Timeline + scores)

  return (
    <main>
      <h1>Upload</h1>
      {/* TODO: dropzone */}
      {/* TODO: analyzing spinner */}
      {/* TODO: result view */}
    </main>
  );
}
