// Past sessions, searchable (README: history/)
// Fills in once analyses are stored after the backend is wired up.

export default function HistoryPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-2xl font-semibold">History</h1>
      <p className="mt-3 text-zinc-600 dark:text-zinc-400">
        No sessions yet. Analyze a shot on the Upload page and it will show
        up here.
      </p>
    </main>
  );
}
