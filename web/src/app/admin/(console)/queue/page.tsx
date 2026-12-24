import type { Metadata } from "next";
import { requireCan } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Queue" };

export default async function QueuePage() {
  await requireCan("submission.review");
  return (
    <>
      <h1 className="admin-h1">Queue</h1>
      <p className="help">Submissions waiting for review will appear here. Coming in a later milestone.</p>
    </>
  );
}
