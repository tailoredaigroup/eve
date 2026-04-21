"use client";

import { useCallback, useState } from "react";
import { Upload, FileText, X, AlertCircle } from "lucide-react";

interface FileUploadProps {
  onFileSelect: (file: File, csvText: string) => void;
  maxSizeMb?: number;
}

export function FileUpload({ onFileSelect, maxSizeMb = 10 }: FileUploadProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const validateAndRead = useCallback(
    async (file: File) => {
      setError(null);

      if (!file.name.toLowerCase().endsWith(".csv")) {
        setError("Only .csv files are accepted");
        return;
      }

      if (file.size > maxSizeMb * 1024 * 1024) {
        setError(`File exceeds maximum size of ${maxSizeMb}MB`);
        return;
      }

      if (file.size === 0) {
        setError("File is empty");
        return;
      }

      const text = await file.text();
      setSelectedFile(file);
      onFileSelect(file, text);
    },
    [maxSizeMb, onFileSelect]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      const file = e.dataTransfer.files[0];
      if (file) validateAndRead(file);
    },
    [validateAndRead]
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback(() => {
    setIsDragging(false);
  }, []);

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) validateAndRead(file);
    },
    [validateAndRead]
  );

  const clearFile = useCallback(() => {
    setSelectedFile(null);
    setError(null);
  }, []);

  return (
    <div>
      {selectedFile ? (
        <div className="flex items-center gap-3 rounded-lg border border-green-200 bg-green-50 p-4">
          <FileText className="h-8 w-8 text-green-600" />
          <div className="flex-1">
            <p className="text-sm font-medium text-green-900">
              {selectedFile.name}
            </p>
            <p className="text-xs text-green-600">
              {(selectedFile.size / 1024).toFixed(1)} KB
            </p>
          </div>
          <button
            onClick={clearFile}
            className="rounded p-1 text-green-600 hover:bg-green-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <div
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 transition-colors ${
            isDragging
              ? "border-[#1B2A4A] bg-blue-50"
              : "border-slate-300 hover:border-slate-400 hover:bg-slate-50"
          }`}
        >
          <Upload
            className={`mb-3 h-10 w-10 ${
              isDragging ? "text-[#1B2A4A]" : "text-slate-400"
            }`}
          />
          <p className="mb-1 text-sm font-medium text-slate-700">
            Drag & drop your CSV file here
          </p>
          <p className="mb-3 text-xs text-slate-500">
            or click to browse (max {maxSizeMb}MB)
          </p>
          <label className="cursor-pointer rounded-lg bg-[#1B2A4A] px-4 py-2 text-sm font-medium text-white hover:bg-[#2a3d63]">
            Choose File
            <input
              type="file"
              accept=".csv"
              onChange={handleInputChange}
              className="hidden"
            />
          </label>
        </div>
      )}

      {error && (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2">
          <AlertCircle className="h-4 w-4 text-red-500" />
          <p className="text-sm text-red-700">{error}</p>
        </div>
      )}
    </div>
  );
}
