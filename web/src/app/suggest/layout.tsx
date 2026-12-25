import type { Metadata } from "next";
import "@/styles/submissions.css";
import "@/styles/forms.css";

export const metadata: Metadata = { title: "Suggest a place" };

export default function SuggestLayout({ children }: LayoutProps<"/suggest">) {
  return <div className="results sg-page">{children}</div>;
}
