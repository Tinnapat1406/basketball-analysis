// Live webcam mode (README: Open Camera → Detect Person → Detect Ball → Live Feedback)
// Phase 1 roadmap item — not built yet.

export default function LivePage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-2xl font-semibold">Live</h1>
      <p className="mt-3 text-zinc-600 dark:text-zinc-400">
        Real-time webcam feedback is coming after the upload flow works
        end-to-end. The plan: browser-side pose detection with a reduced
        metric set.
      </p>
    </main>
  );
}
