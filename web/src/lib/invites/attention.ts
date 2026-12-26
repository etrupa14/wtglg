import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { businessInvites, destinations, places } from "@/db/schema";
import { can, type StaffActor } from "@/lib/permissions";

/**
 * Answered invites that still need staff, for Review and the nav badge. Kept apart from the service so
 * Review (loaded on every admin page) doesn't pull in the photo and place services.
 */

/**
 * Things staff still have to do after the business answered. Shown on the place page and as a
 * "Business reply" in Review until someone marks them handled.
 */
export const ATTENTION_LABEL = {
  ready_to_publish: "Approved by the business: publish when ready",
  publish_blocked: "Approved by the business, but we couldn't publish it automatically",
  photos_not_ready: "Approved photos are still processing: approve them on the photos page",
  photos_need_approval: "Approved photos need a moderator to publish them",
  photo_unpublish_failed: "A photo the business declined is still public: take it down",
  followup_failed: "The business answered, but a follow-up step failed: check the place and its photos, then finish by hand",
  declined: "The business asked not to be listed",
  hide_failed: "The business asked not to be listed, but the place is still public: hide it",
  taken_down: "The business took its live page down from the link: it's hidden now. Don't put it back unless they ask",
} as const;
export type AttentionReason = keyof typeof ATTENTION_LABEL;

export type AttentionItem = {
  inviteId: string;
  placeId: string;
  placeName: string;
  destinationId: string;
  destinationName: string;
  respondedAt: Date;
  reasons: AttentionReason[];
  /** The place carries "Owner verified" now. */
  ownerVerified: boolean;
};

const scopeOf = (staff: StaffActor) =>
  staff.role === "admin" || staff.scopedDestinationIds.length === 0 ? undefined : inArray(places.destinationId, [...staff.scopedDestinationIds]);

/** Answered invites that still need a staff action, in the staff member's destinations. */
export async function listInviteAttention(staff: StaffActor, filters: { destinationId?: string; limit?: number } = {}): Promise<AttentionItem[]> {
  const rows = await db
    .select({
      inviteId: businessInvites.id,
      placeId: places.id,
      placeName: places.name,
      destinationId: destinations.id,
      destinationName: destinations.name,
      respondedAt: businessInvites.respondedAt,
      createdAt: businessInvites.createdAt,
      attention: businessInvites.attention,
      ownerVerifiedAt: places.ownerVerifiedAt,
    })
    .from(businessInvites)
    .innerJoin(places, eq(places.id, businessInvites.placeId))
    .innerJoin(destinations, eq(destinations.id, places.destinationId))
    .where(and(sql`jsonb_array_length(${businessInvites.attention}) > 0`, filters.destinationId ? eq(places.destinationId, filters.destinationId) : undefined, scopeOf(staff)))
    .orderBy(asc(businessInvites.respondedAt))
    .limit(filters.limit ?? 100);
  return rows
    .filter((r) => can(staff, "place.edit", { destinationId: r.destinationId }))
    .map((r) => ({
      inviteId: r.inviteId,
      placeId: r.placeId,
      placeName: r.placeName,
      destinationId: r.destinationId,
      destinationName: r.destinationName,
      respondedAt: r.respondedAt ?? r.createdAt,
      reasons: r.attention.filter((a): a is AttentionReason => a in ATTENTION_LABEL),
      ownerVerified: r.ownerVerifiedAt !== null,
    }));
}

/** How many answered invites still need staff (for the Review badge). */
export async function inviteAttentionCount(staff: StaffActor): Promise<number> {
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(businessInvites)
    .innerJoin(places, eq(places.id, businessInvites.placeId))
    .where(and(sql`jsonb_array_length(${businessInvites.attention}) > 0`, scopeOf(staff)));
  return n;
}

