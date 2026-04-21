import { AlertCircle, CheckCircle } from "lucide-react";
import type { Contact } from "@/types";

const CRITICAL_FIELDS: { key: keyof Contact; label: string }[] = [
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "street_address", label: "Address" },
  { key: "city", label: "City" },
  { key: "zip", label: "ZIP" },
];

export function QualityIndicator({ contact }: { contact: Contact }) {
  const score = contact.data_quality_score ?? 0;
  const missing = CRITICAL_FIELDS.filter((f) => {
    const val = contact[f.key];
    return val === null || val === undefined || val === "";
  });

  const color =
    score >= 80
      ? "text-green-600"
      : score >= 50
      ? "text-yellow-600"
      : "text-red-600";

  const ringColor =
    score >= 80
      ? "stroke-green-500"
      : score >= 50
      ? "stroke-yellow-500"
      : "stroke-red-500";

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-3">
        {/* Circular progress */}
        <div className="relative h-14 w-14 flex-shrink-0">
          <svg className="h-14 w-14 -rotate-90" viewBox="0 0 36 36">
            <circle
              cx="18"
              cy="18"
              r="16"
              fill="none"
              className="stroke-slate-100"
              strokeWidth="3"
            />
            <circle
              cx="18"
              cy="18"
              r="16"
              fill="none"
              className={ringColor}
              strokeWidth="3"
              strokeDasharray={`${score} ${100 - score}`}
              strokeLinecap="round"
            />
          </svg>
          <span
            className={`absolute inset-0 flex items-center justify-center text-sm font-bold ${color}`}
          >
            {score}
          </span>
        </div>

        <div className="flex-1">
          <p className="text-sm font-medium text-slate-900">Data Quality</p>
          {missing.length === 0 ? (
            <p className="flex items-center gap-1 text-xs text-green-600">
              <CheckCircle className="h-3 w-3" />
              All critical fields filled
            </p>
          ) : (
            <div className="mt-1 flex flex-wrap gap-1">
              {missing.map((f) => (
                <span
                  key={f.key}
                  className="inline-flex items-center gap-0.5 rounded bg-red-50 px-1.5 py-0.5 text-xs text-red-600"
                >
                  <AlertCircle className="h-3 w-3" />
                  {f.label}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
