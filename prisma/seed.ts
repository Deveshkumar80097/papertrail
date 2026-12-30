import fs from "node:fs";
import path from "node:path";
import { OrderStage, PrismaClient, ServiceType } from "@prisma/client";
import { z } from "zod";

const prisma = new PrismaClient();

const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD date string");

const seedOrderSchema = z.object({
  reference: z.string().min(1),
  customerName: z.string().min(1),
  // Keep raw email string from orders.json so normalization is exercised during customer lookup (e.g. PT-1003).
  email: z.string().min(1),
  service: z.nativeEnum(ServiceType),
  receivedOn: isoDateSchema,
  stage: z.nativeEnum(OrderStage),
  stageSince: isoDateSchema,
  neededBy: isoDateSchema.nullable(),
  heldFrom: z.nativeEnum(OrderStage).nullable(),
  holdReason: z.string().nullable(),
});

const seedOrdersSchema = z.array(seedOrderSchema);

async function main() {
  const ordersPath = path.resolve(process.cwd(), "orders.json");
  const raw = fs.readFileSync(ordersPath, "utf-8");
  const parsed = seedOrdersSchema.parse(JSON.parse(raw));

  // Keep every record from orders.json (including duplicate-like PT-1007/PT-1008 and legacy null holdReason on PT-1009).
  // Using update: {} makes re-running seed idempotent without overwriting manual stage transitions in dev.
  let created = 0;
  for (const order of parsed) {
    const existing = await prisma.order.findUnique({
      where: { reference: order.reference },
      select: { id: true },
    });

    await prisma.order.upsert({
      where: { reference: order.reference },
      update: {},
      create: {
        reference: order.reference,
        customerName: order.customerName,
        email: order.email,
        service: order.service,
        receivedOn: order.receivedOn,
        stage: order.stage,
        stageSince: order.stageSince,
        neededBy: order.neededBy,
        heldFrom: order.heldFrom,
        holdReason: order.holdReason,
      },
    });

    if (!existing) {
      created += 1;
    }
  }

  const total = await prisma.order.count();
  console.log(`Seed complete: ${parsed.length} input orders, ${created} inserted, ${total} total in database.`);
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
