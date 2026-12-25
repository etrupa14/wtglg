import "server-only";
import { and, desc, eq, exists, inArray, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { destinations, sourceImports, submissions, user } from "@/db/schema";
import { canAnywhere, type StaffActor } from "../permissions";
import { ImportForbiddenError } from "./errors";
import { normalizePostUrl, type ImportPlatform } from "./url";

export type ImportSummary = {
  id: string;
  platform: ImportPlatform;
  /** Staff-only. */
  url: string;
  host: string;
  createdByName: string | null;
  createdAt: Date;
  places: { submissionId: string; name: string; status: "pending" | "approved" | "rejected" | "merged"; destinationName: string | null }[];
};

const payloadDestination = sql<string>`${submissions.payload}->>'destinationId'`;

/** Staff limited to some destinations only see imports they made or that contain a place in their destinations, and only those places. */
function scopedDestinations(staff: StaffActor): readonly string[] | null {
  return staff.role === "admin" || staff.scopedDestinationIds.length === 0 ? null : staff.scopedDestinationIds;
}

async function load(staff: StaffActor, where: SQL | undefined, limit: number): Promise<ImportSummary[]> {
  if (!canAnywhere(staff, "import.create")) throw new ImportForbiddenError();
  const scope = scopedDestinations(staff);
  const visible = scope
    ? or(
        eq(sourceImports.createdById, staff.id),
        exists(db.select({ one: sql`1` }).from(submissions).where(and(eq(submissions.sourceImportId, sourceImports.id), inArray(payloadDestination, [...scope])))),
      )
    : undefined;
  const rows = await db
    .select({ id: sourceImports.id, platform: sourceImports.platform, url: sourceImports.url, createdAt: sourceImports.createdAt, createdByName: user.name })
    .from(sourceImports)
    .leftJoin(user, eq(user.id, sourceImports.createdById))
    .where(and(where, visible))
    .orderBy(desc(sourceImports.createdAt), desc(sourceImports.id))
    .limit(limit);
  if (!rows.length) return [];

  const subs = await db
    .select({ id: submissions.id, importId: submissions.sourceImportId, status: submissions.status, name: sql<string>`${submissions.payload}->>'name'`, destinationName: destinations.name })
    .from(submissions)
    .leftJoin(destinations, sql`${destinations.id}::text = ${payloadDestination}`)
    .where(and(inArray(submissions.sourceImportId, rows.map((r) => r.id)), scope ? inArray(payloadDestination, [...scope]) : undefined))
    .orderBy(submissions.createdAt, submissions.id);

  return rows.map((r) => ({
    id: r.id,
    platform: r.platform,
    url: r.url,
    host: new URL(r.url).hostname,
    createdByName: r.createdByName,
    createdAt: r.createdAt,
    places: subs.filter((s) => s.importId === r.id).map((s) => ({ submissionId: s.id, name: s.name ?? "Untitled", status: s.status, destinationName: s.destinationName })),
  }));
}

/** Recent imports, newest first, limited to what the staff member may see. */
export function listImports(staff: StaffActor, limit = 50): Promise<ImportSummary[]> {
  return load(staff, undefined, Math.min(Math.max(limit, 1), 100));
}

/** The earlier import of the same post (links normalised), if any. Staff-only. */
export async function findImportByUrl(staff: StaffActor, rawUrl: string): Promise<ImportSummary | null> {
  const normalized = normalizePostUrl(rawUrl);
  if (!canAnywhere(staff, "import.create")) throw new ImportForbiddenError();
  if (!normalized) return null;
  const [found] = await load(staff, eq(sourceImports.url, normalized.url), 1);
  return found ?? null;
}
