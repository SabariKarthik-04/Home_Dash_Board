export async function register() {
  // Keep the import inside this exact check. Next.js also builds this file for its edge runtime,
  // and only this form lets webpack (used on Termux) leave the database code out of that build.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.NEXT_PHASE === "phase-production-build") return;
    const { checkDatabase } = await import("./instrumentation-node");
    await checkDatabase();
  }
}
