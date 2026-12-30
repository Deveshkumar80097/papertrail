import type { ServiceType } from "@/lib/dates";
import { normalizeEmail } from "@/lib/workflow";

export interface DuplicateCandidate {
  reference: string;
  email: string;
  service: ServiceType;
  receivedOn: string;
}

/**
 * Returns a map from order reference -> other matching references for any group
 * of 2+ orders sharing normalized email, service, and receivedOn date.
 * No orders are removed; this is an ops-only visibility flag.
 */
export function findDuplicateReferences(
  orders: readonly DuplicateCandidate[]
): Map<string, string[]> {
  const groups = new Map<string, string[]>();

  for (const order of orders) {
    const key = `${normalizeEmail(order.email)}|${order.service}|${order.receivedOn}`;
    const existing = groups.get(key);
    if (existing) {
      existing.push(order.reference);
    } else {
      groups.set(key, [order.reference]);
    }
  }

  const duplicates = new Map<string, string[]>();
  for (const refs of groups.values()) {
    if (refs.length < 2) {
      continue;
    }
    const sortedRefs = [...refs].sort();
    for (const ref of sortedRefs) {
      duplicates.set(
        ref,
        sortedRefs.filter((other) => other !== ref)
      );
    }
  }

  return duplicates;
}

export function isPossibleDuplicate(
  reference: string,
  duplicatesMap: ReadonlyMap<string, readonly string[]>
): boolean {
  const matches = duplicatesMap.get(reference);
  return Array.isArray(matches) && matches.length > 0;
}
