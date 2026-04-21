export function ScoreDisplay({
  score,
  label,
  size = "sm",
}: {
  score: number | null;
  label?: string;
  size?: "sm" | "lg";
}) {
  if (score === null || score === undefined) {
    return (
      <div className="text-center">
        {label && <p className="text-xs text-slate-500">{label}</p>}
        <p className={`font-bold text-slate-300 ${size === "lg" ? "text-3xl" : "text-sm"}`}>
          --
        </p>
      </div>
    );
  }

  const color =
    score >= 80
      ? "text-red-600"
      : score >= 60
      ? "text-orange-500"
      : score >= 40
      ? "text-blue-500"
      : "text-slate-500";

  const bgColor =
    score >= 80
      ? "bg-red-500"
      : score >= 60
      ? "bg-orange-500"
      : score >= 40
      ? "bg-blue-500"
      : "bg-slate-400";

  return (
    <div className="text-center">
      {label && <p className="mb-1 text-xs text-slate-500">{label}</p>}
      <p className={`font-bold ${color} ${size === "lg" ? "text-3xl" : "text-sm"}`}>
        {score}
      </p>
      {size === "lg" && (
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className={`h-full rounded-full ${bgColor} transition-all`}
            style={{ width: `${score}%` }}
          />
        </div>
      )}
    </div>
  );
}

export function ScoreBar({
  score,
  max = 100,
  label,
}: {
  score: number | null;
  max?: number;
  label: string;
}) {
  const value = score ?? 0;
  const percentage = Math.round((value / max) * 100);

  const barColor =
    percentage >= 80
      ? "bg-red-500"
      : percentage >= 60
      ? "bg-orange-500"
      : percentage >= 40
      ? "bg-blue-500"
      : "bg-slate-400";

  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="text-sm text-slate-600">{label}</span>
        <span className="text-sm font-medium text-slate-900">
          {score !== null ? value : "--"}{max !== 100 ? `/${max}` : ""}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full ${barColor} transition-all`}
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}
