export async function register() {
  // Background jobs run inside the Node server only (not edge, not during `next build`).
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.JOBS_DISABLED === "1") return;
  const { startWorkers } = await import("@/lib/jobs");
  // Don't block server start on the queue; failures are logged and retried on next enqueue.
  startWorkers().catch((err) => console.error("[jobs] failed to start workers", err));
}
