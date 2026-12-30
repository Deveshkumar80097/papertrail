"use client";

import Link from "next/link";
import { useState } from "react";
import type { CustomerOrderView } from "@/components/types";
import { formatDisplayDate } from "@/lib/dates";
import { STAGE_LABELS, STAGE_SEQUENCE } from "@/lib/workflow";

export function CustomerTracker() {
  const [reference, setReference] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [order, setOrder] = useState<CustomerOrderView | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmedRef = reference.trim();
    const trimmedEmail = email.trim();

    if (!trimmedRef || !trimmedEmail) {
      setError("Please enter both your order reference and email address.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/customer/lookup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          reference: trimmedRef,
          email: trimmedEmail,
        }),
      });

      const data = (await res.json()) as { order?: CustomerOrderView; error?: string };
      if (!res.ok || !data.order) {
        setOrder(null);
        setError(data.error ?? "Order not found.");
        return;
      }

      setOrder(data.order);
    } catch {
      setOrder(null);
      setError("Unable to check your order right now. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function handleReset() {
    setOrder(null);
    setError(null);
  }

  const activeStepIndex = order ? STAGE_SEQUENCE.indexOf(order.progressStage) : -1;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-sm font-bold text-white">
              PT
            </span>
            <div>
              <h1 className="text-lg font-semibold leading-tight tracking-tight text-slate-900">
                PaperTrail
              </h1>
              <p className="text-xs text-slate-500">Order Status Tracker</p>
            </div>
          </div>
          <Link
            href="/"
            className="text-xs font-medium text-slate-500 underline-offset-4 hover:text-slate-800 hover:underline"
          >
            Ops dashboard →
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        {!order ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
              Track your order
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Enter your order reference and the email address used when you placed your order to
              see its latest progress.
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="track-reference"
                  className="block text-sm font-medium text-slate-700"
                >
                  Order reference
                </label>
                <input
                  id="track-reference"
                  type="text"
                  value={reference}
                  onChange={(event) => {
                    setReference(event.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="e.g. PT-1003"
                  autoComplete="off"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-200"
                  disabled={loading}
                />
              </div>

              <div>
                <label
                  htmlFor="track-email"
                  className="block text-sm font-medium text-slate-700"
                >
                  Email address
                </label>
                <input
                  id="track-email"
                  type="text"
                  inputMode="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="you@example.com"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-200"
                  disabled={loading}
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 sm:w-auto sm:px-6"
              >
                {loading ? "Checking status..." : "Check status"}
              </button>
            </form>
          </section>
        ) : (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
              <div>
                <p className="font-mono text-xs font-medium uppercase tracking-wide text-slate-500">
                  {order.reference}
                </p>
                <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
                  {order.serviceLabel}
                </h2>
                <p className="mt-1 text-sm text-slate-600">For {order.customerName}</p>
              </div>
              <span
                className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${
                  order.isOnHold
                    ? "bg-amber-50 text-amber-800 ring-amber-300"
                    : order.isDelivered
                      ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
                      : "bg-sky-50 text-sky-700 ring-sky-200"
                }`}
              >
                {order.stageLabel}
              </span>
            </div>

            {order.isOnHold && order.holdMessage && (
              <div
                role="status"
                className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
              >
                <p className="font-semibold">Action needed — your order is paused</p>
                <p className="mt-1 text-amber-900">{order.holdMessage}</p>
              </div>
            )}

            <div className="mt-6">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Progress
              </p>
              <ol className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-5 sm:gap-2">
                {STAGE_SEQUENCE.map((step, index) => {
                  const isCompleted =
                    order.isDelivered || index < activeStepIndex;
                  const isCurrent =
                    !order.isDelivered && index === activeStepIndex;
                  const isPausedHere = order.isOnHold && isCurrent;

                  return (
                    <li key={step} className="flex items-center gap-3 sm:flex-col sm:items-start sm:gap-2">
                      <div className="flex w-full items-center gap-2">
                        <span
                          className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                            isPausedHere
                              ? "bg-amber-500 text-white"
                              : isCompleted
                                ? "bg-emerald-600 text-white"
                                : isCurrent
                                  ? "bg-slate-900 text-white"
                                  : "bg-slate-200 text-slate-500"
                          }`}
                        >
                          {isCompleted ? "✓" : isPausedHere ? "!" : index + 1}
                        </span>
                        {index < STAGE_SEQUENCE.length - 1 && (
                          <span
                            className={`hidden h-0.5 flex-1 sm:block ${
                              isCompleted ? "bg-emerald-500" : "bg-slate-200"
                            }`}
                          />
                        )}
                      </div>
                      <span
                        className={`text-xs ${
                          isPausedHere
                            ? "font-semibold text-amber-800"
                            : isCurrent || isCompleted
                              ? "font-semibold text-slate-900"
                              : "text-slate-400"
                        }`}
                      >
                        {STAGE_LABELS[step]}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>

            <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <p className="text-sm leading-relaxed text-slate-800">
                {order.stageDescription}
              </p>
              <dl className="mt-4 grid grid-cols-1 gap-4 border-t border-slate-200/80 pt-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-medium text-slate-500">Order received</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {formatDisplayDate(order.receivedOn)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">
                    {order.isDelivered ? "Order status" : "Estimated completion"}
                  </dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {order.isDelivered
                      ? "Delivered"
                      : formatDisplayDate(order.estimatedCompletionDate)}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleReset}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Check another order
              </button>
              <p className="text-xs text-slate-400">
                Questions? Quote reference <span className="font-mono">{order.reference}</span> when
                contacting support.
              </p>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
