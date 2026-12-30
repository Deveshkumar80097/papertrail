import type { Order, OrderHistory } from "@prisma/client";
import { getAppToday } from "@/lib/config";
import {
  getDueDate,
  getRiskStatus,
  isNeededByBeforeDue,
  SERVICE_LABELS,
  workingDaysBetween,
  type OrderStage,
  type RiskStatus,
  type ServiceType,
} from "@/lib/dates";
import { findDuplicateReferences } from "@/lib/duplicates";
import { rankOrdersForToday, type PriorityFactor } from "@/lib/priority";
import { prisma } from "@/lib/prisma";
import {
  CUSTOMER_STAGE_DESCRIPTIONS,
  getNextStage,
  normalizeEmail,
  STAGE_LABELS,
  validateTransition,
  type HistoryAction,
  type TransitionRequest,
} from "@/lib/workflow";

export interface OpsOrderDto {
  reference: string;
  customerName: string;
  email: string;
  service: ServiceType;
  serviceLabel: string;
  receivedOn: string;
  stage: OrderStage;
  stageLabel: string;
  stageSince: string;
  neededBy: string | null;
  heldFrom: OrderStage | null;
  holdReason: string | null;
  dueDate: string;
  riskStatus: RiskStatus;
  daysInStage: number;
  neededByBeforeDue: boolean;
  isPossibleDuplicate: boolean;
  duplicateOf: string[];
  nextStage: OrderStage | null;
  // Populated when view=top10
  rank?: number;
  score?: number;
  primaryReason?: string;
  factors?: PriorityFactor[];
}

export interface OrderHistoryDto {
  id: number;
  action: HistoryAction;
  fromStage: OrderStage;
  fromStageLabel: string;
  toStage: OrderStage;
  toStageLabel: string;
  reason: string | null;
  changedBy: string;
  changedAt: string;
}

/** Strict allow-list DTO for the public customer status endpoint (/track). */
export interface CustomerOrderDto {
  reference: string;
  customerName: string;
  service: ServiceType;
  serviceLabel: string;
  receivedOn: string;
  stage: OrderStage;
  stageLabel: string;
  stageDescription: string;
  progressStage: Exclude<OrderStage, "ON_HOLD">;
  isOnHold: boolean;
  isDelivered: boolean;
  holdMessage: string | null;
  estimatedCompletionDate: string;
}

export interface OrdersListCounts {
  total: number;
  open: number;
  late: number;
  atRisk: number;
  onHold: number;
  duplicates: number;
}

export interface OrdersListFilters {
  stage?: OrderStage;
  risk?: RiskStatus;
  view?: "all" | "top10";
}

const DEFAULT_NULL_HOLD_MESSAGE =
  "Your order is currently on hold. Please contact support for details on what we need to continue.";

export function normalizeReference(reference: string): string {
  return reference.trim().toUpperCase();
}

export function toOpsOrderDto(
  order: Order,
  today: string,
  duplicateMap: ReadonlyMap<string, string[]>
): OpsOrderDto {
  const dueDate = getDueDate(order.receivedOn, order.service);
  const riskStatus = getRiskStatus(order.stage, dueDate, today);
  const daysInStage = Math.max(0, workingDaysBetween(order.stageSince, today));
  const duplicateOf = duplicateMap.get(order.reference) ?? [];

  return {
    reference: order.reference,
    customerName: order.customerName,
    email: order.email,
    service: order.service,
    serviceLabel: SERVICE_LABELS[order.service],
    receivedOn: order.receivedOn,
    stage: order.stage,
    stageLabel: STAGE_LABELS[order.stage],
    stageSince: order.stageSince,
    neededBy: order.neededBy,
    heldFrom: order.heldFrom,
    holdReason: order.holdReason,
    dueDate,
    riskStatus,
    daysInStage,
    neededByBeforeDue: isNeededByBeforeDue(order.neededBy, dueDate),
    isPossibleDuplicate: duplicateOf.length > 0,
    duplicateOf,
    nextStage: getNextStage(order.stage),
  };
}

