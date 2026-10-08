"use client";

// Aceternity UI — File Upload (https://ui.aceternity.com/components/file-upload)
// Adapted: lucide icon (no second icon library), accept / multiple / maxSize
// props, rejected-file feedback and a compact layout.
import React, { useRef } from "react";
import { motion } from "motion/react";
import { Upload } from "lucide-react";
import { useDropzone, type Accept } from "react-dropzone";
import { cn } from "@/lib/utils";

const mainVariant = { initial: { x: 0, y: 0 }, animate: { x: 20, y: -20, opacity: 0.9 } };
const secondaryVariant = { initial: { opacity: 0 }, animate: { opacity: 1 } };

export function FileUpload({
  onChange,
  onReject,
  accept,
  multiple = false,
  maxSize,
  title = "Upload file",
  description = "Drag or drop your files here or click to upload",
  className,
}: {
  onChange?: (files: File[]) => void;
  onReject?: (message: string) => void;
  accept?: Accept;
  multiple?: boolean;
  maxSize?: number;
  title?: string;
  description?: string;
  className?: string;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    multiple,
    noClick: true,
    accept,
    maxSize,
    onDrop: (accepted) => accepted.length && onChange?.(accepted),
    onDropRejected: (rejections) => onReject?.(rejections[0]?.errors[0]?.message ?? "File not accepted"),
  });

  return (
    <div className={cn("w-full", className)} {...getRootProps()}>
      <motion.div
        onClick={() => fileInputRef.current?.click()}
        whileHover="animate"
        className="group/file relative block w-full cursor-pointer overflow-hidden rounded-xl p-8"
      >
        <input {...getInputProps()} ref={fileInputRef} id="file-upload-handle" className="hidden" />
        <div className="absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,white,transparent)]">
          <GridPattern />
        </div>
        <div className="flex flex-col items-center justify-center">
          <p className="relative z-20 text-base font-bold text-neutral-700 dark:text-neutral-300">{title}</p>
          <p className="relative z-20 mt-2 text-center text-sm text-neutral-400">{description}</p>
          <div className="relative mx-auto mt-8 w-full max-w-xl">
            <motion.div
              layoutId="file-upload"
              variants={mainVariant}
              transition={{ type: "spring", stiffness: 300, damping: 20 }}
              className="relative z-40 mx-auto flex h-24 w-full max-w-[6rem] items-center justify-center rounded-md bg-white shadow-[0px_10px_50px_rgba(0,0,0,0.1)] group-hover/file:shadow-2xl dark:bg-neutral-900"
            >
              {isDragActive ? (
                <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col items-center text-sm text-neutral-600">
                  Drop it
                  <Upload className="h-4 w-4 text-neutral-600 dark:text-neutral-400" />
                </motion.p>
              ) : (
                <Upload className="h-4 w-4 text-neutral-600 dark:text-neutral-300" />
              )}
            </motion.div>
            <motion.div
              variants={secondaryVariant}
              className="absolute inset-0 z-30 mx-auto flex h-24 w-full max-w-[6rem] items-center justify-center rounded-md border border-dashed border-primary bg-transparent opacity-0"
            />
          </div>
        </div>
      </motion.div>
    </div>
  );
}

export function GridPattern() {
  const columns = 41;
  const rows = 11;
  return (
    <div className="flex shrink-0 scale-105 flex-wrap items-center justify-center gap-x-px gap-y-px bg-gray-100 dark:bg-neutral-900">
      {Array.from({ length: rows }).map((_, row) =>
        Array.from({ length: columns }).map((_, col) => {
          const index = row * columns + col;
          return (
            <div
              key={`${col}-${row}`}
              className={`flex h-10 w-10 shrink-0 rounded-[2px] ${
                index % 2 === 0
                  ? "bg-gray-50 dark:bg-neutral-950"
                  : "bg-gray-50 shadow-[0px_0px_1px_3px_rgba(255,255,255,1)_inset] dark:bg-neutral-950 dark:shadow-[0px_0px_1px_3px_rgba(0,0,0,1)_inset]"
              }`}
            />
          );
        }),
      )}
    </div>
  );
}
