"use client";

import { useEffect, useState } from "react";
import { DuplicateBadge, RiskBadge, StageBadge } from "@/components/OrderBadges";
import type { OpsOrder, OrderDetailResponse, OrderHistoryItem } from "@/components/types";
import { formatDisplayDate } from "@/lib/dates";
import { STAGE_LABELS } from "@/lib/workflow";

interface OrderHistoryDrawerProps {
  reference: string | null;
  refreshKey: number;
  onClose: () => void;
}

const ACTION_BADGE_STYLES = {
  ADVANCE: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  HOLD: "bg-amber-50 text-amber-800 ring-amber-200",
  RESUME: "bg-emerald-50 text-emerald-700 ring-emerald-200",
};

function formatTimestamp(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function OrderHistoryDrawer({
  reference,
  refreshKey,
  onClose,
}: OrderHistoryDrawerProps) {
  const [order, setOrder] = useState<OpsOrder | null>(null);
  const [history, setHistory] = useState<OrderHistoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!reference) return;

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch(`/api/orders/${encodeURIComponent(reference)}`, { cache: "no-store" })
      .then(async (res) => {
        const data = (await res.json()) as OrderDetailResponse & { error?: string };
        if (!res.ok) {
          throw new Error(data.error ?? "Failed to load order details.");
        }
        if (!cancelled) {
          setOrder(data.order);
          setHistory(data.history);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load order details.");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [reference, refreshKey]);

  useEffect(() => {
    if (!reference) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [reference, onClose]);

  if (!reference) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-slate-900/35 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="history-drawer-title"
    >
      <aside
        className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Order History
            </p>
            <h2
              id="history-drawer-title"
              className="mt-0.5 font-mono text-xl font-semibold text-slate-900"
            >
              {reference}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-2.5 py-1.5 text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close history drawer"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {loading && <p className="text-sm text-slate-500">Loading order details...</p>}

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          {!loading && !error && order && (
            <div className="space-y-6">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <StageBadge stage={order.stage} />
                  <RiskBadge risk={order.riskStatus} />
                  {order.isPossibleDuplicate && (
                    <DuplicateBadge duplicateOf={order.duplicateOf} />
                  )}
                </div>

                <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                  <div>
                    <dt className="text-xs font-medium text-slate-500">Customer</dt>
                    <dd className="mt-0.5 font-medium text-slate-900">{order.customerName}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-slate-500">Service</dt>
                    <dd className="mt-0.5 text-slate-800">{order.serviceLabel}</dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-xs font-medium text-slate-500">Email (stored)</dt>
                    <dd className="mt-0.5 break-all font-mono text-xs text-slate-700">
                      {order.email}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-slate-500">Received</dt>
                    <dd className="mt-0.5 text-slate-800">{formatDisplayDate(order.receivedOn)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-slate-500">SLA Due Date</dt>
                    <dd className="mt-0.5 font-medium text-slate-900">
                      {formatDisplayDate(order.dueDate)}
                    </dd>
                  </div>
                  {order.neededBy && (
                    <div className="col-span-2">
                      <dt className="text-xs font-medium text-slate-500">Customer needed by</dt>
                      <dd className="mt-0.5 flex flex-wrap items-center gap-2 text-slate-800">
                        <span>{formatDisplayDate(order.neededBy)}</span>
                        {order.neededByBeforeDue && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-800">
                            Earlier than SLA due date
                          </span>
                        )}
                      </dd>
                    </div>
                  )}
                  {order.stage === "ON_HOLD" && (
                    <div className="col-span-2 rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                      <dt className="text-xs font-semibold text-amber-900">Hold details</dt>
                      <dd className="mt-1 space-y-1 text-xs text-amber-900">
                        <p>
                          Held from:{" "}
                          <span className="font-medium">
                            {order.heldFrom ? STAGE_LABELS[order.heldFrom] : "Unknown"}
                          </span>
                        </p>
                        <p>
                          Reason:{" "}
                          {order.holdReason ? (
                            <span className="font-medium">{order.holdReason}</span>
                          ) : (
                            <span className="italic text-amber-700">No reason recorded</span>
                          )}
                        </p>
                      </dd>
                    </div>
                  )}
                  {order.isPossibleDuplicate && (
                    <div className="col-span-2 rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-xs text-orange-800">
                      Matches {order.duplicateOf.join(", ")} on email, service, and received date.
                      Both orders are intentionally preserved for ops review.
                    </div>
                  )}
                </dl>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Audit Timeline ({history.length})
                </h3>
                {history.length === 0 ? (
                  <p className="mt-3 rounded-lg border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-slate-500">
                    No history recorded yet. Changes made in the dashboard will appear here.
                  </p>
                ) : (
                  <ol className="mt-3 space-y-3">
                    {history.map((entry) => (
                      <li
                        key={entry.id}
                        className="rounded-lg border border-slate-200 bg-white p-3.5 text-sm shadow-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${ACTION_BADGE_STYLES[entry.action]}`}
                          >
                            {entry.action}
                          </span>
                          <span className="text-xs text-slate-500">
                            {formatTimestamp(entry.changedAt)}
                          </span>
                        </div>
                        <p className="mt-2 font-medium text-slate-900">
                          {entry.fromStageLabel} → {entry.toStageLabel}
                        </p>
                        {entry.reason && (
                          <p className="mt-1 text-slate-700">&ldquo;{entry.reason}&rdquo;</p>
                        )}
                        <p className="mt-1.5 text-xs text-slate-500">
                          By <span className="font-medium text-slate-700">{entry.changedBy}</span>
                        </p>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
