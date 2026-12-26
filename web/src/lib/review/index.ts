import "server-only";
import { and, asc, count, eq, inArray, isNotNull, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { destinations, photoPermissions, photos, places, user } from "@/db/schema";
import { canAnywhere, type StaffActor } from "../permissions";
import { PLATFORM_LABEL } from "../imports/url";
import { ATTENTION_LABEL, inviteAttentionCount, listInviteAttention } from "../invites/attention";
import { isRequestReason, listQueue, queueCounts, type QueueItem, type RequestReason } from "../submissions";

/**
 * Everything waiting for a human, in one list: visitor suggestions (new place, edit, report), staff imports,
 * pending photos (only ones whose upload was confirmed: a requested-but-never-uploaded row has no file) and places staff saved as drafts. Each source keeps its own permission and destination scope.
 * Removal requests (an owner asking to be unlisted, a photographer asking for a photo to come down) come first.
 */

/** "business": an answer from a business we asked for permission (see lib/invites) that needs staff. */
export type ReviewType = "new_place" | "edit" | "report" | "takedown" | "import" | "photo" | "draft" | "business";

/** Removal requests from owners and photographers: their own chip, and listed before everything else. */
export const TAKEDOWN_LABEL: Record<RequestReason, string> = {
  owner_unlist: "Owner wants it unlisted",
  photo_removal: "Photo removal request",
};

export const REVIEW_TYPE_LABEL: Record<Exclude<ReviewType, "import" | "takedown">, string> = {
  new_place: "New place",
  edit: "Edit",
  report: "Report",
  photo: "Photo",
  draft: "Staff draft",
  business: "Business reply",
};

export type ReviewItem = {
  /** Unique across types (submission, photo and place ids never collide, but this keeps React keys obvious). */
  key: string;
  type: ReviewType;
  /** "Import from Facebook" etc. for imports; the plain type label otherwise. */
  label: string;
  placeName: string;
  destinationId: string | null;
  destinationName: string | null;
  createdAt: Date;
  /** The existing screen where this item is decided. */
  href: string;
  /** One line of context when the label alone doesn't say it (business replies, who sent or added a place). */
  detail?: string;
  /** Business replies: whether the place is "Owner verified" now. */
  ownerVerified?: boolean;
};

const MAX_ROWS = 100;

const scopeOf = (staff: StaffActor, column: Parameters<typeof inArray>[0]): SQL | undefined =>
  staff.role === "admin" || staff.scopedDestinationIds.length === 0 ? undefined : inArray(column, [...staff.scopedDestinationIds]);

const str = (v: unknown) => (typeof v === "string" ? v : "");

function fromSubmission(item: QueueItem): ReviewItem {
  const isImport = item.origin === "import" && item.kind === "new_place";
  const reason = item.kind === "report" ? item.payload.reason : undefined;
  const takedown = isRequestReason(reason) ? reason : null;
  if (item.origin === "business") {
    return {
      key: `submission:${item.id}`, type: "business", label: REVIEW_TYPE_LABEL.business, detail: "Suggested changes to their listing",
      placeName: item.place?.name ?? "Deleted place", destinationId: item.destinationId, destinationName: item.destinationName, createdAt: item.createdAt, href: `/admin/queue/${item.id}`,
    };
  }
  return {
    key: `submission:${item.id}`,
    type: isImport ? "import" : takedown ? "takedown" : item.kind,
    label: isImport ? (item.source ? `Import from ${PLATFORM_LABEL[item.source.platform]}` : "Import") : takedown ? TAKEDOWN_LABEL[takedown] : REVIEW_TYPE_LABEL[item.kind],
    placeName: item.kind === "new_place" ? str(item.payload.name) || "Untitled suggestion" : (item.place?.name ?? "Deleted place"),
    destinationId: item.destinationId,
    destinationName: item.destinationName,
    ...(item.guest?.nickname ? { detail: `From ${item.guest.nickname}` } : {}),
    createdAt: item.createdAt,
    href: `/admin/queue/${item.id}`,
  };
}

/** What is waiting for this staff member, oldest first, optionally for one destination. Capped; `reviewCount` has the true total. */
export async function listReview(staff: StaffActor, filters: { destinationId?: string } = {}): Promise<ReviewItem[]> {
  const { destinationId } = filters;
  const [submissionItems, photoRows, draftRows, attentionRows] = await Promise.all([
    canAnywhere(staff, "submission.review")
      ? listQueue(staff, { status: "pending", destinationId, limit: MAX_ROWS }).then((r) => r.items.map(fromSubmission))
      : [],
    canAnywhere(staff, "photo.approve")
      ? db
          .select({ id: photos.id, placeId: places.id, placeName: places.name, destinationId: destinations.id, destinationName: destinations.name, createdAt: photos.createdAt, permission: photoPermissions.permission, ownerVerifiedAt: places.ownerVerifiedAt })
          .from(photos)
          .innerJoin(places, eq(places.id, photos.placeId))
          .innerJoin(destinations, eq(destinations.id, places.destinationId))
          .leftJoin(photoPermissions, eq(photoPermissions.photoId, photos.id))
          .where(and(eq(photos.status, "pending"), isNotNull(photos.confirmedAt), destinationId ? eq(places.destinationId, destinationId) : undefined, scopeOf(staff, places.destinationId)))
          .orderBy(asc(photos.createdAt))
          .limit(MAX_ROWS)
      : [],
    canAnywhere(staff, "place.edit")
      ? db
          .select({ id: places.id, placeName: places.name, destinationId: destinations.id, destinationName: destinations.name, createdAt: places.createdAt, addedBy: user.name })
          .from(places)
          .innerJoin(destinations, eq(destinations.id, places.destinationId))
          .leftJoin(user, eq(user.id, places.createdById))
          .where(and(eq(places.status, "pending"), destinationId ? eq(places.destinationId, destinationId) : undefined, scopeOf(staff, places.destinationId)))
          .orderBy(asc(places.createdAt))
          .limit(MAX_ROWS)
      : [],
    canAnywhere(staff, "place.edit") ? listInviteAttention(staff, { destinationId, limit: MAX_ROWS }) : [],
  ]);

  const photoItems: ReviewItem[] = photoRows.map((p) => ({
    key: `photo:${p.id}`, type: p.permission === "business_consent" ? "business" : "photo",
    label: p.permission === "business_consent" ? REVIEW_TYPE_LABEL.business : REVIEW_TYPE_LABEL.photo,
    ...(p.permission === "business_consent" ? { detail: "Photo from the business", ownerVerified: p.ownerVerifiedAt !== null } : {}),
    placeName: p.placeName, destinationId: p.destinationId, destinationName: p.destinationName, createdAt: p.createdAt, href: `/admin/places/${p.placeId}/photos`,
  }));
  const businessItems: ReviewItem[] = attentionRows.map((a) => ({
    key: `business:${a.inviteId}`, type: "business", label: REVIEW_TYPE_LABEL.business, detail: a.reasons.map((r) => ATTENTION_LABEL[r]).join(" · "), ownerVerified: a.ownerVerified,
    placeName: a.placeName, destinationId: a.destinationId, destinationName: a.destinationName, createdAt: a.respondedAt, href: `/admin/places/${a.placeId}`,
  }));
  const draftItems: ReviewItem[] = draftRows.map((p) => ({
    key: `draft:${p.id}`, type: "draft", label: REVIEW_TYPE_LABEL.draft, ...(p.addedBy ? { detail: `Added by ${p.addedBy}` } : {}), placeName: p.placeName,
    destinationId: p.destinationId, destinationName: p.destinationName, createdAt: p.createdAt, href: `/admin/places/${p.id}`,
  }));

  const urgent = (i: ReviewItem) => (i.type === "takedown" ? 0 : 1);
  return [...submissionItems, ...photoItems, ...draftItems, ...businessItems]
    .sort((a, b) => urgent(a) - urgent(b) || a.createdAt.getTime() - b.createdAt.getTime() || a.key.localeCompare(b.key))
    .slice(0, MAX_ROWS);
}

/** Total waiting for this staff member (the nav badge): submissions + photos + staff drafts + business replies, each only if they may act on it. */
export async function reviewCount(staff: StaffActor): Promise<number> {
  const [submissionTotal, photoTotal, draftTotal, businessTotal] = await Promise.all([
    canAnywhere(staff, "submission.review") ? queueCounts(staff).then((c) => c.new_place + c.edit + c.report) : 0,
    canAnywhere(staff, "photo.approve")
      ? db
          .select({ n: count() })
          .from(photos)
          .innerJoin(places, eq(places.id, photos.placeId))
          .where(and(eq(photos.status, "pending"), isNotNull(photos.confirmedAt), scopeOf(staff, places.destinationId)))
          .then(([r]) => r.n)
      : 0,
    canAnywhere(staff, "place.edit")
      ? db
          .select({ n: count() })
          .from(places)
          .where(and(eq(places.status, "pending"), scopeOf(staff, places.destinationId)))
          .then(([r]) => r.n)
      : 0,
    canAnywhere(staff, "place.edit") ? inviteAttentionCount(staff) : 0,
  ]);
  return submissionTotal + photoTotal + draftTotal + businessTotal;
}
