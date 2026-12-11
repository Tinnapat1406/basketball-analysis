import type { Feedback } from "@/lib/types";

// Pros / improvements list (README: FeedbackPanel)

type Props = {
  feedback: Feedback;
};

export function FeedbackPanel({ feedback }: Props) {
  return (
    <div className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
      <h3 className="text-sm font-medium text-zinc-500">Pros</h3>
      <ul className="mt-1 space-y-1">
        {feedback.pros.map((text) => (
          <li key={text} className="text-green-700 dark:text-green-500">
            ✓ <span className="text-zinc-900 dark:text-zinc-100">{text}</span>
          </li>
        ))}
      </ul>
      <h3 className="mt-4 text-sm font-medium text-zinc-500">Improve</h3>
      <ul className="mt-1 space-y-1">
        {feedback.improve.map((text) => (
          <li key={text} className="text-zinc-900 dark:text-zinc-100">
            • {text}
          </li>
        ))}
      </ul>
    </div>
  );
}
