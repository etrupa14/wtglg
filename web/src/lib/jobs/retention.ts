import "server-only";
import { and, asc, eq, inArray, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { businessInvites, guests, photos, places, submissions } from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { LEGAL } from "@/lib/legal";
import { deleteObject } from "@/lib/storage";

/**
 * Retention: the promises in the Privacy policy (/privacy §9, see docs/legal.md), run daily by pg-boss.
 * Every step is idempotent (it only touches rows that still hold what it removes), works in bounded batches, and
 * is independent: one step failing doesn't stop the others, the job then fails as a whole and pg-boss retries it.
 * Logs carry counts and ids only, never names, emails or contact details.
 */

/** How many rows one step handles per run; the daily schedule catches up over the following days. */
const BATCH = 500;
const ABANDONED_UPLOAD_HOURS = 24;
const CLOSED_INVITE_STATUSES = ["approved", "changes_requested", "declined", "revoked", "expired"] as const;
const system = { type: "system" as const };

export type RetentionResult = {
  requesterDetails: number;
  businessResponders: number;
  guests: number;
  rejectedOriginals: number;
  abandonedUploads: number;
};

/** `months` before `now`, clamped to month ends by the JS Date rules (good enough for a retention horizon). */
export function monthsBefore(now: Date, months: number): Date {
  const d = new Date(now);
  d.setUTCMonth(d.getUTCMonth() - months);
  return d;
}

const iso = (d: Date) => sql`${d.toISOString()}::timestamptz`;

/** Name and email in removal requests closed more than `LEGAL.requesterDetailsMonths` ago. The relationship and the decision stay. */
async function purgeRequesterDetails(now: Date): Promise<number> {
  const cutoff = monthsBefore(now, LEGAL.requesterDetailsMonths);
  const rows = await db
    .update(submissions)
    .set({ payload: sql`jsonb_set(${submissions.payload}, '{requester}', (${submissions.payload}->'requester') || jsonb_build_object('name', 'null'::jsonb, 'email', 'null'::jsonb))` })
    .where(
      sql`${submissions.id} IN (
        SELECT s.id FROM submissions s
        WHERE s.kind = 'report' AND s.status <> 'pending' AND s.reviewed_at < ${iso(cutoff)}
          AND jsonb_typeof(s.payload->'requester') = 'object'
          AND (s.payload->'requester'->>'name' IS NOT NULL OR s.payload->'requester'->>'email' IS NOT NULL)
        LIMIT ${BATCH}
      )`,
    )
    .returning({ id: submissions.id });
  return rows.length;
}

/**
 * Who answered a preview link (name, contact), once the record has been kept long enough. The consent record is kept
 * while the listing or its photos are shown, plus `LEGAL.consentRecordYears`, so an invite is only purged when
 * - it was closed (answered, revoked or expired) more than that long ago, and
 * - its place is no longer shown (not approved) and was last touched more than that long ago, and
 * - none of the photos it gave permission for is still public, or changed within that time.
 * A place that was deleted took its invites with it already (cascade). The status, role, dates and decisions stay.
 * The "From <name>" line in the edit request the business sent is rewritten too.
 */
async function purgeBusinessResponders(now: Date): Promise<number> {
  const cutoff = monthsBefore(now, LEGAL.consentRecordYears * 12);
  const candidates = await db
    .select({ id: businessInvites.id, name: businessInvites.responderName })
    .from(businessInvites)
    .innerJoin(places, eq(places.id, businessInvites.placeId))
    .where(
      and(
        inArray(businessInvites.status, [...CLOSED_INVITE_STATUSES]),
        or(isNotNull(businessInvites.responderName), isNotNull(businessInvites.responderContact)),
        sql`coalesce(${businessInvites.respondedAt}, ${businessInvites.expiresAt}) < ${iso(cutoff)}`,
        ne(places.status, "approved"),
        lt(places.updatedAt, cutoff),
        sql`NOT EXISTS (
          SELECT 1 FROM photo_permissions pp JOIN photos ph ON ph.id = pp.photo_id
          WHERE pp.invite_id = ${businessInvites.id} AND (ph.status = 'approved' OR ph.updated_at >= ${iso(cutoff)})
        )`,
      ),
    )
    .orderBy(asc(businessInvites.createdAt))
    .limit(BATCH);

  for (const { id, name } of candidates) {
    await db.transaction(async (tx) => {
      if (name) {
        await tx
          .update(submissions)
          .set({
            payload: sql`jsonb_set(${submissions.payload}, '{note}', to_jsonb(replace(${submissions.payload}->>'note', ${`From ${name} (`}, 'From (name removed) (')))`,
          })
          .where(and(eq(submissions.origin, "business"), sql`${submissions.payload}->>'inviteId' = ${id}`, sql`${submissions.payload}->>'note' IS NOT NULL`));
      }
      await tx.update(businessInvites).set({ responderName: null, responderContact: null }).where(eq(businessInvites.id, id));
      await writeAudit(tx, { actor: system, action: "business_invite.purge_responder", entityType: "business_invite", entityId: id });
    });
  }
  return candidates.length;
}

/** Guests (and, by cascade, their plans) unused for `LEGAL.guestInactiveMonths`. Unused = last_seen_at, or created_at when that is missing. */
async function purgeInactiveGuests(now: Date): Promise<number> {
  const cutoff = monthsBefore(now, LEGAL.guestInactiveMonths);
  const rows = await db
    .delete(guests)
    .where(
      sql`${guests.id} IN (SELECT id FROM guests g WHERE coalesce(g.last_seen_at, g.created_at) < ${iso(cutoff)} LIMIT ${BATCH})`,
    )
    .returning({ id: guests.id });
  return rows.length;
}

/** The private original of photos rejected more than `LEGAL.removedPhotoOriginalMonths` ago. The row stays, marked as purged. */
async function purgeRejectedOriginals(now: Date): Promise<number> {
  const cutoff = monthsBefore(now, LEGAL.removedPhotoOriginalMonths);
  const rows = await db
    .select({ id: photos.id, storageKey: photos.storageKey, updatedAt: photos.updatedAt })
    .from(photos)
    .where(and(eq(photos.status, "rejected"), isNull(photos.originalPurgedAt), lt(photos.updatedAt, cutoff)))
    .orderBy(asc(photos.updatedAt))
    .limit(BATCH);
  let done = 0;
  for (const row of rows) {
    // Deleting a missing object succeeds, so a crash between the delete and the mark is repaired by the next run.
    await deleteObject(row.storageKey);
    await db.transaction(async (tx) => {
      // Keep updated_at: it is the rejection time, which the retention clock runs from.
      await tx.update(photos).set({ originalPurgedAt: now, updatedAt: row.updatedAt }).where(eq(photos.id, row.id));
      await writeAudit(tx, { actor: system, action: "photo.original_purged", entityType: "photo", entityId: row.id });
    });
    done++;
  }
  return done;
}

/** Photo rows that were requested but never confirmed within a day: nobody finished the upload. Their (partial) object goes too. */
async function purgeAbandonedUploads(now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - ABANDONED_UPLOAD_HOURS * 60 * 60 * 1000);
  const rows = await db
    .select({ id: photos.id, storageKey: photos.storageKey })
    .from(photos)
    .where(and(eq(photos.status, "pending"), isNull(photos.confirmedAt), isNull(photos.processedAt), lt(photos.createdAt, cutoff)))
    .orderBy(asc(photos.createdAt))
    .limit(BATCH);
  let done = 0;
  for (const row of rows) {
    await deleteObject(row.storageKey);
    await db.transaction(async (tx) => {
      const gone = await tx
        .delete(photos)
        .where(and(eq(photos.id, row.id), eq(photos.status, "pending"), isNull(photos.confirmedAt)))
        .returning({ id: photos.id });
      if (gone.length) await writeAudit(tx, { actor: system, action: "photo.abandoned_removed", entityType: "photo", entityId: row.id });
    });
    done++;
  }
  return done;
}

export async function runRetention(now: Date = new Date()): Promise<RetentionResult> {
  const result: RetentionResult = { requesterDetails: 0, businessResponders: 0, guests: 0, rejectedOriginals: 0, abandonedUploads: 0 };
  const steps: [keyof RetentionResult, (now: Date) => Promise<number>][] = [
    ["requesterDetails", purgeRequesterDetails],
    ["businessResponders", purgeBusinessResponders],
    ["guests", purgeInactiveGuests],
    ["rejectedOriginals", purgeRejectedOriginals],
    ["abandonedUploads", purgeAbandonedUploads],
  ];
  const failures: string[] = [];
  for (const [name, step] of steps) {
    try {
      result[name] = await step(now);
    } catch (err) {
      failures.push(name);
      console.error("[retention] step failed:", name, err instanceof Error ? err.name : "error");
    }
  }
  console.info("[retention] done:", JSON.stringify(result));
  if (failures.length) throw new Error(`Retention steps failed: ${failures.join(", ")}`);
  return result;
}
