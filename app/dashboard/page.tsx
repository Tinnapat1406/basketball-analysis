// Progress over time, per-skill trends (README: dashboard/)
// Fills in once analyses are stored after the backend is wired up.

export default function DashboardPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <p className="mt-3 text-zinc-600 dark:text-zinc-400">
        Trends appear here once you have a few analyzed sessions: one line
        per skill (release, jump, balance, footwork) across time.
      </p>
    </main>
  );
}
