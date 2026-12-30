# PaperTrail

Order-tracking web app for a document services operations team, built with Next.js (App Router), TypeScript, Tailwind CSS, SQLite, and **Prisma 6**.

- **Operations dashboard (`/`)**: Order list with a sticky `"Acting as"` staff name, Stage and SLA status filters, calculated due dates, `neededBy` conflict warnings, Late / At Risk / Possible Duplicate badges, inline `Advance` / `Hold` (modal requiring a reason) / `Resume` actions, and an Order History drawer.
- **Today's Top 10 tab (`/`)**: Focus queue ranking the 10 open orders to work on first each morning, with a short reason and expandable score breakdown for each row.
- **Customer tracker (`/track`)**: Reference + email lookup (normalized) showing a 5-step plain-English progress tracker without exposing internal operations data.

---

## Quick Start (3 commands or fewer)

Works on Windows PowerShell, macOS, and Linux.

```bash
npm install
npm run setup
npm run dev
```

- Operations dashboard: `http://localhost:3000` (click **Today's Top 10** for Part 2)
- Customer tracker: `http://localhost:3000/track`
- Run all unit and isolated SQLite API integration tests:

```bash
npm test
```

What `npm run setup` does:
1. Copies `.env.example` → `.env` if `.env` does not exist (`scripts/ensure-env.mjs`).
2. Runs `prisma generate` (Prisma Client `v6.19.3`).
3. Runs `prisma migrate deploy` to create/migrate `prisma/dev.db`.
4. Runs `tsx prisma/seed.ts` to idempotently load all 12 records from `orders.json`.

### Other useful scripts
- `npm run typecheck` — `tsc --noEmit`
- `npm run lint` — ESLint
- `npm run build` — production Next.js build
- `npm run db:seed` — re-run the idempotent seed standalone
- `npm run db:migrate` — create/apply a new Prisma migration during development

---

## Tech Stack & Architecture

- **Framework:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4
- **Database & ORM:** SQLite + pinned **Prisma 6** (`prisma@6.19.3`, `@prisma/client@6.19.3`)
- **Validation & Testing:** Zod, Vitest v3, `tsx`

Key files:
- `prisma/schema.prisma` — `Order` and `OrderHistory` models, enums (`ServiceType`, `OrderStage`, `HistoryAction`), cascade delete, unique index on `reference`, composite index on `[orderId, changedAt]`.
- `prisma/seed.ts` — idempotent loader keyed on `reference` reading `./orders.json`.
- `src/lib/config.ts` — single `APP_TODAY` source of truth (defaults to `2027-01-11`).
- `src/lib/prisma.ts` — singleton `PrismaClient` (safe across Next.js hot reloads).
- `src/lib/dates.ts` — UTC-safe `YYYY-MM-DD` working-day and SLA calculations.
- `src/lib/workflow.ts` — sequential stage rules, email normalization, and transition validation.
- `src/lib/duplicates.ts` — normalized duplicate grouping for ops visibility.
- `src/lib/priority.ts` — Part 2 scoring logic.
- `src/lib/orders-service.ts` — transactional DB service and customer DTO mapping.

API routes:

| Route | Method | Purpose |
| --- | --- | --- |
| `/api/orders` | `GET` | List orders with optional `stage`, `risk`, and `view=top10` filters + counts |
| `/api/orders/[reference]` | `GET` | Order details + newest-first `OrderHistory` timeline |
| `/api/orders/[reference]/transition` | `POST` | Server-validated `ADVANCE` / `HOLD` / `RESUME` inside `prisma.$transaction` |
| `/api/customer/lookup` | `POST` | Normalized reference + email lookup returning only customer-safe fields |

---

## Choices Made Where Rules or Data Were Unclear

- **Fixed "today" (`2027-01-11`):** Defined once in `src/lib/config.ts` via `APP_TODAY` (overridable in `.env`).
- **Business dates as `YYYY-MM-DD` strings:** Stored as `String` in SQLite and parsed in UTC so local timezone offsets don't shift SLA due dates by a day. `OrderHistory.changedAt` uses `DateTime @default(now())`.
- **Working days & targets:** Monday–Friday only; public holidays (Dec 25, Jan 1) are ignored per the brief. Day 1 is the first working day strictly *after* `receivedOn`. Targets: `POLICE_CERT` = 10, `APOSTILLE` = 7, `FINGERPRINT` = 3.
- **`AT_RISK` boundary:** Due today or within the next 2 working days (`0 <= workingDaysBetween(today, dueDate) <= 2` → Jan 11, 12, or 13 on `2027-01-11`), excluding `DELIVERED`.
- **Saturday start (`PT-1006`):** `receivedOn: 2027-01-02` → Day 1 is Mon `2027-01-04` → 10 working days due `2027-01-15` (`ON_TRACK`).
- **Messy email (`PT-1003`):** `"Mei.Tanaka@Example.com "` is intentionally kept raw in SQLite during seeding so lookup normalization (`trim().toLowerCase()`) is actually exercised in `/api/customer/lookup` and tests.
- **Legacy null hold reason (`PT-1009`):** `Order.holdReason` stays nullable so existing data imports cleanly. Ops shows `"No reason recorded"`, `/track` displays a polite contact-support message, and all *new* holds require a non-empty trimmed reason.
- **Possible duplicate pair (`PT-1007`, `PT-1008`):** Kept both orders instead of silently dropping one (a customer may legitimately need two copies). Full-table detection flags both with an Ops-only `"Possible duplicate"` badge before filters run.
- **Early `neededBy` (`PT-1007`, `PT-1008`, `PT-1011`):** The SLA due date remains the official Late/At Risk rule. Ops highlights `neededBy < dueDate` with a `"Before SLA"` badge, and Part 2 factors it into ranking.
- **Held orders keep original SLA (`PT-1004`, `PT-1009`):** Pausing an order does not hide or freeze its original SLA due date so overdue holds stay visible for follow-up.
- **Completed order immutability (`PT-1005`):** `DELIVERED` is always `COMPLETED` (never Late/At Risk) and rejects all transitions with HTTP `409`.
- **Server enforcement & atomicity:** Every transition runs inside `prisma.$transaction`, validating `changedBy`, stage order, hold reason, and `heldFrom` server-side (`400`/`409`).
- **Customer privacy & enumeration protection:** `POST /api/customer/lookup` maps responses explicitly—never returning `id`, `email`, `changedBy`, `history`, `riskStatus`, duplicate flags, scores, `stageSince`, or `neededBy`. Mismatched email and unknown reference both return the exact same HTTP `404 { "error": "Order not found." }`.
- **Idempotent seeding:** `prisma/seed.ts` uses `upsert` keyed on `reference` with `update: {}` so re-running `npm run setup` won't duplicate rows or overwrite local test transitions.

---

## Part 2: "Today's Top 10" Explanation

**How it picks and why:** Each morning the queue excludes `DELIVERED` orders, scores every open order with additive weights, and returns the top 10 with a one-line reason per row. Active orders start with a +40 base so work staff can move today stays ahead of `ON_HOLD` orders waiting on customers. SLA status drives the main ordering (`LATE` > `AT_RISK` > `ON_TRACK`), with extra points for `neededBy` dates earlier than SLA, working days in the current stage, and `ISSUED` orders one step from closing. Stale holds get a follow-up nudge (+15 at 3+ working days, +25 at 6+) so old chases surface.

**Where it picks badly:** A `SUBMITTED` order stuck at an external agency can rank near the top even when staff cannot advance it today, pushing down an `ON_TRACK` order they can move. Duplicate pairs (`PT-1007`/`PT-1008`) also take two slots.

**Questions before building more:** Should `SUBMITTED` orders awaiting outside agencies be separated from desk-actionable work? When should `neededBy` override standard SLA? How stale should an `ON_HOLD` order get before it outranks an active one?

---

## Reflections & Notes

### Learning Prisma (New Tool)
Having used MongoDB with Mongoose before, **Prisma 6** with SQLite was my new tool for this assignment.

- **How I learned it:** I read the Prisma docs on SQLite schemas, migrations, and interactive `$transaction` blocks, pinned Prisma 6 to keep SQLite setup simple without driver adapters, and inspected the generated SQL and database rows directly after each milestone.
- **What confused me:** Telling apart `prisma migrate dev` (interactive, creates migrations) and `prisma migrate deploy` (non-interactive, safe for a reviewer's `npm run setup` script) tripped me up initially, along with ensuring `upsert` uses `update: {}` so re-seeding doesn't overwrite local edits. It also surprised me that SQLite doesn't enforce Prisma enums at the DB layer—Prisma checks them in the generated client, so Zod validation is still needed at the API boundary. Caching `PrismaClient` on `globalThis` for Next.js hot reloads and normalizing emails in TypeScript (for raw values like `PT-1003`) were the other patterns I picked up along the way.

### How I Used AI
- **Tool used:** Antigravity (inside VS Code).
- **What it did:** I split the build into 7 milestones with plan-first approval gates before each edit and separate git commits per milestone. Antigravity scaffolded boilerplate, drafted UI components, and wrote initial unit and integration test files one milestone at a time.
- **What I checked:** I reviewed every diff before committing each milestone, ran `npm test` and `npm run typecheck`, checked the edge-case orders (`PT-1003`, `PT-1006`, `PT-1009`, `PT-1007`/`PT-1008`), and tested `/track` in a live browser across `PT-1003` (messy email), `PT-1004`, `PT-1009`, and a mismatched email to confirm no internal fields leak.
- **What AI got wrong / what I changed:**
  1. In Milestone 1, `create-next-app` ran its own `git init` and overwrote my initial `orders.json` commit (`d55bb3c`), so I restored the commit history and re-scaffolded with `--disable-git`.
  2. It initially pulled `vitest@5` (which hit a peer dependency conflict with Next.js 15's `@types/node@^20`) and used Zod v3's `required_error` option even though Zod v4 was installed—I pinned `vitest@3` and updated the schema to Zod v4's `error` option.
  3. I narrowed `order.stage === "ON_HOLD"` directly in `toCustomerOrderDto` and isolated API integration tests against a temporary SQLite DB in `os.tmpdir()` so `npm test` doesn't mutate `prisma/dev.db`.

### Unfinished Items & What I'd Do Next
**Currently unfinished:**
- No search bar, column sorting, or pagination on `/` (fine for 12 orders, won't scale cleanly past a few hundred).
- Staff identity uses a self-typed `"Acting as"` input instead of real authentication.
- Possible duplicates are only flagged; staff can't dismiss a false positive or merge/cancel a duplicate yet.

**What I'd build next:**
- Separate externally blocked `SUBMITTED` orders from desk-actionable work in `"Today's Top 10"`.
- Add a duplicate-resolution workflow (confirm/dismiss/merge) so duplicate pairs don't occupy two Top 10 slots.
- Add a configurable public-holiday calendar instead of ignoring Dec 25 / Jan 1, plus CSV export and staff login/RBAC.

### Time Spent
- ~2 hr 50 min total across Milestones 1–7 (including spec reading, diff review, manual testing, and fixes):
  - Setup, Prisma 6 schema & seed (M1): ~35 min *(reading the brief, mapping `orders.json` edge cases, Prisma 6 setup, restoring git history after `create-next-app`)*
  - Pure domain logic & unit tests (M2): ~20 min *(working-day math, transition rules, duplicate detection, and Vitest cases)*
  - API routes & isolated integration tests (M3): ~20 min *(Zod v4 / `vitest@5` fixes, `$transaction` enforcement, and temp SQLite test isolation)*
  - Ops dashboard UI & Top 10 tab (M4–M5): ~40 min *(filters, Hold/Resume modal, History drawer, and Part 2 scoring weights/UI)*
  - Customer `/track` page & browser verification (M6): ~25 min *(plain-English 5-step tracker, privacy allow-list, and checking `PT-1003`, `PT-1004`, `PT-1009`, and mismatched emails)*
  - Clean-state verification & README (M7): ~30 min *(fresh setup/test verification, documenting decisions, and final review)*
