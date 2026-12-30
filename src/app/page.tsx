export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-6 py-16">
      <p className="text-sm font-medium uppercase tracking-wide text-slate-500">PaperTrail</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">
        Order tracking scaffold ready
      </h1>
      <p className="mt-3 text-slate-600">
        Milestone 1 is set up with Next.js, TypeScript, Tailwind CSS, Prisma 6, and SQLite.
        Domain logic, API routes, and dashboard views will be added in upcoming milestones.
      </p>
    </main>
  );
}
