"use client";

import { useCallback, useState } from "react";
import { Upload, History, ChevronRight } from "lucide-react";
import { FileUpload } from "@/components/import/file-upload";
import { ColumnMapper } from "@/components/import/column-mapper";
import { ImportProgress } from "@/components/import/import-progress";
import { parseCsvText } from "@/lib/importers/csv-parser";
import { isFelloExport, buildFelloMapping, parseFelloCsv } from "@/lib/importers/fello-parser";
import { isFubExport, buildFubMapping, parseFubCsv } from "@/lib/importers/fub-parser";
import { isOpenHouseExport, buildOpenHouseMapping, parseOpenHouseCsv } from "@/lib/importers/open-house-parser";
import { parseGenericCsv } from "@/lib/importers/generic-parser";
import type { ColumnMapping } from "@/lib/importers/types";
import type { ContactSource } from "@/types";

function detectCsvFormat(csvText: string): {
  format: "fello" | "fub" | "open_house" | "generic";
  headers: string[];
} {
  const { headers } = parseCsvText(csvText);
  if (isFubExport(headers)) return { format: "fub", headers };
  if (isFelloExport(headers)) return { format: "fello", headers };
  if (isOpenHouseExport(headers)) return { format: "open_house", headers };
  return { format: "generic", headers };
}

type ImportStep = "upload" | "mapping" | "processing" | "complete";

interface ImportState {
  step: ImportStep;
  csvText: string;
  filename: string;
  headers: string[];
  sampleData: Record<string, string>[];
  detectedFormat: "fello" | "fub" | "open_house" | "generic";
  mappings: ColumnMapping[];
  source: ContactSource;
  batchProgress: string;
  result: {
    total: number;
    created: number;
    matched: number;
    duplicates: number;
    failed: number;
    errors: Array<{ row: number; error: string }>;
  };
}

const BATCH_SIZE = 50;

const initialState: ImportState = {
  step: "upload",
  csvText: "",
  filename: "",
  headers: [],
  sampleData: [],
  detectedFormat: "generic",
  mappings: [],
  source: "manual",
  batchProgress: "",
  result: { total: 0, created: 0, matched: 0, duplicates: 0, failed: 0, errors: [] },
};

