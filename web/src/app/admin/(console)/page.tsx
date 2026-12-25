import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth/session";

export default async function AdminHome() {
  await requireStaff();
  redirect("/admin/places");
}
