import type { Metadata } from "next";
import { requireCanAnywhere } from "@/lib/auth/session";
import { listPendingPhotos } from "@/lib/photos/admin";
import "@/styles/photos.css";
import { PhotoCard } from "./PhotoCard";

export const metadata: Metadata = { title: "Photos to review" };

const LIMIT = 100;

export default async function PhotoReviewPage() {
  const staff = await requireCanAnywhere("photo.approve");
  const pending = await listPendingPhotos(staff, LIMIT);

  return (
    <>
      <h1 className="admin-h1">Photos to review</h1>
      <p className="help">Pending photos, oldest first. Only approved photos are shown to visitors.</p>
      {pending.length >= LIMIT && <p className="help">Showing the oldest {LIMIT}; the rest appear as you clear these.</p>}
      {pending.length === 0 ? (
        <p className="admin-card" role="status">Nothing waiting. New photos from visitors will show up here.</p>
      ) : (
        <ul className="ph-review">
          {pending.map((photo) => (
            <li key={photo.id}>
              <PhotoCard photo={photo} review />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
