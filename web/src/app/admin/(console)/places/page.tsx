import type { Metadata } from "next";
import { requireCan } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Places" };

export default async function PlacesPage() {
  await requireCan("place.edit");
  return (
    <>
      <h1 className="admin-h1">Places</h1>
      <p className="help">Browse and edit approved places here. Coming in a later milestone.</p>
    </>
  );
}
