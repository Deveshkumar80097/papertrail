import {
  getDueDate,
  getRiskStatus,
  isNeededByBeforeDue,
  workingDaysBetween,
  type OrderStage,
  type RiskStatus,
  type ServiceType,
} from "@/lib/dates";

export interface PriorityOrderInput {
  reference: string;
  service: ServiceType;
  receivedOn: string;
  stage: OrderStage;
  stageSince: string;
  neededBy: string | null;
}

export interface PriorityFactor {
  label: string;
  points: number;
}

export interface RankedOrder<T extends PriorityOrderInput> {
  order: T;
  rank: number;
  score: number;
  dueDate: string;
  riskStatus: RiskStatus;
  daysInStage: number;
  neededByBeforeDue: boolean;
  primaryReason: string;
  factors: PriorityFactor[];
}

export function rankOrdersForToday<T extends PriorityOrderInput>(
  orders: readonly T[],
  today: string,
  limit = 10
): RankedOrder<T>[] {
  if (limit <= 0) {
    return [];
  }

  const scored: Omit<RankedOrder<T>, "rank">[] = [];

  for (const order of orders) {
    if (order.stage === "DELIVERED") {
      continue;
    }

    const dueDate = getDueDate(order.receivedOn, order.service);
    const riskStatus = getRiskStatus(order.stage, dueDate, today);
    const wdToDue = workingDaysBetween(today, dueDate);
    const daysInStage = Math.max(0, workingDaysBetween(order.stageSince, today));
    const neededBeforeDue = isNeededByBeforeDue(order.neededBy, dueDate);
    const isOnHold = order.stage === "ON_HOLD";

    const factors: PriorityFactor[] = [];
    const reasonParts: string[] = [];

    // 1. Actionability: active work outranks orders waiting on the customer.
    if (!isOnHold) {
      factors.push({ label: "Actionable now", points: 40 });
    } else if (daysInStage >= 3) {
      const nudgePoints = daysInStage >= 6 ? 25 : 15;
      factors.push({ label: `Stale hold (${daysInStage} wd) — follow up`, points: nudgePoints });
      reasonParts.push(`On hold ${daysInStage} wd (follow-up nudge)`);
    } else {
      reasonParts.push("On hold (waiting on customer)");
    }

    // 2. SLA urgency relative to APP_TODAY.
    if (riskStatus === "LATE") {
      const overdueWd = Math.max(1, -wdToDue);
      const overdueBonus = Math.min(overdueWd * 5, 25);
      factors.push({ label: `Late by ${overdueWd} wd`, points: 50 + overdueBonus });
      reasonParts.push(`Late by ${overdueWd} wd`);
    } else if (riskStatus === "AT_RISK") {
      const proximityBonus = (2 - Math.max(0, Math.min(2, wdToDue))) * 5;
      factors.push({
        label: wdToDue === 0 ? "Due today" : `Due in ${wdToDue} wd`,
        points: 30 + proximityBonus,
      });
      reasonParts.push(wdToDue === 0 ? "Due today" : `Due in ${wdToDue} wd`);
    }

    // 3. Tight customer neededBy date earlier than SLA due date.
    if (neededBeforeDue && order.neededBy) {
      const wdToNeeded = workingDaysBetween(today, order.neededBy);
      let points = 5;
      if (wdToNeeded <= 0) {
        points = 28;
      } else if (wdToNeeded <= 2) {
        points = 22;
      } else if (wdToNeeded <= 5) {
        points = 12;
      }
      factors.push({ label: `Needed by ${order.neededBy} (before SLA)`, points });
      reasonParts.push(`Needed ${order.neededBy} (< SLA)`);
    }

    // 4. Time stuck in current stage (active orders only).
    if (!isOnHold && daysInStage > 0) {
      const stalePoints = Math.min(daysInStage * 2, 16);
      factors.push({ label: `In stage ${daysInStage} wd`, points: stalePoints });
      if (reasonParts.length < 2 && daysInStage >= 3) {
        reasonParts.push(`In stage ${daysInStage} wd`);
      }
    }

    // 5. Quick wins near completion.
    if (order.stage === "ISSUED") {
      factors.push({ label: "Ready to deliver (ISSUED)", points: 12 });
      reasonParts.push("Quick win: ready to deliver");
    } else if (order.stage === "SUBMITTED") {
      factors.push({ label: "Already submitted", points: 4 });
    }

    if (reasonParts.length === 0) {
      reasonParts.push("On track — keep moving");
    }

    const score = factors.reduce((sum, factor) => sum + factor.points, 0);

    scored.push({
      order,
      score,
      dueDate,
      riskStatus,
      daysInStage,
      neededByBeforeDue: neededBeforeDue,
      primaryReason: reasonParts.slice(0, 2).join(" · "),
      factors,
    });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;

    const aHold = a.order.stage === "ON_HOLD" ? 1 : 0;
    const bHold = b.order.stage === "ON_HOLD" ? 1 : 0;
    if (aHold !== bHold) return aHold - bHold;

    if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);

    const aNeed = a.order.neededBy ?? "9999-12-31";
    const bNeed = b.order.neededBy ?? "9999-12-31";
    if (aNeed !== bNeed) return aNeed.localeCompare(bNeed);

    if (a.order.receivedOn !== b.order.receivedOn) {
      return a.order.receivedOn.localeCompare(b.order.receivedOn);
    }

    return a.order.reference.localeCompare(b.order.reference);
  });

  return scored.slice(0, limit).map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));
}
