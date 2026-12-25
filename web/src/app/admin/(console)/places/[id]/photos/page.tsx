import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { places } from "@/db/schema";
import { requireStaff } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { listPlacePhotos } from "@/lib/photos/admin";
import "@/styles/photos.css";
import { PhotoCard } from "../../../photos/PhotoCard";
import { StaffPhotoUpload } from "./StaffPhotoUpload";

export const metadata: Metadata = { title: "Place photos" };

export default async function PlacePhotosPage({ params }: PageProps<"/admin/places/[id]/photos">) {
  const { id } = await params;
  const staff = await requireStaff();
  if (!z.uuid().safeParse(id).success) notFound();
  const [place] = await db.select({ id: places.id, name: places.name, destinationId: places.destinationId }).from(places).where(eq(places.id, id)).limit(1);
  // Same 404 for "no such place" and "not yours": we don't confirm which ids exist.
  if (!place || !(can(staff, "place.edit", { destinationId: place.destinationId }) || can(staff, "photo.approve", { destinationId: place.destinationId }))) notFound();

  const photos = await listPlacePhotos(place.id);
  const canUpload = can(staff, "place.edit", { destinationId: place.destinationId });

  return (
    <>
      <div className="admin-head">
        <h1 className="admin-h1">Photos: {place.name}</h1>
        <Link href="/admin/photos" className="admin-link">All photos to review</Link>
      </div>

      {canUpload && (
        <section className="admin-card" aria-labelledby="upload-h">
          <h2 className="admin-h2" id="upload-h">Add a photo</h2>
          <StaffPhotoUpload placeId={place.id} />
        </section>
      )}

      <h2 className="admin-h2">All photos ({photos.length})</h2>
      {photos.length === 0 ? (
        <p className="help" role="status">No photos yet.</p>
      ) : (
        <ul className="ph-grid">
          {photos.map((photo) => (
            <li key={photo.id}>
              <PhotoCard photo={photo} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
