import type { Metadata } from "next";
import Link from "next/link";
import { requireCanAnywhere } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { PlaceForm } from "../PlaceForm";
import { allCategories, editableDestinations } from "../queries";
import "@/styles/admin-places.css";

export const metadata: Metadata = { title: "New place" };

export default async function NewPlacePage() {
  const staff = await requireCanAnywhere("place.edit");
  const [destinations, categories] = await Promise.all([editableDestinations(staff), allCategories()]);
  const approvable = destinations.filter((d) => can(staff, "place.approve", { destinationId: d.id })).map((d) => d.id);

  return (
    <>
      <div className="admin-head">
        <h1 className="admin-h1">New place</h1>
        <Link href="/admin/places" className="admin-link">Back to places</Link>
      </div>
      {destinations.length === 0 || categories.length === 0 ? (
        <div className="admin-card">
          <p className="admin-h2">You can&apos;t add places yet.</p>
          <p className="help">
            {destinations.length === 0 ? "There is no destination you may add places to. Ask an admin to check your access." : "There are no categories yet. Ask an admin to add one."}
          </p>
        </div>
      ) : (
        <PlaceForm destinations={destinations} categories={categories} approvableDestinationIds={approvable} />
      )}
    </>
  );
}
