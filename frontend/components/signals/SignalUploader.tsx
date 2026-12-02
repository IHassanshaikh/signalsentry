"use client";

import { useRef, useState } from "react";
import { FileUp, Upload } from "lucide-react";

export function SignalUploader({
  onSelectFiles,
  selectedFile,
  secondaryFile,
  referenceFile,
  onSelectReference,
}: {
  onSelectFiles: (primary: File, secondary?: File | null) => void;
  selectedFile: File | null;
  secondaryFile: File | null;
  referenceFile: File | null;
  onSelectReference: (ref: File | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const refInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const hea = files.find((f) => f.name.toLowerCase().endsWith(".hea"));
    const dat = files.find((f) => f.name.toLowerCase().endsWith(".dat"));
    if (hea && dat) {
      onSelectFiles(hea, dat);
    } else if (files.length >= 2) {
      onSelectFiles(files[0], files[1]);
    } else {
      onSelectFiles(files[0], null);
    }
  }

  return (
    <div className="space-y-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition ${
          dragging
            ? "border-[#187C69] bg-[#E5F3ED]/60"
            : "border-[#D6DFD8] bg-[#F6F8F6] hover:border-[#187C69] hover:bg-white"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".csv,.txt,.tsv,.hea,.dat,.zip"
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-white border border-[#E5EAE6] text-[#187C69]">
          <Upload className="h-5 w-5" />
        </div>
        <p className="text-sm font-semibold text-[#1C2925]">
          {selectedFile ? selectedFile.name : "Drop an ECG recording or browse"}
        </p>
        <p className="mt-1 text-xs text-[#77827C]">
          Supports <span className="font-mono">.csv</span>, <span className="font-mono">.txt</span>, or WFDB (<span className="font-mono">.hea + .dat</span> / <span className="font-mono">.zip</span>)
        </p>
        {secondaryFile && (
          <p className="mt-2 rounded-lg bg-[#E5F3ED] px-2.5 py-1 text-[11px] font-medium text-[#187C69]">
            Paired WFDB companion: {secondaryFile.name}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] px-4 py-3 text-xs">
        <div className="flex items-center gap-2 text-[#54615B]">
          <FileUp className="h-4 w-4 text-[#77827C]" />
          <span>
            Optional reference clean signal{" "}
            <span className="text-[#77827C]">(enables SNR & correlation metrics)</span>
          </span>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={refInputRef}
            type="file"
            accept=".csv,.txt,.tsv"
            className="hidden"
            onChange={(e) => onSelectReference(e.target.files?.[0] || null)}
          />
          {referenceFile ? (
            <>
              <span className="font-mono text-[11px] text-[#187C69]">{referenceFile.name}</span>
              <button
                type="button"
                onClick={() => onSelectReference(null)}
                className="text-[11px] font-medium text-[#D75B59] hover:underline"
              >
                Remove
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => refInputRef.current?.click()}
              className="rounded-lg border border-[#E5EAE6] bg-white px-3 py-1.5 text-xs font-medium text-[#1C2925] hover:bg-[#EFF2F0]"
            >
              Attach reference CSV
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