export function toOrderHistoryDto(entry: OrderHistory): OrderHistoryDto {
  return {
    id: entry.id,
    action: entry.action,
    fromStage: entry.fromStage,
    fromStageLabel: STAGE_LABELS[entry.fromStage],
    toStage: entry.toStage,
    toStageLabel: STAGE_LABELS[entry.toStage],
    reason: entry.reason,
    changedBy: entry.changedBy,
    changedAt: entry.changedAt.toISOString(),
  };
}

export function toCustomerOrderDto(order: Order): CustomerOrderDto {
  const isOnHold = order.stage === "ON_HOLD";
  const isDelivered = order.stage === "DELIVERED";
  const progressStage: Exclude<OrderStage, "ON_HOLD"> =
    order.stage === "ON_HOLD"
      ? order.heldFrom && order.heldFrom !== "ON_HOLD"
        ? order.heldFrom
        : "RECEIVED"
      : order.stage;

  const trimmedHoldReason = order.holdReason?.trim() ?? "";
  const holdMessage = isOnHold
    ? trimmedHoldReason.length > 0
      ? trimmedHoldReason
      : DEFAULT_NULL_HOLD_MESSAGE
    : null;

  return {
    reference: order.reference,
    customerName: order.customerName,
    service: order.service,
    serviceLabel: SERVICE_LABELS[order.service],
    receivedOn: order.receivedOn,
    stage: order.stage,
    stageLabel: STAGE_LABELS[order.stage],
    stageDescription: CUSTOMER_STAGE_DESCRIPTIONS[order.stage],
    progressStage,
    isOnHold,
    isDelivered,
    holdMessage,
    estimatedCompletionDate: getDueDate(order.receivedOn, order.service),
  };
}

export async function listOpsOrders(filters: OrdersListFilters = {}): Promise<{
  today: string;
  counts: OrdersListCounts;
  orders: OpsOrderDto[];
}> {
  const today = getAppToday();
  const allRows = await prisma.order.findMany({
    orderBy: [{ receivedOn: "asc" }, { reference: "asc" }],
  });

  // Always compute duplicate flags across the full dataset before any filtering.
  const duplicateMap = findDuplicateReferences(allRows);
  const allDtos = allRows.map((row) => toOpsOrderDto(row, today, duplicateMap));

  const counts: OrdersListCounts = {
    total: allDtos.length,
    open: allDtos.filter((o) => o.stage !== "DELIVERED").length,
    late: allDtos.filter((o) => o.riskStatus === "LATE").length,
    atRisk: allDtos.filter((o) => o.riskStatus === "AT_RISK").length,
    onHold: allDtos.filter((o) => o.stage === "ON_HOLD").length,
    duplicates: allDtos.filter((o) => o.isPossibleDuplicate).length,
  };

  if (filters.view === "top10") {
    const ranked = rankOrdersForToday(allDtos, today, 10);
    const rankedDtos = ranked.map((item) => ({
      ...item.order,
      rank: item.rank,
      score: item.score,
      primaryReason: item.primaryReason,
      factors: item.factors,
    }));

    const filteredRanked = rankedDtos.filter((o) => {
      if (filters.stage && o.stage !== filters.stage) return false;
      if (filters.risk && o.riskStatus !== filters.risk) return false;
      return true;
    });

    return { today, counts, orders: filteredRanked };
  }

  const filtered = allDtos.filter((o) => {
    if (filters.stage && o.stage !== filters.stage) return false;
    if (filters.risk && o.riskStatus !== filters.risk) return false;
    return true;
  });

  // Surface urgent items first in default list view.
  const riskOrder: Record<RiskStatus, number> = {
    LATE: 0,
    AT_RISK: 1,
    ON_TRACK: 2,
    COMPLETED: 3,
  };
  filtered.sort((a, b) => {
    if (riskOrder[a.riskStatus] !== riskOrder[b.riskStatus]) {
      return riskOrder[a.riskStatus] - riskOrder[b.riskStatus];
    }
    if (a.dueDate !== b.dueDate) {
      return a.dueDate.localeCompare(b.dueDate);
    }
    return a.reference.localeCompare(b.reference);
  });

  return { today, counts, orders: filtered };
}

