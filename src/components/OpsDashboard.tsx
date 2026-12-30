"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { HoldModal } from "@/components/HoldModal";
import { DuplicateBadge, RiskBadge, StageBadge } from "@/components/OrderBadges";
import { OrderHistoryDrawer } from "@/components/OrderHistoryDrawer";
import type { OpsOrder, OrdersCounts, OrdersResponse } from "@/components/types";
import { formatDisplayDate, type OrderStage, type RiskStatus } from "@/lib/dates";
import { STAGE_LABELS, type HistoryAction } from "@/lib/workflow";

const ACTING_AS_STORAGE_KEY = "papertrail.actingAs";

const STAGE_OPTIONS: Array<{ value: "" | OrderStage; label: string }> = [
  { value: "", label: "All stages" },
  { value: "RECEIVED", label: "Received" },
  { value: "DOCS_CHECKED", label: "Docs Checked" },
  { value: "SUBMITTED", label: "Submitted" },
  { value: "ISSUED", label: "Issued" },
  { value: "DELIVERED", label: "Delivered" },
  { value: "ON_HOLD", label: "On Hold" },
];

const RISK_OPTIONS: Array<{ value: "" | RiskStatus; label: string }> = [
  { value: "", label: "All statuses" },
  { value: "LATE", label: "Late" },
  { value: "AT_RISK", label: "At Risk" },
  { value: "ON_TRACK", label: "On Track" },
  { value: "COMPLETED", label: "Completed" },
];

const EMPTY_COUNTS: OrdersCounts = {
  total: 0,
  open: 0,
  late: 0,
  atRisk: 0,
  onHold: 0,
  duplicates: 0,
};

interface FeedbackBanner {
  type: "success" | "error";
  message: string;
}

