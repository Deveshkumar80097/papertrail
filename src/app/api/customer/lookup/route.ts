import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { lookupCustomerOrder } from "@/lib/orders-service";

export const dynamic = "force-dynamic";

const lookupBodySchema = z.object({
  reference: z.string().trim().min(1, "Order reference is required."),
  email: z.string().trim().min(1, "Email address is required."),
});

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const parsed = lookupBodySchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Reference and email are required.";
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  const order = await lookupCustomerOrder(parsed.data.reference, parsed.data.email);
  if (!order) {
    // Generic message prevents revealing whether a reference or email exists.
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }

  return NextResponse.json({ order });
}
