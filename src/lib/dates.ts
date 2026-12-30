export type ServiceType = "POLICE_CERT" | "APOSTILLE" | "FINGERPRINT";
export type OrderStage =
  | "RECEIVED"
  | "DOCS_CHECKED"
  | "SUBMITTED"
  | "ISSUED"
  | "DELIVERED"
  | "ON_HOLD";
export type RiskStatus = "COMPLETED" | "LATE" | "AT_RISK" | "ON_TRACK";

export const SERVICE_TARGET_DAYS: Record<ServiceType, number> = {
  POLICE_CERT: 10,
  APOSTILLE: 7,
  FINGERPRINT: 3,
};

export const SERVICE_LABELS: Record<ServiceType, string> = {
  POLICE_CERT: "Police certificate",
  APOSTILLE: "Apostille",
  FINGERPRINT: "Fingerprinting",
};

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86_400_000;

export function parseIsoDateUtc(dateStr: string): Date {
  if (!ISO_DATE_RE.test(dateStr)) {
    throw new Error(`Invalid ISO date "${dateStr}". Expected YYYY-MM-DD.`);
  }
  const [year, month, day] = dateStr.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new Error(`Invalid calendar date "${dateStr}".`);
  }
  return date;
}

export function formatIsoDateUtc(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function isWorkingDay(dateStr: string): boolean {
  const dayOfWeek = parseIsoDateUtc(dateStr).getUTCDay();
  // Monday (1) through Friday (5); public holidays are intentionally ignored.
  return dayOfWeek >= 1 && dayOfWeek <= 5;
}

/**
 * Adds working days (Mon–Fri) to `startDate`.
 * Day 1 is the first working day strictly *after* `startDate`.
 */
export function addWorkingDays(startDate: string, workingDays: number): string {
  if (!Number.isInteger(workingDays) || workingDays < 0) {
    throw new Error(`workingDays must be a non-negative integer, received ${workingDays}.`);
  }
  const cursor = parseIsoDateUtc(startDate);
  let remaining = workingDays;

  while (remaining > 0) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    const dayOfWeek = cursor.getUTCDay();
    if (dayOfWeek >= 1 && dayOfWeek <= 5) {
      remaining -= 1;
    }
  }

  return formatIsoDateUtc(cursor);
}

/**
 * Signed count of Mon–Fri working days strictly after the earlier date
 * up to and including the later date. Returns 0 when dates are equal.
 */
export function workingDaysBetween(fromDate: string, toDate: string): number {
  const from = parseIsoDateUtc(fromDate);
  const to = parseIsoDateUtc(toDate);

  if (from.getTime() === to.getTime()) {
    return 0;
  }

  const direction = to.getTime() > from.getTime() ? 1 : -1;
  const cursor = new Date(direction === 1 ? from.getTime() : to.getTime());
  const end = direction === 1 ? to.getTime() : from.getTime();
  let count = 0;

  while (cursor.getTime() < end) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    const dayOfWeek = cursor.getUTCDay();
    if (dayOfWeek >= 1 && dayOfWeek <= 5) {
      count += 1;
    }
  }

  return count * direction;
}

export function calendarDaysBetween(fromDate: string, toDate: string): number {
  const from = parseIsoDateUtc(fromDate).getTime();
  const to = parseIsoDateUtc(toDate).getTime();
  return Math.round((to - from) / MS_PER_DAY);
}

export function getDueDate(receivedOn: string, service: ServiceType): string {
  return addWorkingDays(receivedOn, SERVICE_TARGET_DAYS[service]);
}

export function getRiskStatus(stage: OrderStage, dueDate: string, today: string): RiskStatus {
  if (stage === "DELIVERED") {
    return "COMPLETED";
  }
  // ISO YYYY-MM-DD strings compare chronologically.
  if (dueDate < today) {
    return "LATE";
  }
  const remainingWorkingDays = workingDaysBetween(today, dueDate);
  if (remainingWorkingDays >= 0 && remainingWorkingDays <= 2) {
    return "AT_RISK";
  }
  return "ON_TRACK";
}

export function isNeededByBeforeDue(neededBy: string | null, dueDate: string): boolean {
  if (!neededBy) {
    return false;
  }
  return neededBy < dueDate;
}

export function formatDisplayDate(dateStr: string): string {
  const date = parseIsoDateUtc(dateStr);
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}
