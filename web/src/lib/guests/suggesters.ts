import "server-only";
import { and, count, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { guests, places, submissions, user } from "@/db/schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type Suggester = { email: string; nickname: string | null; suggested: number; approved: number };

/**
 * Visitors who suggested a place, left an email and aren't on the team: who to invite. Grouped by email, because one
 * person may have several guest ids (phone and laptop). Most approved places first.
 */
export async function listSuggesters(limit = 50): Promise<Suggester[]> {
  const approved = sql<number>`count(*) filter (where ${submissions.status} in ('approved', 'merged'))::int`;
  return db
    .select({ email: sql<string>`${guests.email}`, nickname: sql<string | null>`(array_agg(${guests.nickname} order by ${guests.lastSeenAt} desc) filter (where ${guests.nickname} is not null))[1]`, suggested: count(), approved })
    .from(guests)
    .innerJoin(submissions, and(eq(submissions.guestId, guests.id), eq(submissions.kind, "new_place")))
    .leftJoin(user, eq(user.email, guests.email))
    .where(and(isNotNull(guests.email), isNull(user.id)))
    .groupBy(guests.email)
    .orderBy(desc(approved), desc(count()), guests.email)
    .limit(limit);
}

/** Is this email on the team already (invited, active or disabled)? */
export async function isOnTeam(email: string): Promise<boolean> {
  const [row] = await db.select({ id: user.id }).from(user).where(eq(user.email, email)).limit(1);
  return !!row;
}

/** On invite: the guests who left this email are that person, and their approved suggestions become places they added. */
export async function linkGuestsToStaff(tx: Tx, email: string, staffId: string): Promise<void> {
  const linked = await tx.update(guests).set({ staffId }).where(and(eq(guests.email, email), isNull(guests.staffId))).returning({ id: guests.id });
  if (!linked.length) return;
  const rows = await tx
    .select({ placeId: submissions.placeId })
    .from(submissions)
    .where(and(inArray(submissions.guestId, linked.map((g) => g.id)), eq(submissions.kind, "new_place"), eq(submissions.status, "approved"), isNotNull(submissions.placeId)));
  if (rows.length) await tx.update(places).set({ createdById: staffId }).where(inArray(places.id, rows.map((r) => r.placeId!)));
}

/** On approval: a suggestion sent before (or without) signing in still counts as its author's place once they were invited. */
export async function creditSuggester(tx: Tx, guestId: string | null, placeId: string): Promise<void> {
  if (!guestId) return;
  const [guest] = await tx.select({ staffId: guests.staffId }).from(guests).where(eq(guests.id, guestId)).limit(1);
  if (guest?.staffId) await tx.update(places).set({ createdById: guest.staffId }).where(eq(places.id, placeId));
}
