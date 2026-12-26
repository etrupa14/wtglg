import type { Metadata } from "next";
import Link from "next/link";
import { requireCanAnywhere } from "@/lib/auth/session";
import { facebookFetchEnabled } from "@/lib/feature-flags";
import { can } from "@/lib/permissions";
import { PlaceEditor } from "../PlaceEditor";
import { allCategories, allTagGroups, editableDestinations, neighbourhoodPickerData } from "../queries";
import "@/styles/admin-places.css";
import "@/styles/place-form.css";

export const metadata: Metadata = { title: "Add place" };

export default async function NewPlacePage() {
  const staff = await requireCanAnywhere("place.contribute");
  // Cities come back in the order staff set (sort order).
  const [destinations, categories, tags] = await Promise.all([editableDestinations(staff), allCategories(), allTagGroups()]);
  const approvable = destinations.filter((d) => can(staff, "place.approve", { destinationId: d.id })).map((d) => d.id);
  const hoods = await neighbourhoodPickerData(staff, destinations.map((d) => d.id));

  return (
    <>
      <div className="admin-head">
        <h1 className="admin-h1">Add a place</h1>
        <Link href="/admin/places" className="admin-link">Back to places</Link>
      </div>
      {destinations.length === 0 || categories.length === 0 ? (
        <div className="as-empty">
          <p className="admin-h2">You can&apos;t add places yet.</p>
          <p className="help">
            {destinations.length === 0 ? "There is no city you may add places to yet. Ask an admin to check your access." : "There are no categories yet. Ask an admin to add one."}
          </p>
        </div>
      ) : (
        <PlaceEditor
          mode="add"
          destinations={destinations}
          categories={categories}
          tagGroups={tags}
          approvableDestinationIds={approvable}
          facebookFetch={facebookFetchEnabled()}
          {...hoods}
        />
      )}
    </>
  );
}
