import type { Metadata } from "next";
import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { destinations } from "@/db/schema";
import { requireCanAnywhere } from "@/lib/auth/session";
import { facebookFetchEnabled } from "@/lib/feature-flags";
import { can } from "@/lib/permissions";
import { allCategories } from "../../places/queries";
import { ImportForm } from "../ImportForm";

export const metadata: Metadata = { title: "New import" };

export default async function NewImportPage() {
  const staff = await requireCanAnywhere("import.create");
  const [all, categories] = await Promise.all([
    db.select({ id: destinations.id, name: destinations.name }).from(destinations).where(eq(destinations.isActive, true)).orderBy(asc(destinations.sortOrder), asc(destinations.name)),
    allCategories(),
  ]);
  const options = all.filter((d) => can(staff, "import.create", { destinationId: d.id }));

  return (
    <>
      <div className="admin-head">
        <h1 className="admin-h1">New import</h1>
        <Link href="/admin/imports" className="admin-link">Back to imports</Link>
      </div>
      {options.length === 0 || categories.length === 0 ? (
        <div className="admin-card">
          <p className="admin-h2">You can&apos;t import places yet.</p>
          <p className="help">{options.length === 0 ? "There is no destination you may import into. Ask an admin to check your access." : "There are no categories yet. Ask an admin to add one."}</p>
        </div>
      ) : (
        <ImportForm destinations={options} categories={categories} facebookFetch={facebookFetchEnabled()} />
      )}
    </>
  );
}
