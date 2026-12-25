import type { Metadata } from "next";
import Link from "next/link";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { categories } from "@/db/schema";
import { requireCan } from "@/lib/auth/session";
import { CategoryForm } from "./CategoryForm";

export const metadata: Metadata = { title: "Categories" };

export default async function CategoriesPage({ searchParams }: PageProps<"/admin/categories">) {
  await requireCan("category.manage");
  const { edit } = await searchParams;
  const rows = await db.select().from(categories).orderBy(asc(categories.sortOrder), asc(categories.name));
  const editing = typeof edit === "string" ? rows.find((r) => r.id === edit) : undefined;

  return (
    <>
      <h1 className="admin-h1">Categories</h1>

      <section className="admin-card" aria-labelledby="form-h">
        <div className="admin-head">
          <h2 className="admin-h2" id="form-h">{editing ? `Edit ${editing.name}` : "New category"}</h2>
          {editing && <Link href="/admin/categories" className="admin-link">Cancel</Link>}
        </div>
        <CategoryForm initial={editing} />
      </section>

      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr><th>Name</th><th>Plural</th><th>Slug</th><th>Icon</th><th className="num">Order</th><th /></tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id}>
                <td>{c.name}</td>
                <td>{c.plural}</td>
                <td className="admin-muted">{c.slug}</td>
                <td className="admin-muted">{c.icon || "—"}</td>
                <td className="num">{c.sortOrder}</td>
                <td><Link className="admin-link" href={`/admin/categories?edit=${c.id}`}>Edit</Link></td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={6} className="admin-muted">No categories yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
