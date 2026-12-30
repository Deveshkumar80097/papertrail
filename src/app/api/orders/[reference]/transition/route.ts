import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { transitionOrder } from "@/lib/orders-service";

export const dynamic = "force-dynamic";

const transitionBodySchema = z.object({
  action: z.enum(["ADVANCE", "HOLD", "RESUME"]),
  changedBy: z.string({ error: "Staff name (changedBy) is required." }),
  reason: z.string().nullable().optional(),
  targetStage: z
    .enum(["RECEIVED", "DOCS_CHECKED", "SUBMITTED", "ISSUED", "DELIVERED", "ON_HOLD"])
    .nullable()
    .optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ reference: string }> }
) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const parsed = transitionBodySchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Invalid transition request.";
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  const { reference } = await context.params;
  const outcome = await transitionOrder(reference, parsed.data);

  if (!outcome.ok) {
    return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  }

  return NextResponse.json({
    order: outcome.order,
    historyEntry: outcome.historyEntry,
  });
}
