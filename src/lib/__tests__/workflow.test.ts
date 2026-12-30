import { describe, expect, it } from "vitest";
import { getNextStage, normalizeEmail, validateTransition } from "@/lib/workflow";

const TODAY = "2027-01-11";

describe("workflow rules & transitions", () => {
  it("normalizes messy emails by trimming and lowercasing (PT-1003)", () => {
    expect(normalizeEmail("Mei.Tanaka@Example.com ")).toBe("mei.tanaka@example.com");
    expect(normalizeEmail("  USER@DOMAIN.ORG\t")).toBe("user@domain.org");
  });

  it("exposes strictly sequential next stages", () => {
    expect(getNextStage("RECEIVED")).toBe("DOCS_CHECKED");
    expect(getNextStage("DOCS_CHECKED")).toBe("SUBMITTED");
    expect(getNextStage("SUBMITTED")).toBe("ISSUED");
    expect(getNextStage("ISSUED")).toBe("DELIVERED");
    expect(getNextStage("DELIVERED")).toBeNull();
    expect(getNextStage("ON_HOLD")).toBeNull();
  });

  it("allows valid sequential ADVANCE with trimmed changedBy", () => {
    const result = validateTransition(
      { stage: "SUBMITTED", heldFrom: null, holdReason: null },
      { action: "ADVANCE", changedBy: "  Maya  " },
      TODAY
    );
    expect(result).toEqual({
      ok: true,
      data: {
        action: "ADVANCE",
        fromStage: "SUBMITTED",
        toStage: "ISSUED",
        nextHeldFrom: null,
        nextHoldReason: null,
        stageSince: TODAY,
        reason: null,
        changedBy: "Maya",
      },
    });
  });

  it("allows valid HOLD and saves current stage into heldFrom", () => {
    const result = validateTransition(
      { stage: "DOCS_CHECKED", heldFrom: null, holdReason: null },
      { action: "HOLD", reason: "  Waiting for signed consent  ", changedBy: "Liam" },
      TODAY
    );
    expect(result).toEqual({
      ok: true,
      data: {
        action: "HOLD",
        fromStage: "DOCS_CHECKED",
        toStage: "ON_HOLD",
        nextHeldFrom: "DOCS_CHECKED",
        nextHoldReason: "Waiting for signed consent",
        stageSince: TODAY,
        reason: "Waiting for signed consent",
        changedBy: "Liam",
      },
    });
  });

  it("allows valid RESUME and clears heldFrom and holdReason (including legacy null holdReason)", () => {
    const result = validateTransition(
      { stage: "ON_HOLD", heldFrom: "DOCS_CHECKED", holdReason: null },
      { action: "RESUME", changedBy: "Liam" },
      TODAY
    );
    expect(result).toEqual({
      ok: true,
      data: {
        action: "RESUME",
        fromStage: "ON_HOLD",
        toStage: "DOCS_CHECKED",
        nextHeldFrom: null,
        nextHoldReason: null,
        stageSince: TODAY,
        reason: null,
        changedBy: "Liam",
      },
    });
  });

  it("rejects missing or whitespace-only changedBy with 400", () => {
    const result = validateTransition(
      { stage: "RECEIVED", heldFrom: null, holdReason: null },
      { action: "ADVANCE", changedBy: "   " },
      TODAY
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(400);
    }
  });

  it("rejects skipping stages and moving backward with 409", () => {
    const skip = validateTransition(
      { stage: "RECEIVED", heldFrom: null, holdReason: null },
      { action: "ADVANCE", targetStage: "SUBMITTED", changedBy: "Maya" },
      TODAY
    );
    expect(skip.ok).toBe(false);
    if (!skip.ok) expect(skip.status).toBe(409);

    const backward = validateTransition(
      { stage: "SUBMITTED", heldFrom: null, holdReason: null },
      { action: "ADVANCE", targetStage: "DOCS_CHECKED", changedBy: "Maya" },
      TODAY
    );
    expect(backward.ok).toBe(false);
    if (!backward.ok) expect(backward.status).toBe(409);
  });

  it("rejects any action on DELIVERED orders with 409", () => {
    for (const action of ["ADVANCE", "HOLD", "RESUME"] as const) {
      const result = validateTransition(
        { stage: "DELIVERED", heldFrom: null, holdReason: null },
        { action, changedBy: "Maya", reason: "Attempt" },
        TODAY
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.status).toBe(409);
    }
  });

  it("rejects advancing or double-holding an ON_HOLD order with 409", () => {
    const adv = validateTransition(
      { stage: "ON_HOLD", heldFrom: "RECEIVED", holdReason: "Blur" },
      { action: "ADVANCE", changedBy: "Maya" },
      TODAY
    );
    expect(adv.ok).toBe(false);
    if (!adv.ok) expect(adv.status).toBe(409);

    const hold = validateTransition(
      { stage: "ON_HOLD", heldFrom: "RECEIVED", holdReason: "Blur" },
      { action: "HOLD", reason: "Another reason", changedBy: "Maya" },
      TODAY
    );
    expect(hold.ok).toBe(false);
    if (!hold.ok) expect(hold.status).toBe(409);
  });

  it("rejects HOLD without a non-empty trimmed reason with 400", () => {
    for (const reason of [undefined, null, "", "   "]) {
      const result = validateTransition(
        { stage: "RECEIVED", heldFrom: null, holdReason: null },
        { action: "HOLD", reason, changedBy: "Maya" },
        TODAY
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.status).toBe(400);
    }
  });

  it("rejects RESUME when not ON_HOLD or when heldFrom is missing", () => {
    const notHeld = validateTransition(
      { stage: "SUBMITTED", heldFrom: null, holdReason: null },
      { action: "RESUME", changedBy: "Maya" },
      TODAY
    );
    expect(notHeld.ok).toBe(false);
    if (!notHeld.ok) expect(notHeld.status).toBe(409);

    const missingHeldFrom = validateTransition(
      { stage: "ON_HOLD", heldFrom: null, holdReason: "Legacy" },
      { action: "RESUME", changedBy: "Maya" },
      TODAY
    );
    expect(missingHeldFrom.ok).toBe(false);
    if (!missingHeldFrom.ok) expect(missingHeldFrom.status).toBe(409);
  });
});