export async function getOpsOrderDetail(reference: string): Promise<{
  today: string;
  order: OpsOrderDto;
  history: OrderHistoryDto[];
} | null> {
  const today = getAppToday();
  const normalizedRef = normalizeReference(reference);
  const allRows = await prisma.order.findMany({
    select: { reference: true, email: true, service: true, receivedOn: true },
  });
  const duplicateMap = findDuplicateReferences(allRows);

  const row = await prisma.order.findUnique({
    where: { reference: normalizedRef },
    include: {
      history: {
        orderBy: [{ changedAt: "desc" }, { id: "desc" }],
      },
    },
  });

  if (!row) {
    return null;
  }

  return {
    today,
    order: toOpsOrderDto(row, today, duplicateMap),
    history: row.history.map(toOrderHistoryDto),
  };
}

export type TransitionOrderOutcome =
  | { ok: true; order: OpsOrderDto; historyEntry: OrderHistoryDto }
  | { ok: false; status: 400 | 404 | 409; error: string };

export async function transitionOrder(
  reference: string,
  input: TransitionRequest
): Promise<TransitionOrderOutcome> {
  const today = getAppToday();
  const normalizedRef = normalizeReference(reference);

  const txResult = await prisma.$transaction(async (tx) => {
    const existing = await tx.order.findUnique({
      where: { reference: normalizedRef },
    });

    if (!existing) {
      return { ok: false as const, status: 404 as const, error: "Order not found." };
    }

    const validation = validateTransition(
      {
        stage: existing.stage,
        heldFrom: existing.heldFrom,
        holdReason: existing.holdReason,
      },
      input,
      today
    );

    if (!validation.ok) {
      return {
        ok: false as const,
        status: validation.status,
        error: validation.error,
      };
    }

    const updatedOrder = await tx.order.update({
      where: { id: existing.id },
      data: {
        stage: validation.data.toStage,
        stageSince: validation.data.stageSince,
        heldFrom: validation.data.nextHeldFrom,
        holdReason: validation.data.nextHoldReason,
      },
    });

    const historyEntry = await tx.orderHistory.create({
      data: {
        orderId: existing.id,
        action: validation.data.action,
        fromStage: validation.data.fromStage,
        toStage: validation.data.toStage,
        reason: validation.data.reason,
        changedBy: validation.data.changedBy,
      },
    });

    return { ok: true as const, updatedOrder, historyEntry };
  });

  if (!txResult.ok) {
    return txResult;
  }

  const allRows = await prisma.order.findMany({
    select: { reference: true, email: true, service: true, receivedOn: true },
  });
  const duplicateMap = findDuplicateReferences(allRows);

  return {
    ok: true,
    order: toOpsOrderDto(txResult.updatedOrder, today, duplicateMap),
    historyEntry: toOrderHistoryDto(txResult.historyEntry),
  };
}

export async function lookupCustomerOrder(
  reference: string,
  email: string
): Promise<CustomerOrderDto | null> {
  const normalizedRef = normalizeReference(reference);
  const normalizedEmail = normalizeEmail(email);

  const row = await prisma.order.findUnique({
    where: { reference: normalizedRef },
  });

  if (!row) {
    return null;
  }

  // Compare in code so mixed case and trailing spaces in stored data (e.g. PT-1003) still match.
  if (normalizeEmail(row.email) !== normalizedEmail) {
    return null;
  }

  return toCustomerOrderDto(row);
}
