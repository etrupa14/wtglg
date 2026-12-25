import type { Metadata } from "next";
import "@/styles/admin.css";
import "@/styles/admin-simple.css";

export const metadata: Metadata = {
  title: { default: "Staff", template: "%s · wtggrlg staff" },
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return <div className="admin-root">{children}</div>;
}
