import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { listOpsOrders } from "@/lib/orders-service";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  stage: z
    .enum(["RECEIVED", "DOCS_CHECKED", "SUBMITTED", "ISSUED", "DELIVERED", "ON_HOLD"])
    .optional(),
  risk: z.enum(["COMPLETED", "LATE", "AT_RISK", "ON_TRACK"]).optional(),
  view: z.enum(["all", "top10"]).optional(),
});

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const rawParams = {
    stage: searchParams.get("stage") || undefined,
    risk: searchParams.get("risk") || undefined,
    view: searchParams.get("view") || undefined,
  };

  const parsed = querySchema.safeParse(rawParams);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid query parameters.", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  const result = await listOpsOrders(parsed.data);
  return NextResponse.json(result);
}
