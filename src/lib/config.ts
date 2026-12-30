const DEFAULT_APP_TODAY = "2027-01-11";
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function assertValidIsoDate(value: string): string {
  if (!ISO_DATE_RE.test(value)) {
    throw new Error(`Invalid APP_TODAY "${value}". Expected YYYY-MM-DD.`);
  }
  const [y, m, d] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  if (
    parsed.getUTCFullYear() !== y ||
    parsed.getUTCMonth() !== m - 1 ||
    parsed.getUTCDate() !== d
  ) {
    throw new Error(`Invalid calendar date for APP_TODAY: "${value}".`);
  }
  return value;
}

export function getAppToday(): string {
  const configured = process.env.APP_TODAY?.trim();
  return assertValidIsoDate(configured && configured.length > 0 ? configured : DEFAULT_APP_TODAY);
}

/** Fixed "today" date used across SLA, status, and workflow calculations (YYYY-MM-DD). */
export const APP_TODAY = getAppToday();
