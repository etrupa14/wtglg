import { connection } from "next/server";
import { sql } from "drizzle-orm";

/** Liveness + database check for the load balancer / uptime monitor. Never cached. */
export async function GET() {
  await connection();
  try {
    const { db } = await import("@/db");
    const [row] = await db.execute<{ postgis: string }>(sql`select postgis_lib_version() as postgis`);
    return Response.json({ ok: true, db: "up", postgis: row?.postgis ?? null });
  } catch (error) {
    console.error("health check failed", error);
    return Response.json({ ok: false, db: "down" }, { status: 503 });
  }
}
