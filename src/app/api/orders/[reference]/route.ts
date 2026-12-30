import { NextRequest, NextResponse } from "next/server";
import { getOpsOrderDetail } from "@/lib/orders-service";

export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ reference: string }> }
) {
  const { reference } = await context.params;
  const detail = await getOpsOrderDetail(reference);

  if (!detail) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }

  return NextResponse.json(detail);
}
