"use client";

import { CheckCircle, XCircle, Loader2, Users, GitMerge, AlertTriangle } from "lucide-react";

interface ImportProgressProps {
  status: "idle" | "processing" | "complete" | "error";
  total: number;
  created: number;
  matched: number;
  duplicates: number;
  failed: number;
  errors?: Array<{ row: number; error: string }>;
  batchProgress?: string;
}

export function ImportProgress({
  status,
  total,
  created,
  matched,
  duplicates,
  failed,
  errors = [],
  batchProgress,
}: ImportProgressProps) {
  const processed = created + matched + duplicates + failed;
  const percentage = total > 0 ? Math.round((processed / total) * 100) : 0;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6">
      {/* Progress bar */}
      <div className="mb-4">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-2">
            {status === "processing" && (
              <Loader2 className="h-4 w-4 animate-spin text-[#1B2A4A]" />
            )}
            {status === "complete" && (
              <CheckCircle className="h-4 w-4 text-green-500" />
            )}
            {status === "error" && (
              <XCircle className="h-4 w-4 text-red-500" />
            )}
            <span className="text-sm font-medium text-slate-700">
              {status === "processing" && (batchProgress || "Importing...")}
              {status === "complete" && "Import Complete"}
              {status === "error" && "Import Failed"}
              {status === "idle" && "Ready to import"}
            </span>
          </div>
          <span className="text-sm text-slate-500">
            {processed} / {total} records
          </span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-slate-100">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              status === "error" ? "bg-red-500" : "bg-[#1B2A4A]"
            }`}
            style={{ width: `${percentage}%` }}
          />
        </div>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-4 gap-4">
        <div className="rounded-lg bg-green-50 p-3 text-center">
          <Users className="mx-auto mb-1 h-5 w-5 text-green-600" />
          <p className="text-lg font-bold text-green-700">{created}</p>
          <p className="text-xs text-green-600">Created</p>
        </div>
        <div className="rounded-lg bg-blue-50 p-3 text-center">
          <GitMerge className="mx-auto mb-1 h-5 w-5 text-blue-600" />
          <p className="text-lg font-bold text-blue-700">{matched}</p>
          <p className="text-xs text-blue-600">Merged</p>
        </div>
        <div className="rounded-lg bg-yellow-50 p-3 text-center">
          <AlertTriangle className="mx-auto mb-1 h-5 w-5 text-yellow-600" />
          <p className="text-lg font-bold text-yellow-700">{duplicates}</p>
          <p className="text-xs text-yellow-600">Duplicates</p>
        </div>
        <div className="rounded-lg bg-red-50 p-3 text-center">
          <XCircle className="mx-auto mb-1 h-5 w-5 text-red-600" />
          <p className="text-lg font-bold text-red-700">{failed}</p>
          <p className="text-xs text-red-600">Failed</p>
        </div>
      </div>

      {/* Error details */}
      {errors.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-sm font-medium text-red-700">
            Errors ({errors.length})
          </p>
          <div className="max-h-40 overflow-y-auto rounded-lg border border-red-200 bg-red-50 p-3">
            {errors.slice(0, 20).map((err, i) => (
              <p key={i} className="text-xs text-red-600">
                Row {err.row}: {err.error}
              </p>
            ))}
            {errors.length > 20 && (
              <p className="mt-1 text-xs font-medium text-red-700">
                ...and {errors.length - 20} more errors
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
