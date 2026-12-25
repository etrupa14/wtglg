const when = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" });
const day = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeZone: "Asia/Manila" });

export const formatDateTime = (d: Date) => when.format(d);
export const formatDate = (d: Date) => day.format(d);

export const STATUS_LABEL: Record<string, string> = {
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
  hidden: "Hidden",
  merged: "Merged",
};

export const IDENTIFIER_LABEL: Record<string, string> = {
  phone: "Phone",
  website_domain: "Website",
  facebook_url: "Facebook",
  instagram_handle: "Instagram",
  threads_handle: "Threads",
  google_place_id: "Google place id",
};
