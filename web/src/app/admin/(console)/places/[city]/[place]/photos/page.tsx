import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { places } from "@/db/schema";
import { placeIdFromAdminPath } from "@/lib/places/admin-path";
import { requireStaff } from "@/lib/auth/session";
import { can, canEditPlace, canViewPlace } from "@/lib/permissions";
import { listPlacePhotos } from "@/lib/photos/admin";
import "@/styles/photos.css";
import "@/styles/photo-batch.css";
import { ManagePhotos, type ManagePhoto } from "./ManagePhotos";
import { StaffPhotoUpload } from "./StaffPhotoUpload";

export const metadata: Metadata = { title: "Place photos" };

const dateTime = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" });

export default async function PlacePhotosPage({ params }: PageProps<"/admin/places/[city]/[place]/photos">) {
  const { city, place: slug } = await params;
  const staff = await requireStaff();
  const id = await placeIdFromAdminPath(city, slug);
  if (!id) notFound();
  const [place] = await db.select({ id: places.id, name: places.name, destinationId: places.destinationId, status: places.status, createdById: places.createdById }).from(places).where(eq(places.id, id)).limit(1);
  // Same 404 for "no such place" and "not yours": we don't confirm which ids exist.
  if (!place || !(canViewPlace(staff, place) || can(staff, "photo.approve", { destinationId: place.destinationId }))) notFound();

  const photos = await listPlacePhotos(place.id);
  const canUpload = canEditPlace(staff, place);
  const canModerate = can(staff, "photo.approve", { destinationId: place.destinationId });

  const rows: ManagePhoto[] = photos.map((p) => ({
    id: p.id,
    placeId: p.placeId,
    status: p.status,
    isCover: p.isCover,
    processed: p.processed,
    caption: p.caption,
    credit: p.credit,
    sourceUrl: p.sourceUrl,
    source: p.source,
    placeName: place.name,
    previewUrl: p.previewUrl,
    meta: `${p.submitter.kind === "staff" ? `Staff: ${p.submitter.label}` : p.submitter.label} · ${dateTime.format(p.createdAt)}`,
  }));

  return (
    <>
      <div className="admin-head">
        <h1 className="admin-h1">Photos: {place.name}</h1>
        <div className="admin-actions">
          <Link href={`/admin/places/${city}/${slug}`} className="admin-link">Back to place</Link>
          {canModerate && <Link href="/admin/photos" className="admin-link">All photos to review</Link>}
        </div>
      </div>

      {canUpload && (
        <section className="admin-card" aria-labelledby="upload-h">
          <h2 className="admin-h2" id="upload-h">Add photos</h2>
          <StaffPhotoUpload placeId={place.id} placeName={place.name} canPublish={canModerate} />
        </section>
      )}

      <h2 className="admin-h2">All photos ({photos.length})</h2>
      <ManagePhotos placeId={place.id} photos={rows} canModerate={canModerate} />
    </>
  );
}
