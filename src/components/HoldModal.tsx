"use client";

import { useEffect, useRef, useState } from "react";
import type { OpsOrder } from "@/components/types";

interface HoldModalProps {
  order: OpsOrder | null;
  isSubmitting: boolean;
  serverError: string | null;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}

export function HoldModal({
  order,
  isSubmitting,
  serverError,
  onCancel,
  onConfirm,
}: HoldModalProps) {
  const [reason, setReason] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (order) {
      setReason("");
      setLocalError(null);
      const timer = setTimeout(() => textareaRef.current?.focus(), 0);
      return () => clearTimeout(timer);
    }
  }, [order]);

  useEffect(() => {
    if (!order) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !isSubmitting) {
        onCancel();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [order, isSubmitting, onCancel]);

  if (!order) {
    return null;
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = reason.trim();
    if (!trimmed) {
      setLocalError("Please enter a reason for placing this order on hold.");
      textareaRef.current?.focus();
      return;
    }
    setLocalError(null);
    onConfirm(trimmed);
  }

  const displayedError = localError ?? serverError;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
      onClick={() => {
        if (!isSubmitting) onCancel();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="hold-modal-title"
    >
      <div
        className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="hold-modal-title" className="text-lg font-semibold text-slate-900">
              Put order on hold
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              <span className="font-mono font-medium text-slate-800">{order.reference}</span> —{" "}
              {order.customerName} ({order.stageLabel})
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="rounded-md px-2 py-1 text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
            aria-label="Close dialog"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="hold-reason"
              className="block text-sm font-medium text-slate-700"
            >
              Reason for hold <span className="text-red-600">*</span>
            </label>
            <textarea
              ref={textareaRef}
              id="hold-reason"
              rows={3}
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                if (localError) setLocalError(null);
              }}
              placeholder="e.g. Passport scan is blurry and needs re-upload"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-200"
              disabled={isSubmitting}
            />
            <p className="mt-1 text-xs text-slate-500">
              The current stage ({order.stageLabel}) will be saved so staff can resume right where
              it left off.
            </p>
          </div>

          {displayedError && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {displayedError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onCancel}
              disabled={isSubmitting}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-50"
            >
              {isSubmitting ? "Saving..." : "Confirm Hold"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
