import type { OrderStage } from "@/lib/dates";

export type HistoryAction = "ADVANCE" | "HOLD" | "RESUME";

export const STAGE_SEQUENCE = [
  "RECEIVED",
  "DOCS_CHECKED",
  "SUBMITTED",
  "ISSUED",
  "DELIVERED",
] as const;

export type SequentialStage = (typeof STAGE_SEQUENCE)[number];

export const STAGE_LABELS: Record<OrderStage, string> = {
  RECEIVED: "Received",
  DOCS_CHECKED: "Docs Checked",
  SUBMITTED: "Submitted",
  ISSUED: "Issued",
  DELIVERED: "Delivered",
  ON_HOLD: "On Hold",
};

export const CUSTOMER_STAGE_DESCRIPTIONS: Record<OrderStage, string> = {
  RECEIVED: "We have received your order and it is queued for our team to review.",
  DOCS_CHECKED: "Your documents have been verified and are being prepared for submission.",
  SUBMITTED: "Your application has been submitted to the issuing authority and is being processed.",
  ISSUED: "Your document has been issued and is being prepared for final delivery.",
  DELIVERED: "Your order is complete and has been delivered.",
  ON_HOLD: "Processing is currently paused while we wait for an update from you.",
};

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isSequentialStage(stage: OrderStage): stage is SequentialStage {
  return (STAGE_SEQUENCE as readonly string[]).includes(stage);
}

export function getNextStage(stage: OrderStage): SequentialStage | null {
  if (!isSequentialStage(stage)) {
    return null;
  }
  const index = STAGE_SEQUENCE.indexOf(stage);
  if (index < 0 || index >= STAGE_SEQUENCE.length - 1) {
    return null;
  }
  return STAGE_SEQUENCE[index + 1];
}

export interface TransitionOrderState {
  stage: OrderStage;
  heldFrom: OrderStage | null;
  holdReason: string | null;
}

export interface TransitionRequest {
  action: HistoryAction;
  changedBy: string;
  reason?: string | null;
  /** Optional guard if a caller attempts to jump directly to a specific stage. */
  targetStage?: OrderStage | null;
}

export interface ValidatedTransition {
  action: HistoryAction;
  fromStage: OrderStage;
  toStage: OrderStage;
  nextHeldFrom: OrderStage | null;
  nextHoldReason: string | null;
  stageSince: string;
  reason: string | null;
  changedBy: string;
}

export type TransitionResult =
  | { ok: true; data: ValidatedTransition }
  | { ok: false; status: 400 | 409; error: string };

export function validateTransition(
  order: TransitionOrderState,
  input: TransitionRequest,
  today: string
): TransitionResult {
  const changedBy = input.changedBy.trim();
  if (!changedBy) {
    return {
      ok: false,
      status: 400,
      error: "Staff name (changedBy) is required to record this change.",
    };
  }

  if (order.stage === "DELIVERED") {
    return {
      ok: false,
      status: 409,
      error: "Delivered orders are final and cannot be changed.",
    };
  }

  const trimmedReason = typeof input.reason === "string" ? input.reason.trim() : "";

  if (input.action === "ADVANCE") {
    if (order.stage === "ON_HOLD") {
      return {
        ok: false,
        status: 409,
        error: "Cannot advance an order while it is on hold. Resume it first.",
      };
    }

    const nextStage = getNextStage(order.stage);
    if (!nextStage) {
      return {
        ok: false,
        status: 409,
        error: `Cannot advance order from stage ${order.stage}.`,
      };
    }

    if (input.targetStage && input.targetStage !== nextStage) {
      return {
        ok: false,
        status: 409,
        error: `Illegal stage transition from ${order.stage} to ${input.targetStage}. Only ${nextStage} is allowed next.`,
      };
    }

    return {
      ok: true,
      data: {
        action: "ADVANCE",
        fromStage: order.stage,
        toStage: nextStage,
        nextHeldFrom: null,
        nextHoldReason: null,
        stageSince: today,
        reason: trimmedReason.length > 0 ? trimmedReason : null,
        changedBy,
      },
    };
  }

  if (input.action === "HOLD") {
    if (order.stage === "ON_HOLD") {
      return {
        ok: false,
        status: 409,
        error: "Order is already on hold.",
      };
    }

    if (input.targetStage && input.targetStage !== "ON_HOLD") {
      return {
        ok: false,
        status: 409,
        error: `HOLD action must transition to ON_HOLD, not ${input.targetStage}.`,
      };
    }

    if (!trimmedReason) {
      return {
        ok: false,
        status: 400,
        error: "A non-empty reason is required to place an order on hold.",
      };
    }

    return {
      ok: true,
      data: {
        action: "HOLD",
        fromStage: order.stage,
        toStage: "ON_HOLD",
        nextHeldFrom: order.stage,
        nextHoldReason: trimmedReason,
        stageSince: today,
        reason: trimmedReason,
        changedBy,
      },
    };
  }

  if (input.action === "RESUME") {
    if (order.stage !== "ON_HOLD") {
      return {
        ok: false,
        status: 409,
        error: "Only orders currently on hold can be resumed.",
      };
    }

    if (!order.heldFrom || !isSequentialStage(order.heldFrom) || order.heldFrom === "DELIVERED") {
      return {
        ok: false,
        status: 409,
        error: "Cannot resume order because its previous stage (heldFrom) is missing or invalid.",
      };
    }

    if (input.targetStage && input.targetStage !== order.heldFrom) {
      return {
        ok: false,
        status: 409,
        error: `RESUME must restore previous stage ${order.heldFrom}, not ${input.targetStage}.`,
      };
    }

    return {
      ok: true,
      data: {
        action: "RESUME",
        fromStage: "ON_HOLD",
        toStage: order.heldFrom,
        nextHeldFrom: null,
        nextHoldReason: null,
        stageSince: today,
        reason: trimmedReason.length > 0 ? trimmedReason : null,
        changedBy,
      },
    };
  }

  return {
    ok: false,
    status: 400,
    error: `Unsupported action "${String(input.action)}".`,
  };
}
