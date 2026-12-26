import { eq } from "drizzle-orm";
import { db } from "@/db";
import { places } from "@/db/schema";
import { requireStaff } from "@/lib/auth/session";
import { ATTENTION_LABEL, inviteHistory, listInvitesForPlace, socialIdentifiers } from "@/lib/invites";
import { can } from "@/lib/permissions";
import { listPlacePhotos } from "@/lib/photos/admin";
import { InviteManager, type PanelInvite } from "../../../invites/InviteManager";
import "@/styles/invites.css";

const fmt = (d: Date | null) =>
  d ? d.toLocaleString("en-PH", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" }) : null;

/**
 * "Ask the business": staff send the business a private preview of this place and see the answer.
 * Self-contained (loads its own data); renders nothing for staff who can't edit the place.
 */
export async function BusinessInvitePanel({ placeId }: { placeId: string }) {
  const staff = await requireStaff();
  const [place] = await db.select({ id: places.id, name: places.name, status: places.status, destinationId: places.destinationId }).from(places).where(eq(places.id, placeId)).limit(1);
  if (!place || !can(staff, "place.edit", { destinationId: place.destinationId }) || place.status === "merged") return null;

  const [invites, photos, social] = await Promise.all([listInvitesForPlace(staff, placeId), listPlacePhotos(placeId), socialIdentifiers(placeId)]);
  const history = await inviteHistory(invites.map((i) => i.id));

  const panelInvites: PanelInvite[] = invites.map((i) => ({
    id: i.id,
    kind: i.kind,
    status: i.status,
    autoPublish: i.autoPublish,
    tokenHint: i.tokenHint,
    createdAt: fmt(i.createdAt)!,
    createdByName: i.createdByName,
    expiresAt: fmt(i.expiresAt)!,
    openedAt: fmt(i.openedAt),
    respondedAt: fmt(i.respondedAt),
    revokedAt: fmt(history.find((h) => h.entityId === i.id && h.action === "business_invite.revoke")?.createdAt ?? null),
    responder: i.responder,
    note: i.note,
    requestedChanges: i.requestedChanges,
    submissionId: i.submissionId,
    attention: i.attention.map((a) => ATTENTION_LABEL[a]),
    photos: i.photos,
  }));

  return (
    <InviteManager
      placeId={place.id}
      placeName={place.name}
      placeStatus={place.status}
      invites={panelInvites}
      photos={photos.filter((p) => p.status !== "rejected").map((p) => ({ id: p.id, previewUrl: p.previewUrl, status: p.status, processed: p.processed }))}
      social={social}
    />
  );
}