export default function ImportPage() {
  const [state, setState] = useState<ImportState>(initialState);
  const [showHistory, setShowHistory] = useState(false);

  const handleFileSelect = useCallback((_file: File, csvText: string) => {
    const { headers, rows } = parseCsvText(csvText);
    const { format } = detectCsvFormat(csvText);

    let mappings: ColumnMapping[];
    let source: ContactSource;

    if (format === "fub") {
      mappings = buildFubMapping(headers);
      source = "fub";
    } else if (format === "fello") {
      mappings = buildFelloMapping(headers);
      source = "fello";
    } else if (format === "open_house") {
      mappings = buildOpenHouseMapping(headers);
      source = "open_house";
    } else {
      mappings = headers.map((h) => ({ csvHeader: h, contactField: null }));
      source = "manual";
    }

    setState({
      ...initialState,
      step: "mapping",
      csvText,
      filename: _file.name,
      headers,
      sampleData: rows.slice(0, 3),
      detectedFormat: format,
      mappings,
      source,
    });
  }, []);

  const handleMappingChange = useCallback(
    (index: number, contactField: string | null) => {
      setState((prev) => {
        const newMappings = [...prev.mappings];
        newMappings[index] = { ...newMappings[index], contactField };
        return { ...prev, mappings: newMappings };
      });
    },
    []
  );

  const handleStartImport = useCallback(async () => {
    // Parse CSV client-side to get structured rows
    const hasMappings = state.mappings.some((m) => m.contactField);
    let parseResult;
    if (hasMappings && state.detectedFormat === "generic") {
      parseResult = parseGenericCsv(state.csvText, state.mappings, state.source);
    } else if (state.detectedFormat === "fub") {
      parseResult = parseFubCsv(state.csvText);
    } else if (state.detectedFormat === "fello") {
      parseResult = parseFelloCsv(state.csvText);
    } else if (state.detectedFormat === "open_house") {
      parseResult = parseOpenHouseCsv(state.csvText);
    } else if (hasMappings) {
      parseResult = parseGenericCsv(state.csvText, state.mappings, state.source);
    } else {
      parseResult = parseFelloCsv(state.csvText); // fallback to auto-detect
    }

    const totalRows = parseResult.rows.length;
    const totalBatches = Math.ceil(totalRows / BATCH_SIZE);

    setState((prev) => ({
      ...prev,
      step: "processing",
      batchProgress: `Preparing import of ${totalRows.toLocaleString()} contacts...`,
      result: { total: totalRows, created: 0, matched: 0, duplicates: 0, failed: 0, errors: [] },
    }));

    try {
      // Step 1: Create the import batch on the server
      const initResponse = await fetch("/api/import/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: state.filename,
          source: parseResult.source,
          totalRows,
        }),
      });

      const initData = await initResponse.json();
      if (!initResponse.ok) {
        setState((prev) => ({
          ...prev,
          step: "complete",
          batchProgress: "",
          result: {
            ...prev.result,
            failed: totalRows,
            errors: [{ row: 0, error: initData.error ?? "Failed to create import batch" }],
          },
        }));
        return;
      }

      const { batchId } = initData;

      // Step 2: Send rows in batches of BATCH_SIZE
      const accum = { created: 0, matched: 0, duplicates: 0, failed: 0, errors: [] as Array<{ row: number; error: string }> };

      for (let batchNum = 0; batchNum < totalBatches; batchNum++) {
        const start = batchNum * BATCH_SIZE;
        const end = Math.min(start + BATCH_SIZE, totalRows);
        const chunk = parseResult.rows.slice(start, end);
        const isFinal = batchNum === totalBatches - 1;

        const recordsProcessed = start;
        setState((prev) => ({
          ...prev,
          batchProgress: `Processing batch ${batchNum + 1} of ${totalBatches}... (${recordsProcessed.toLocaleString()} / ${totalRows.toLocaleString()} records)`,
        }));

        const batchRows = chunk.map((r) => ({
          data: r.success && r.data ? r.data : null,
          rawRow: r.rawRow,
          error: r.error,
        }));

        const batchResponse = await fetch("/api/import/batch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            batchId,
            source: parseResult.source,
            rowOffset: start,
            rows: batchRows,
            isFinal,
            totals: isFinal ? { total: totalRows, ...accum } : undefined,
          }),
        });

        if (!batchResponse.ok) {
          const errData = await batchResponse.json().catch(() => ({ error: "Batch failed" }));
          // Record the failure but continue with remaining batches
          accum.failed += chunk.length;
          accum.errors.push({ row: start + 1, error: errData.error ?? `Batch ${batchNum + 1} failed` });
        } else {
          const batchResult = await batchResponse.json();
          accum.created += batchResult.created ?? 0;
          accum.matched += batchResult.matched ?? 0;
          accum.duplicates += batchResult.duplicates ?? 0;
          accum.failed += batchResult.failed ?? 0;
          if (batchResult.errors?.length) {
            accum.errors.push(...batchResult.errors.slice(0, 5));
          }
        }

        // Update progress after each batch
        setState((prev) => ({
          ...prev,
          result: {
            total: totalRows,
            created: accum.created,
            matched: accum.matched,
            duplicates: accum.duplicates,
            failed: accum.failed,
            errors: accum.errors,
          },
        }));
      }

      // Step 3: Done
      setState((prev) => ({
        ...prev,
        step: "complete",
        batchProgress: "",
        result: {
          total: totalRows,
          created: accum.created,
          matched: accum.matched,
          duplicates: accum.duplicates,
          failed: accum.failed,
          errors: accum.errors,
        },
      }));
    } catch (err) {
      setState((prev) => ({
        ...prev,
        step: "complete",
        batchProgress: "",
        result: {
          ...prev.result,
          errors: [{ row: 0, error: err instanceof Error ? err.message : "Network error" }],
        },
      }));
    }
  }, [state.csvText, state.filename, state.source, state.mappings]);

  const handleReset = useCallback(() => {
    setState(initialState);
  }, []);

  const mappedFieldCount = state.mappings.filter((m) => m.contactField).length;
  const hasRequiredFields = state.mappings.some(
    (m) => m.contactField === "first_name"
  ) && state.mappings.some((m) => m.contactField === "last_name");

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#1B2A4A]">Import Contacts</h1>
          <p className="mt-1 text-sm text-slate-500">
            Upload CSV files from Fello, open house sheets, or any other source
          </p>
        </div>
        <button
          onClick={() => setShowHistory(!showHistory)}
          className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <History className="h-4 w-4" />
          Import History
        </button>
      </div>

      {/* Steps indicator */}
      <div className="mb-6 flex items-center gap-2 text-sm">
        {["Upload", "Map Columns", "Import", "Done"].map((label, i) => {
          const stepIndex = ["upload", "mapping", "processing", "complete"].indexOf(state.step);
          const isActive = i === stepIndex;
          const isDone = i < stepIndex;
          return (
            <div key={label} className="flex items-center gap-2">
              {i > 0 && <ChevronRight className="h-4 w-4 text-slate-300" />}
              <span
                className={`rounded-full px-3 py-1 ${
                  isActive
                    ? "bg-[#1B2A4A] text-white"
                    : isDone
                    ? "bg-green-100 text-green-700"
                    : "bg-slate-100 text-slate-500"
                }`}
              >
                {label}
              </span>
            </div>
          );
        })}
      </div>

      {/* Step: Upload */}
      {state.step === "upload" && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <FileUpload onFileSelect={handleFileSelect} />
        </div>
      )}

      {/* Step: Column Mapping */}
      {state.step === "mapping" && (
        <div className="space-y-4">
          {/* Format detection banner */}
          <div
            className={`rounded-lg border px-4 py-3 ${
              state.detectedFormat === "generic"
                ? "border-yellow-200 bg-yellow-50"
                : "border-green-200 bg-green-50"
            }`}
          >
            <p
              className={`text-sm font-medium ${
                state.detectedFormat === "generic"
                  ? "text-yellow-700"
                  : "text-green-700"
              }`}
            >
              {state.detectedFormat === "fello" &&
                "Fello export detected \u2014 columns auto-mapped"}
              {state.detectedFormat === "fub" &&
                "Follow Up Boss export detected \u2014 columns auto-mapped"}
              {state.detectedFormat === "open_house" &&
                "Open house sign-in sheet detected \u2014 columns auto-mapped"}
              {state.detectedFormat === "generic" &&
                "Unknown format \u2014 please map columns manually"}
            </p>
          </div>

          {/* Column mapper */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <ColumnMapper
              mappings={state.mappings}
              sampleData={state.sampleData}
              onMappingChange={handleMappingChange}
            />
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-between">
            <button
              onClick={handleReset}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Back
            </button>
            <div className="flex items-center gap-3">
              <span className="text-sm text-slate-500">
                {mappedFieldCount} fields mapped
              </span>
              <button
                onClick={handleStartImport}
                disabled={!hasRequiredFields}
                className={`flex items-center gap-2 rounded-lg px-6 py-2 text-sm font-medium text-white ${
                  hasRequiredFields
                    ? "bg-[#1B2A4A] hover:bg-[#2a3d63]"
                    : "cursor-not-allowed bg-slate-300"
                }`}
              >
                <Upload className="h-4 w-4" />
                Start Import
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Step: Processing / Complete */}
      {(state.step === "processing" || state.step === "complete") && (
        <div className="space-y-4">
          <ImportProgress
            status={
              state.step === "processing"
                ? "processing"
                : state.result.errors.length > 0 && state.result.created === 0
                ? "error"
                : "complete"
            }
            total={state.result.total}
            created={state.result.created}
            matched={state.result.matched}
            duplicates={state.result.duplicates}
            failed={state.result.failed}
            errors={state.result.errors}
            batchProgress={state.batchProgress}
          />

          {state.step === "complete" && (
            <div className="flex justify-center">
              <button
                onClick={handleReset}
                className="rounded-lg bg-[#1B2A4A] px-6 py-2 text-sm font-medium text-white hover:bg-[#2a3d63]"
              >
                Import Another File
              </button>
            </div>
          )}
        </div>
      )}

      {/* Import History (toggled) */}
      {showHistory && <ImportHistoryPanel />}
    </div>
  );
}

function ImportHistoryPanel() {
  return (
    <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="mb-4 text-lg font-semibold text-slate-900">
        Import History
      </h2>
      <p className="text-sm text-slate-500">
        Connect to Supabase to view past imports. History will appear here once
        the database is connected and imports have been processed.
      </p>
    </div>
  );
}