export function OpsDashboard() {
  const [orders, setOrders] = useState<OpsOrder[]>([]);
  const [counts, setCounts] = useState<OrdersCounts>(EMPTY_COUNTS);
  const [today, setToday] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<"all" | "top10">("all");
  const [stageFilter, setStageFilter] = useState<"" | OrderStage>("");
  const [riskFilter, setRiskFilter] = useState<"" | RiskStatus>("");
  const [actingAs, setActingAs] = useState("");
  const [actingAsError, setActingAsError] = useState(false);

  const [busyReference, setBusyReference] = useState<string | null>(null);
  const [holdTarget, setHoldTarget] = useState<OpsOrder | null>(null);
  const [holdServerError, setHoldServerError] = useState<string | null>(null);
  const [historyReference, setHistoryReference] = useState<string | null>(null);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);

  const actingAsInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(ACTING_AS_STORAGE_KEY);
      if (saved) setActingAs(saved);
    } catch {
      // Ignore storage access errors in restricted browsing contexts.
    }
  }, []);

  const handleActingAsChange = (value: string) => {
    setActingAs(value);
    if (actingAsError && value.trim()) {
      setActingAsError(false);
    }
    try {
      window.localStorage.setItem(ACTING_AS_STORAGE_KEY, value);
    } catch {
      // Ignore storage access errors.
    }
  };

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    const params = new URLSearchParams();
    if (viewMode === "top10") params.set("view", "top10");
    if (stageFilter) params.set("stage", stageFilter);
    if (riskFilter) params.set("risk", riskFilter);
    const query = params.toString();

    try {
      const res = await fetch(`/api/orders${query ? `?${query}` : ""}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as OrdersResponse & { error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to load orders.");
      }
      setToday(data.today);
      setCounts(data.counts);
      setOrders(data.orders);
    } catch (err: unknown) {
      setFetchError(err instanceof Error ? err.message : "Failed to load orders.");
    } finally {
      setLoading(false);
    }
  }, [viewMode, stageFilter, riskFilter]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  function requireStaffName(): string | null {
    const trimmed = actingAs.trim();
    if (!trimmed) {
      setActingAsError(true);
      setFeedback({
        type: "error",
        message: 'Enter your name in "Acting as" before updating an order.',
      });
      actingAsInputRef.current?.focus();
      return null;
    }
    setActingAsError(false);
    return trimmed;
  }

  async function submitTransition(
    order: OpsOrder,
    action: HistoryAction,
    reason?: string
  ): Promise<boolean> {
    const staffName = requireStaffName();
    if (!staffName) return false;

    setBusyReference(order.reference);
    setFeedback(null);
    if (action === "HOLD") {
      setHoldServerError(null);
    }

    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(order.reference)}/transition`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            action,
            changedBy: staffName,
            ...(reason !== undefined ? { reason } : {}),
          }),
        }
      );

      const data = (await res.json()) as { order?: OpsOrder; error?: string };
      if (!res.ok || !data.order) {
        const message = data.error ?? "Could not update order.";
        if (action === "HOLD") {
          setHoldServerError(message);
        }
        setFeedback({ type: "error", message: `${order.reference}: ${message}` });
        return false;
      }

      setFeedback({
        type: "success",
        message: `${order.reference} updated to ${data.order.stageLabel} by ${staffName}.`,
      });
      await fetchOrders();
      if (historyReference === order.reference) {
        setHistoryRefreshKey((k) => k + 1);
      }
      return true;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Network error while updating order.";
      if (action === "HOLD") {
        setHoldServerError(message);
      }
      setFeedback({ type: "error", message: `${order.reference}: ${message}` });
      return false;
    } finally {
      setBusyReference(null);
    }
  }

  const hasActiveFilters = stageFilter !== "" || riskFilter !== "";
  const isTop10 = viewMode === "top10";
  const columnCount = isTop10 ? 6 : 5;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6 lg:px-8">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-sm font-bold text-white">
                PT
              </span>
              <h1 className="text-xl font-semibold tracking-tight text-slate-900">PaperTrail</h1>
            </div>
            <p className="mt-1 text-sm text-slate-600">
              Operations dashboard — document service tracking &amp; stage workflow
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/track"
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900"
            >
              Customer tracker →
            </Link>
            {today && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-700">
                <span className="text-slate-500">Today:</span>{" "}
                <span className="font-semibold text-slate-900">{formatDisplayDate(today)}</span>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-end justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <div className="w-full sm:w-64">
            <label
              htmlFor="acting-as-input"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Acting as (your name)
            </label>
            <input
              ref={actingAsInputRef}
              id="acting-as-input"
              type="text"
              value={actingAs}
              onChange={(event) => handleActingAsChange(event.target.value)}
              placeholder="e.g. Maya Patel"
              className={`mt-1 w-full rounded-lg border px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                actingAsError
                  ? "border-red-400 bg-red-50/40 focus:border-red-500 focus:ring-red-200"
                  : "border-slate-300 bg-white focus:border-slate-500 focus:ring-slate-200"
              }`}
            />
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label
                htmlFor="stage-filter"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
              >
                Stage
              </label>
              <select
                id="stage-filter"
                value={stageFilter}
                onChange={(event) => setStageFilter(event.target.value as "" | OrderStage)}
                className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-200"
              >
                {STAGE_OPTIONS.map((option) => (
                  <option key={option.label} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="risk-filter"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
              >
                SLA Status
              </label>
              <select
                id="risk-filter"
                value={riskFilter}
                onChange={(event) => setRiskFilter(event.target.value as "" | RiskStatus)}
                className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-200"
              >
                {RISK_OPTIONS.map((option) => (
                  <option key={option.label} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setStageFilter("");
                  setRiskFilter("");
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <SummaryCard label="Open Orders" value={counts.open} tone="slate" />
          <SummaryCard label="Late" value={counts.late} tone="red" />
          <SummaryCard label="At Risk" value={counts.atRisk} tone="amber" />
          <SummaryCard label="On Hold" value={counts.onHold} tone="yellow" />
          <SummaryCard label="Duplicates" value={counts.duplicates} tone="orange" />
        </div>

        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Order queue view"
            className="inline-flex rounded-lg border border-slate-200 bg-white p-1 shadow-xs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={!isTop10}
              onClick={() => setViewMode("all")}
              className={`rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors ${
                !isTop10
                  ? "bg-slate-900 text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              All Orders
              <span
                className={`ml-2 rounded-full px-1.5 py-0.5 text-xs tabular-nums ${
                  !isTop10 ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                }`}
              >
                {counts.total}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isTop10}
              onClick={() => setViewMode("top10")}
              className={`rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors ${
                isTop10
                  ? "bg-slate-900 text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              Today&apos;s Top 10
              <span
                className={`ml-2 rounded-full px-1.5 py-0.5 text-xs tabular-nums ${
                  isTop10 ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                }`}
              >
                {Math.min(counts.open, 10)}
              </span>
            </button>
          </div>
          {isTop10 && hasActiveFilters && (
            <p className="text-xs text-slate-500">
              Filters are narrowing the ranked Top 10 list.
            </p>
          )}
        </div>

        {isTop10 && (
          <div className="mb-4 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-sm text-indigo-950">
            <p className="font-semibold">How Today&apos;s Top 10 is ranked</p>
            <p className="mt-0.5 text-xs leading-relaxed text-indigo-900/90">
              Open orders are scored transparently to help you pick the 10 highest-impact items
              first: actionable orders ahead of holds waiting on customers, SLA urgency (Late &gt;
              At Risk &gt; On Track), tight needed-by dates earlier than SLA, working days stuck in
              the current stage, and quick wins ready for delivery (Issued). Long-stale holds get a
              follow-up nudge so they don&apos;t go forgotten. Delivered orders are excluded.
            </p>
          </div>
        )}

        {feedback && (
          <div
            role="status"
            className={`mb-4 flex items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-sm ${
              feedback.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-red-200 bg-red-50 text-red-700"
            }`}
          >
            <span>{feedback.message}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-xs font-medium underline underline-offset-2 opacity-80 hover:opacity-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {fetchError && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {fetchError}
          </div>
        )}

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  {isTop10 && <th className="w-20 px-4 py-3">Rank</th>}
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Stage</th>
                  <th className="px-4 py-3">SLA &amp; Needed By</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {loading && (
                  <tr>
                    <td colSpan={columnCount} className="px-4 py-10 text-center text-sm text-slate-500">
                      Loading orders...
                    </td>
                  </tr>
                )}

                {!loading && orders.length === 0 && (
                  <tr>
                    <td colSpan={columnCount} className="px-4 py-10 text-center text-sm text-slate-500">
                      No orders match the current filters.
                    </td>
                  </tr>
                )}

                {!loading &&
                  orders.map((order) => {
                    const isBusy = busyReference === order.reference;
                    const isDelivered = order.stage === "DELIVERED";
                    const isOnHold = order.stage === "ON_HOLD";

                    return (
                      <tr
                        key={order.reference}
                        className="align-top transition-colors hover:bg-slate-50/70"
                      >
                        {isTop10 && (
                          <td className="px-4 py-3.5">
                            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold tabular-nums text-white">
                              {order.rank ?? "—"}
                            </span>
                            {typeof order.score === "number" && (
                              <div className="mt-1 text-[11px] font-medium tabular-nums text-slate-500">
                                {order.score} pts
                              </div>
                            )}
                          </td>
                        )}
                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-semibold text-slate-900">
                              {order.reference}
                            </span>
                            {order.isPossibleDuplicate && (
                              <DuplicateBadge duplicateOf={order.duplicateOf} />
                            )}
                          </div>
                          <div className="mt-0.5 font-medium text-slate-800">
                            {order.customerName}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500">
                            {order.serviceLabel} · Received {formatDisplayDate(order.receivedOn)}
                          </div>
                          {isTop10 && order.primaryReason && (
                            <div className="mt-2 rounded-md border border-indigo-100 bg-indigo-50/60 px-2.5 py-1.5 text-xs text-indigo-950">
                              <p className="font-medium">{order.primaryReason}</p>
                              {order.factors && order.factors.length > 0 && (
                                <details className="mt-1">
                                  <summary className="cursor-pointer select-none text-[11px] font-medium text-indigo-700 hover:text-indigo-900">
                                    Why this rank?
                                  </summary>
                                  <ul className="mt-1 space-y-0.5 text-[11px] text-indigo-900/90">
                                    {order.factors.map((factor) => (
                                      <li
                                        key={`${order.reference}-${factor.label}`}
                                        className="flex items-center justify-between gap-3"
                                      >
                                        <span>{factor.label}</span>
                                        <span className="font-mono font-medium tabular-nums">
                                          +{factor.points}
                                        </span>
                                      </li>
                                    ))}
                                  </ul>
                                </details>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3.5">
                          <StageBadge stage={order.stage} />
                          <div className="mt-1.5 text-xs text-slate-500">
                            {isDelivered
                              ? `Completed ${formatDisplayDate(order.stageSince)}`
                              : `${order.daysInStage} wd in stage`}
                          </div>
                          {isOnHold && (
                            <div className="mt-1.5 max-w-xs space-y-0.5 rounded-md border border-amber-200 bg-amber-50/70 px-2 py-1 text-xs text-amber-900">
                              <div>
                                Held from:{" "}
                                <span className="font-medium">
                                  {order.heldFrom ? STAGE_LABELS[order.heldFrom] : "Unknown"}
                                </span>
                              </div>
                              <div>
                                {order.holdReason ? (
                                  order.holdReason
                                ) : (
                                  <span className="italic text-amber-700">No reason recorded</span>
                                )}
                              </div>
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3.5">
                          <div className="font-medium text-slate-900">
                            Due {formatDisplayDate(order.dueDate)}
                          </div>
                          {order.neededBy ? (
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                              <span
                                className={
                                  order.neededByBeforeDue
                                    ? "font-medium text-amber-800"
                                    : "text-slate-500"
                                }
                              >
                                Needed {formatDisplayDate(order.neededBy)}
                              </span>
                              {order.neededByBeforeDue && (
                                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900">
                                  Before SLA
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="mt-1 text-xs text-slate-400">No needed-by date</div>
                          )}
                        </td>

                        <td className="px-4 py-3.5">
                          <RiskBadge risk={order.riskStatus} />
                        </td>

                        <td className="px-4 py-3.5 text-right">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {isDelivered ? (
                              <span className="px-2 py-1 text-xs font-medium text-slate-400">
                                Final
                              </span>
                            ) : isOnHold ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => submitTransition(order, "RESUME")}
                                className="rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                {isBusy ? "Saving..." : "Resume"}
                              </button>
                            ) : (
                              <>
                                {order.nextStage && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => submitTransition(order, "ADVANCE")}
                                    className="rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                                  >
                                    {isBusy
                                      ? "Saving..."
                                      : `Advance → ${STAGE_LABELS[order.nextStage]}`}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    if (!requireStaffName()) return;
                                    setHoldServerError(null);
                                    setHoldTarget(order);
                                  }}
                                  className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                                >
                                  Hold
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => setHistoryReference(order.reference)}
                              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              History
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>

        <p className="mt-3 text-xs text-slate-500">
          {isTop10 ? (
            <>
              Showing top {orders.length} of {counts.open} open orders
              {today ? ` ranked for ${formatDisplayDate(today)}` : ""}. Delivered orders are
              excluded.
            </>
          ) : (
            <>
              Showing {orders.length} of {counts.total} orders. Held orders keep their original SLA
              due date visible so urgent customer follow-ups stay on the radar.
            </>
          )}
        </p>
      </main>

      <HoldModal
        order={holdTarget}
        isSubmitting={holdTarget !== null && busyReference === holdTarget.reference}
        serverError={holdServerError}
        onCancel={() => {
          setHoldTarget(null);
          setHoldServerError(null);
        }}
        onConfirm={async (reason) => {
          if (!holdTarget) return;
          const ok = await submitTransition(holdTarget, "HOLD", reason);
          if (ok) {
            setHoldTarget(null);
            setHoldServerError(null);
          }
        }}
      />

      <OrderHistoryDrawer
        reference={historyReference}
        refreshKey={historyRefreshKey}
        onClose={() => setHistoryReference(null)}
      />
    </div>
  );
}

function SummaryCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "slate" | "red" | "amber" | "yellow" | "orange";
}) {
  const valueClass: Record<typeof tone, string> = {
    slate: "text-slate-900",
    red: "text-red-700",
    amber: "text-amber-700",
    yellow: "text-amber-800",
    orange: "text-orange-700",
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${valueClass[tone]}`}>{value}</p>
    </div>
  );
}
