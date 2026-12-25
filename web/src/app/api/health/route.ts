import { connection } from "next/server";
import { sql } from "drizzle-orm";

/** Liveness + database check for the load balancer / uptime monitor. Never cached. Reveals nothing but up/down. */
export async function GET() {
  await connection();
  try {
    const { db } = await import("@/db");
    await db.execute(sql`select postgis_lib_version()`);
    return Response.json({ ok: true });
  } catch (error) {
    console.error("health check failed", error);
    return Response.json({ ok: false }, { status: 503 });
  }
}
