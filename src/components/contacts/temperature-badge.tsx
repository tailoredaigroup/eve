import type { LeadTemperature } from "@/types";

const CONFIG: Record<
  LeadTemperature,
  { label: string; bg: string; text: string; dot: string }
> = {
  hot: { label: "Hot", bg: "bg-red-100", text: "text-red-700", dot: "bg-red-500" },
  warm: { label: "Warm", bg: "bg-orange-100", text: "text-orange-700", dot: "bg-orange-500" },
  cool: { label: "Cool", bg: "bg-blue-100", text: "text-blue-700", dot: "bg-blue-500" },
  cold: { label: "Cold", bg: "bg-slate-100", text: "text-slate-600", dot: "bg-slate-400" },
  dead: { label: "Dead", bg: "bg-gray-100", text: "text-gray-500", dot: "bg-gray-400" },
};

export function TemperatureBadge({
  temperature,
  size = "sm",
}: {
  temperature: LeadTemperature | null;
  size?: "sm" | "lg";
}) {
  if (!temperature) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">
        Unscored
      </span>
    );
  }

  const config = CONFIG[temperature];
  const sizeClasses =
    size === "lg"
      ? "px-3 py-1 text-sm font-medium"
      : "px-2 py-0.5 text-xs";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full ${config.bg} ${config.text} ${sizeClasses}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${config.dot}`} />
      {config.label}
    </span>
  );
}
