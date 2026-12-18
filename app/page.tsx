import Link from "next/link";

// Home (README user flow: Home → Upload Video → Drag & Drop → Analyzing… → Result)

const SECTIONS = [
  {
    href: "/upload",
    title: "Upload a shot",
    body: "Drag in a clip of your jump shot and get a phase-by-phase breakdown with per-skill scores.",
  },
  {
    href: "/live",
    title: "Live webcam",
    body: "Stand in front of the camera for real-time feedback on a reduced metric set.",
  },
  {
    href: "/history",
    title: "History",
    body: "Every analyzed session, searchable — scores, metrics and feedback.",
  },
  {
    href: "/dashboard",
    title: "Dashboard",
    body: "Progress over time: per-skill trend lines across your sessions.",
  },
] as const;

export default function Home() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-3xl font-semibold tracking-tight">
        Basketball Analysis AI
      </h1>
      <p className="mt-3 max-w-xl text-zinc-600 dark:text-zinc-400">
        Upload a clip of your jump shot — or stand in front of the webcam — and
        get a coach&apos;s breakdown: pose-tracked form, a jump → release →
        peak → landing timeline, per-skill scores and concrete fixes.
      </p>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {SECTIONS.map((s) => (
          <Link
            key={s.href}
            href={s.href}
            className="rounded-xl border border-zinc-200 p-5 transition-colors hover:border-zinc-400 dark:border-zinc-800 dark:hover:border-zinc-600"
          >
            <h2 className="font-medium">{s.title}</h2>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              {s.body}
            </p>
          </Link>
        ))}
      </div>
    </main>
  );
}
