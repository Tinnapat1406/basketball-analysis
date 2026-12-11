import type { Metric } from "@/lib/types";

// One metric + its ideal range (README: MetricsCard)

type Props = {
  metric: Metric;
};

export function MetricsCard({ metric }: Props) {
  const inRange =
    metric.ideal !== undefined &&
    metric.value >= metric.ideal.min &&
    metric.value <= metric.ideal.max;

  return (
    <div className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
      <p className="text-sm text-zinc-500">{metric.label}</p>
      <p className="text-2xl font-semibold">
        {metric.value}
        {metric.unit}
        {inRange && <span className="ml-1 text-green-600 dark:text-green-500">✓</span>}
      </p>
      {metric.ideal && (
        <p className="text-xs text-zinc-500">
          Ideal {metric.ideal.min}–{metric.ideal.max}
          {metric.unit}
        </p>
      )}
    </div>
  );
}
