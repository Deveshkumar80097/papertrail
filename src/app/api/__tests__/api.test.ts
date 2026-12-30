import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "papertrail-api-test-"));
const tempDbPath = path.join(tempDir, "test.db");
const tempDbUrl = `file:${tempDbPath.replace(/\\/g, "/")}`;

let GET_ORDERS: typeof import("@/app/api/orders/route").GET;
let GET_ORDER: typeof import("@/app/api/orders/[reference]/route").GET;
let POST_TRANSITION: typeof import("@/app/api/orders/[reference]/transition/route").POST;
let POST_LOOKUP: typeof import("@/app/api/customer/lookup/route").POST;
let disconnectPrisma: () => Promise<void>;

function makeJsonRequest(url: string, body: unknown, method = "POST"): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("PaperTrail API routes (isolated SQLite integration tests)", () => {
  beforeAll(async () => {
    const testEnv = {
      ...process.env,
      DATABASE_URL: tempDbUrl,
      APP_TODAY: "2027-01-11",
    };

    execSync("npx prisma migrate deploy", {
      cwd: process.cwd(),
      env: testEnv,
      stdio: "pipe",
    });

    execSync("npx tsx prisma/seed.ts", {
      cwd: process.cwd(),
      env: testEnv,
      stdio: "pipe",
    });

    process.env.DATABASE_URL = tempDbUrl;
    process.env.APP_TODAY = "2027-01-11";
    delete (globalThis as unknown as { prisma?: unknown }).prisma;
    vi.resetModules();

    const prismaMod = await import("@/lib/prisma");
    disconnectPrisma = () => prismaMod.prisma.$disconnect();

    GET_ORDERS = (await import("@/app/api/orders/route")).GET;
    GET_ORDER = (await import("@/app/api/orders/[reference]/route")).GET;
    POST_TRANSITION = (await import("@/app/api/orders/[reference]/transition/route")).POST;
    POST_LOOKUP = (await import("@/app/api/customer/lookup/route")).POST;
  });

  afterAll(async () => {
    if (disconnectPrisma) {
      await disconnectPrisma();
    }
    delete (globalThis as unknown as { prisma?: unknown }).prisma;
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore transient Windows file lock on temp DB cleanup
    }
  });

  it("GET /api/orders returns all 12 seeded orders with SLA, counts, and duplicate flags", async () => {
    const res = await GET_ORDERS(new NextRequest("http://localhost/api/orders"));
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(data.today).toBe("2027-01-11");
    expect(data.orders).toHaveLength(12);
    expect(data.counts.total).toBe(12);
    expect(data.counts.open).toBe(11);
    expect(data.counts.duplicates).toBe(2);

    const pt1006 = data.orders.find((o: { reference: string }) => o.reference === "PT-1006");
    expect(pt1006.dueDate).toBe("2027-01-15");
    expect(pt1006.riskStatus).toBe("ON_TRACK");

    const pt1007 = data.orders.find((o: { reference: string }) => o.reference === "PT-1007");
    const pt1008 = data.orders.find((o: { reference: string }) => o.reference === "PT-1008");
    expect(pt1007.isPossibleDuplicate).toBe(true);
    expect(pt1007.duplicateOf).toEqual(["PT-1008"]);
    expect(pt1008.isPossibleDuplicate).toBe(true);
    expect(pt1008.duplicateOf).toEqual(["PT-1007"]);
  });

  it("GET /api/orders supports stage, risk, view=top10, and rejects invalid params", async () => {
    const top10Res = await GET_ORDERS(new NextRequest("http://localhost/api/orders?view=top10"));
    expect(top10Res.status).toBe(200);
    const top10 = await top10Res.json();
    expect(top10.orders).toHaveLength(10);
    expect(top10.orders[0].rank).toBe(1);
    expect(top10.orders[0].primaryReason).toBeTruthy();
    expect(top10.orders.some((o: { reference: string }) => o.reference === "PT-1005")).toBe(false);

    const lateRes = await GET_ORDERS(
      new NextRequest("http://localhost/api/orders?risk=LATE&stage=ON_HOLD")
    );
    expect(lateRes.status).toBe(200);
    const late = await lateRes.json();
    expect(late.orders.map((o: { reference: string }) => o.reference)).toEqual(["PT-1009"]);

    const badRes = await GET_ORDERS(new NextRequest("http://localhost/api/orders?risk=BOGUS"));
    expect(badRes.status).toBe(400);
  });

  it("GET /api/orders/[reference] returns order detail + 404 for unknown reference", async () => {
    const okRes = await GET_ORDER(new NextRequest("http://localhost/api/orders/PT-1009"), {
      params: Promise.resolve({ reference: "PT-1009" }),
    });
    expect(okRes.status).toBe(200);
    const okData = await okRes.json();
    expect(okData.order.reference).toBe("PT-1009");
    expect(okData.order.holdReason).toBeNull();
    expect(okData.history).toEqual([]);

    const missingRes = await GET_ORDER(new NextRequest("http://localhost/api/orders/PT-9999"), {
      params: Promise.resolve({ reference: "PT-9999" }),
    });
    expect(missingRes.status).toBe(404);
  });

  it("POST /api/orders/[reference]/transition enforces all illegal moves with 400/409", async () => {
    // Invalid JSON -> 400
    const badJsonRes = await POST_TRANSITION(
      new NextRequest("http://localhost/api/orders/PT-1003/transition", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{not-json",
      }),
      { params: Promise.resolve({ reference: "PT-1003" }) }
    );
    expect(badJsonRes.status).toBe(400);

    // Missing changedBy -> 400
    const noStaffRes = await POST_TRANSITION(
      makeJsonRequest("http://localhost/api/orders/PT-1003/transition", {
        action: "ADVANCE",
        changedBy: "   ",
      }),
      { params: Promise.resolve({ reference: "PT-1003" }) }
    );
    expect(noStaffRes.status).toBe(400);

    // Skip stage -> 409
    const skipRes = await POST_TRANSITION(
      makeJsonRequest("http://localhost/api/orders/PT-1003/transition", {
        action: "ADVANCE",
        targetStage: "SUBMITTED",
        changedBy: "Maya",
      }),
      { params: Promise.resolve({ reference: "PT-1003" }) }
    );
    expect(skipRes.status).toBe(409);

    // Hold without reason -> 400
    const noReasonHoldRes = await POST_TRANSITION(
      makeJsonRequest("http://localhost/api/orders/PT-1003/transition", {
        action: "HOLD",
        reason: "   ",
        changedBy: "Maya",
      }),
      { params: Promise.resolve({ reference: "PT-1003" }) }
    );
    expect(noReasonHoldRes.status).toBe(400);

    // Advance while ON_HOLD -> 409
    const advHoldRes = await POST_TRANSITION(
      makeJsonRequest("http://localhost/api/orders/PT-1004/transition", {
        action: "ADVANCE",
        changedBy: "Maya",
      }),
      { params: Promise.resolve({ reference: "PT-1004" }) }
    );
    expect(advHoldRes.status).toBe(409);

    // DELIVERED is immutable -> 409
    const deliveredRes = await POST_TRANSITION(
      makeJsonRequest("http://localhost/api/orders/PT-1005/transition", {
        action: "HOLD",
        reason: "Should fail",
        changedBy: "Maya",
      }),
      { params: Promise.resolve({ reference: "PT-1005" }) }
    );
    expect(deliveredRes.status).toBe(409);

    // Unknown order -> 404
    const missingRes = await POST_TRANSITION(
      makeJsonRequest("http://localhost/api/orders/PT-9999/transition", {
        action: "ADVANCE",
        changedBy: "Maya",
      }),
      { params: Promise.resolve({ reference: "PT-9999" }) }
    );
    expect(missingRes.status).toBe(404);
  });

  it("atomically applies ADVANCE, HOLD, and RESUME and writes OrderHistory", async () => {
    const advanceRes = await POST_TRANSITION(
      makeJsonRequest("http://localhost/api/orders/PT-1003/transition", {
        action: "ADVANCE",
        changedBy: "Maya",
      }),
      { params: Promise.resolve({ reference: "PT-1003" }) }
    );
    expect(advanceRes.status).toBe(200);
    const advanced = await advanceRes.json();
    expect(advanced.order.stage).toBe("DOCS_CHECKED");
    expect(advanced.order.stageSince).toBe("2027-01-11");
    expect(advanced.historyEntry.fromStage).toBe("RECEIVED");
    expect(advanced.historyEntry.toStage).toBe("DOCS_CHECKED");
    expect(advanced.historyEntry.changedBy).toBe("Maya");

    const holdRes = await POST_TRANSITION(
      makeJsonRequest("http://localhost/api/orders/PT-1003/transition", {
        action: "HOLD",
        reason: "Signature missing",
        changedBy: "Liam",
      }),
      { params: Promise.resolve({ reference: "PT-1003" }) }
    );
    expect(holdRes.status).toBe(200);
    const held = await holdRes.json();
    expect(held.order.stage).toBe("ON_HOLD");
    expect(held.order.heldFrom).toBe("DOCS_CHECKED");
    expect(held.order.holdReason).toBe("Signature missing");

    const resumeRes = await POST_TRANSITION(
      makeJsonRequest("http://localhost/api/orders/PT-1003/transition", {
        action: "RESUME",
        changedBy: "Liam",
      }),
      { params: Promise.resolve({ reference: "PT-1003" }) }
    );
    expect(resumeRes.status).toBe(200);
    const resumed = await resumeRes.json();
    expect(resumed.order.stage).toBe("DOCS_CHECKED");
    expect(resumed.order.heldFrom).toBeNull();
    expect(resumed.order.holdReason).toBeNull();

    const detailRes = await GET_ORDER(new NextRequest("http://localhost/api/orders/PT-1003"), {
      params: Promise.resolve({ reference: "PT-1003" }),
    });
    const detail = await detailRes.json();
    expect(detail.history).toHaveLength(3);
    expect(detail.history.map((h: { action: string }) => h.action)).toEqual([
      "RESUME",
      "HOLD",
      "ADVANCE",
    ]);
  });

  it("POST /api/customer/lookup normalizes messy email, prevents enumeration, and strips internal fields", async () => {
    const res = await POST_LOOKUP(
      makeJsonRequest("http://localhost/api/customer/lookup", {
        reference: " pt-1003 ",
        email: "  mei.tanaka@example.com  ",
      })
    );
    expect(res.status).toBe(200);
    const { order } = await res.json();

    expect(order.reference).toBe("PT-1003");
    expect(order.serviceLabel).toBe("Fingerprinting");
    expect(order.estimatedCompletionDate).toBe("2027-01-12");

    // Strict privacy allow-list: none of these internal keys may ever appear.
    const forbiddenKeys = [
      "id",
      "email",
      "changedBy",
      "history",
      "riskStatus",
      "isLate",
      "isAtRisk",
      "isPossibleDuplicate",
      "duplicateOf",
      "score",
      "factors",
      "primaryReason",
      "stageSince",
      "neededBy",
    ];
    for (const key of forbiddenKeys) {
      expect(Object.prototype.hasOwnProperty.call(order, key)).toBe(false);
    }

    // Legacy null holdReason -> polite customer-facing message
    const holdNullRes = await POST_LOOKUP(
      makeJsonRequest("http://localhost/api/customer/lookup", {
        reference: "PT-1009",
        email: "owen.clarke@example.com",
      })
    );
    expect(holdNullRes.status).toBe(200);
    const holdNullData = await holdNullRes.json();
    expect(holdNullData.order.isOnHold).toBe(true);
    expect(holdNullData.order.progressStage).toBe("DOCS_CHECKED");
    expect(holdNullData.order.holdMessage).toContain("contact support");

    // Present holdReason -> displayed verbatim
    const holdReasonRes = await POST_LOOKUP(
      makeJsonRequest("http://localhost/api/customer/lookup", {
        reference: "PT-1004",
        email: "lucas.pereira@example.com",
      })
    );
    expect(holdReasonRes.status).toBe(200);
    const holdReasonData = await holdReasonRes.json();
    expect(holdReasonData.order.holdMessage).toBe("Passport scan unreadable");

    // Generic 404 for both wrong email and unknown reference
    const wrongEmailRes = await POST_LOOKUP(
      makeJsonRequest("http://localhost/api/customer/lookup", {
        reference: "PT-1003",
        email: "wrong@example.com",
      })
    );
    const unknownRefRes = await POST_LOOKUP(
      makeJsonRequest("http://localhost/api/customer/lookup", {
        reference: "PT-9999",
        email: "wrong@example.com",
      })
    );
    expect(wrongEmailRes.status).toBe(404);
    expect(unknownRefRes.status).toBe(404);
    expect(await wrongEmailRes.json()).toEqual({ error: "Order not found." });
    expect(await unknownRefRes.json()).toEqual({ error: "Order not found." });
  });
});
