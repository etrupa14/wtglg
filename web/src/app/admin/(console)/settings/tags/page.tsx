import type { Metadata } from "next";
import Link from "next/link";
import { asc, count } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db } from "@/db";
import { categories, placeTags } from "@/db/schema";
import { requireCan } from "@/lib/auth/session";
import { listTagGroups } from "@/lib/places";
import { NewGroup, TagGroupCard } from "./TagSettings";
import "@/styles/place-form.css";
import "@/styles/tag-settings.css";

export const metadata: Metadata = { title: "Tags" };

export default async function TagSettingsPage() {
  await requireCan("category.manage");
  const [groups, categoryRows, usageRows] = await Promise.all([
    listTagGroups(db),
    db.select({ id: categories.id, name: categories.name }).from(categories).orderBy(asc(categories.sortOrder), asc(categories.name)),
    db.select({ tagId: placeTags.tagId, places: count() }).from(placeTags).groupBy(placeTags.tagId),
  ]);
  const usage = Object.fromEntries(usageRows.map((r) => [r.tagId, r.places]));
  const homeGroup = Object.fromEntries(groups.flatMap((g) => g.tags.filter((t) => t.home).map((t) => [t.id, g.label])));

  return (
    <div className="ts">
      <Link href="/admin/settings" className="admin-link ts-back">
        <ArrowLeft aria-hidden /> Settings
      </Link>
      <header className="ts-head">
        <h1 className="admin-h1">Tags</h1>
        <p className="help">
          What staff pick on a place and visitors filter by. Renaming keeps the slug, so links and filters keep working. Hide a tag instead of deleting it: places keep it.
        </p>
      </header>
      {groups.map((g) => (
        <TagGroupCard key={g.id} group={g} categories={categoryRows} usage={usage} homeGroup={homeGroup} />
      ))}
      <NewGroup categories={categoryRows} />
    </div>
  );
}
