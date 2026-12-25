import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { requireCanAnywhere } from "@/lib/auth/session";
import { PLATFORM_LABEL, listImports } from "@/lib/imports";
import { age } from "../queue/_lib/format";
import { StatusBadge } from "../places/StatusBadge";

export const metadata: Metadata = { title: "Imports" };

export default async function ImportsPage({ searchParams }: PageProps<"/admin/imports">) {
  const staff = await requireCanAnywhere("import.create");
  const sp = await searchParams;
  const sent = Number(typeof sp.sent === "string" ? sp.sent : "");
  const imports = await listImports(staff);

  return (
    <>
      <div className="admin-head">
        <h1 className="admin-h1">Imports</h1>
        <Link href="/admin/imports/new" className="btn btn-primary btn-sm"><Plus aria-hidden /> New import</Link>
      </div>
      {Number.isInteger(sent) && sent > 0 && (
        <p className="sq-banner" role="status">
          Sent {sent} place{sent > 1 ? "s" : ""} to the <Link href="/admin/queue?origin=import" className="admin-link">review queue</Link>.
        </p>
      )}
      <p className="help">Staff-only. Links are kept for reference and never shown on the public site.</p>
      {imports.length === 0 ? (
        <p className="help">No imports yet.</p>
      ) : (
        <ul className="im-list">
          {imports.map((imp) => (
            <li key={imp.id} className="im-item">
              <div className="im-item-top">
                <span className="badge badge-gem">{PLATFORM_LABEL[imp.platform]}</span>
                <a href={imp.url} target="_blank" rel="noopener noreferrer nofollow" className="admin-link im-host">{imp.host}</a>
              </div>
              <p className="help">
                {imp.createdByName ?? "Former staff"} · {age(imp.createdAt)} · {imp.places.length} place{imp.places.length === 1 ? "" : "s"}
              </p>
              <ul className="im-places">
                {imp.places.map((p) => (
                  <li key={p.submissionId}>
                    <Link href={`/admin/queue/${p.submissionId}`} className="admin-link">{p.name}</Link>
                    <StatusBadge status={p.status === "pending" ? "pending" : p.status === "rejected" ? "rejected" : "approved"} />
                    <span className="help">{p.status}{p.destinationName ? ` · ${p.destinationName}` : ""}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
