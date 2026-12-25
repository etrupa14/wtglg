import { importedFromLabel } from "@/lib/imports/client";
import type { QueueItem, QueueKind } from "@/lib/submissions";

export const KIND_LABEL: Record<QueueKind, string> = { new_place: "New places", edit: "Edits", report: "Reports" };
export const KIND_SINGULAR: Record<QueueKind, string> = { new_place: "New place", edit: "Edit", report: "Report" };

export const REPORT_REASON_LABEL: Record<string, string> = {
  owner_unlist: "Owner wants it unlisted",
  photo_removal: "Photo removal request",
  wrong_info: "Wrong or outdated info",
  closed: "Closed or gone",
  duplicate: "Listed twice",
  inappropriate: "Shouldn't be listed",
  other: "Something else",
};

export const RELATIONSHIP_LABEL: Record<string, string> = { owner: "Owner", manager: "Manager", photographer: "Photographer" };

export const FIELD_LABEL: Record<string, string> = {
  name: "Name", description: "About", area: "Area", address: "Address", phone: "Phone", website: "Website", hours: "Hours", tip: "Tip", categoryId: "Category",
};

/** "3 h ago", "2 d ago": the queue is about how long things have waited. */
export function age(date: Date, now = Date.now()): string {
  const minutes = Math.max(0, Math.round((now - date.getTime()) / 60_000));
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

export const str = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");

/** One-line title for a row. */
export function titleOf(item: QueueItem): string {
  if (item.kind === "new_place") return str(item.payload.name) || "Untitled suggestion";
  return item.place?.name ?? "Deleted place";
}

export function summaryOf(item: QueueItem): string {
  if (item.kind === "edit") {
    const changes = (item.payload.changes ?? {}) as Record<string, unknown>;
    const fields = [...new Set(Object.keys(changes).map((k) => (k === "lat" || k === "lng" ? "Pin" : (FIELD_LABEL[k] ?? k))))];
    return `Changes: ${fields.join(", ")}`;
  }
  if (item.kind === "report") return REPORT_REASON_LABEL[str(item.payload.reason)] ?? "Report";
  return (str(item.payload.why) || str(item.payload.description)).slice(0, 140);
}

/** Only http(s) links are clickable; anything else a visitor typed is shown as plain text. */
export const isWebUrl = (value: string) => /^https?:\/\/[^\s]+$/i.test(value);

export const ORIGINS = ["community", "import"] as const;
export const ORIGIN_LABEL: Record<(typeof ORIGINS)[number], string> = { community: "Visitors", import: "Imports" };

/** "Imported from Facebook post" for import items; null otherwise. */
export const sourceBadge = (item: QueueItem): string | null => (item.origin === "import" && item.source ? importedFromLabel(item.source.platform) : item.origin === "import" ? "Imported" : null);
