import { notFound, permanentRedirect } from "next/navigation";
import { requireStaff } from "@/lib/auth/session";
import { adminPlacePath, isUuid } from "@/lib/places/admin-path";

/**
 * Old staff links used the place id (/admin/places/<uuid>); they redirect to the slug URL
 * (/admin/places/pasig/yohannes-cafe), keeping ?saved=… banners. Anything else here is a 404.
 */
export default async function LegacyPlaceIdPage({ params, searchParams }: PageProps<"/admin/places/[city]">) {
  const { city } = await params;
  await requireStaff();
  if (!isUuid(city)) notFound();
  const to = await adminPlacePath(city);
  if (to === "/admin/places") notFound();
  const sp = new URLSearchParams(Object.entries(await searchParams).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
  permanentRedirect(`${to}${sp.size ? `?${sp}` : ""}`);
}
