import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { rankOrdersForToday, type PriorityOrderInput } from "@/lib/priority";

const TODAY = "2027-01-11";

const sampleOrders = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), "orders.json"), "utf-8")
) as PriorityOrderInput[];

describe("Part 2 priority ranking (Today's Top 10)", () => {
  it("excludes DELIVERED orders and caps the queue at 10", () => {
    const ranked = rankOrdersForToday(sampleOrders, TODAY, 10);

    expect(ranked).toHaveLength(10);
    expect(ranked.some((item) => item.order.reference === "PT-1005")).toBe(false);
    expect(ranked.map((item) => item.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it("ranks active LATE orders ahead of AT_RISK and ON_TRACK orders", () => {
    const ranked = rankOrdersForToday(sampleOrders, TODAY, 10);
    const refs = ranked.map((item) => item.order.reference);

    const lateActiveRefs = ["PT-1001", "PT-1010", "PT-1012"];
    const atRiskRefs = ["PT-1002", "PT-1003", "PT-1007", "PT-1008"];

    for (const lateRef of lateActiveRefs) {
      for (const riskRef of atRiskRefs) {
        expect(refs.indexOf(lateRef)).toBeLessThan(refs.indexOf(riskRef));
      }
    }
  });

  it("prioritizes quick-win ISSUED late orders (PT-1010) over equally late earlier stages", () => {
    const ranked = rankOrdersForToday(
      [
        {
          reference: "A-EARLY",
          service: "APOSTILLE",
          receivedOn: "2026-12-30",
          stage: "DOCS_CHECKED",
          stageSince: "2027-01-08",
          neededBy: null,
        },
        {
          reference: "B-ISSUED",
          service: "APOSTILLE",
          receivedOn: "2026-12-30",
          stage: "ISSUED",
          stageSince: "2027-01-08",
          neededBy: null,
        },
      ],
      TODAY
    );

    expect(ranked[0].order.reference).toBe("B-ISSUED");
    expect(ranked[0].primaryReason).toContain("ready to deliver");
  });

  it("ranks urgent active work ahead of ON_HOLD while still surfacing long-stale holds", () => {
    const ranked = rankOrdersForToday(sampleOrders, TODAY, 10);
    const pt1009 = ranked.find((item) => item.order.reference === "PT-1009");

    // Long-stale late hold PT-1009 is surfaced for follow-up...
    expect(pt1009).toBeDefined();
    expect(pt1009?.primaryReason).toContain("On hold");
    // ...but strictly after all active late/at-risk orders.
    const activeLatePositions = ["PT-1001", "PT-1010", "PT-1012"].map((r) =>
      ranked.findIndex((item) => item.order.reference === r)
    );
    expect(Math.max(...activeLatePositions)).toBeLessThan(
      ranked.findIndex((item) => item.order.reference === "PT-1009")
    );
  });

  it("drops the least urgent ON_HOLD order (PT-1004) when capping 11 open orders to 10", () => {
    const ranked = rankOrdersForToday(sampleOrders, TODAY, 10);
    expect(ranked.some((item) => item.order.reference === "PT-1004")).toBe(false);
  });

  it("boosts orders whose neededBy is earlier than the SLA due date", () => {
    const ranked = rankOrdersForToday(sampleOrders, TODAY, 10);
    const pt1011 = ranked.find((item) => item.order.reference === "PT-1011");
    const pt1006 = ranked.find((item) => item.order.reference === "PT-1006");

    expect(pt1011).toBeDefined();
    expect(pt1006).toBeDefined();
    expect(pt1011!.score).toBeGreaterThan(pt1006!.score);
    expect(pt1011!.primaryReason).toContain("2027-01-14");
  });
});
