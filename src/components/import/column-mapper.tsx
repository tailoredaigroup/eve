"use client";

import { useMemo } from "react";
import { ArrowRight, Check, Minus } from "lucide-react";
import { MAPPABLE_FIELDS } from "@/lib/importers/types";
import type { ColumnMapping } from "@/lib/importers/types";

interface ColumnMapperProps {
  mappings: ColumnMapping[];
  sampleData: Record<string, string>[];
  onMappingChange: (index: number, contactField: string | null) => void;
}

export function ColumnMapper({
  mappings,
  sampleData,
  onMappingChange,
}: ColumnMapperProps) {
  const fieldGroups = useMemo(() => {
    const groups: Record<string, typeof MAPPABLE_FIELDS> = {};
    for (const field of MAPPABLE_FIELDS) {
      if (!groups[field.group]) groups[field.group] = [];
      groups[field.group].push(field);
    }
    return groups;
  }, []);

  const usedFields = useMemo(
    () => new Set(mappings.map((m) => m.contactField).filter(Boolean)),
    [mappings]
  );

  const mappedCount = mappings.filter((m) => m.contactField).length;

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-medium text-slate-700">Column Mapping</h3>
          <p className="text-xs text-slate-500">
            {mappedCount} of {mappings.length} columns mapped
          </p>
        </div>
        <div className="flex items-center gap-1 text-xs text-slate-500">
          <Check className="h-3 w-3 text-green-500" />
          <span>Mapped</span>
          <Minus className="ml-2 h-3 w-3 text-slate-400" />
          <span>Skipped</span>
        </div>
      </div>

      <div className="space-y-2">
        {mappings.map((mapping, index) => {
          const sampleValue = sampleData[0]?.[mapping.csvHeader] ?? "";

          return (
            <div
              key={mapping.csvHeader}
              className={`flex items-center gap-3 rounded-lg border p-3 ${
                mapping.contactField
                  ? "border-green-200 bg-green-50/50"
                  : "border-slate-200 bg-white"
              }`}
            >
              {/* CSV Header */}
              <div className="w-1/3 min-w-0">
                <p className="truncate text-sm font-medium text-slate-900">
                  {mapping.csvHeader}
                </p>
                {sampleValue && (
                  <p className="truncate text-xs text-slate-500">
                    e.g. &quot;{sampleValue}&quot;
                  </p>
                )}
              </div>

              <ArrowRight className="h-4 w-4 flex-shrink-0 text-slate-400" />

              {/* Contact Field Selector */}
              <div className="flex-1">
                <select
                  value={mapping.contactField ?? ""}
                  onChange={(e) =>
                    onMappingChange(
                      index,
                      e.target.value === "" ? null : e.target.value
                    )
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 focus:border-[#1B2A4A] focus:outline-none focus:ring-1 focus:ring-[#1B2A4A]"
                >
                  <option value="">-- Skip --</option>
                  {Object.entries(fieldGroups).map(([group, fields]) => (
                    <optgroup key={group} label={group}>
                      {fields.map((field) => (
                        <option
                          key={field.value}
                          value={field.value}
                          disabled={
                            usedFields.has(field.value) &&
                            mapping.contactField !== field.value
                          }
                        >
                          {field.label}
                          {usedFields.has(field.value) &&
                          mapping.contactField !== field.value
                            ? " (used)"
                            : ""}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
