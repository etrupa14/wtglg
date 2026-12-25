/**
 * Facts the public Terms, Privacy and Removal pages state. Change them here (and in docs/legal.md) so the
 * pages stay consistent with each other.
 *
 * TODO(before launch): the privacy@ and hello@ mailboxes must exist and be read, or every promise on those
 * pages is broken. Also fill in the operator's legal name and contact address (OPERATOR below).
 */
export const LEGAL = {
  lastUpdated: "2026-12-26",
  lastUpdatedLabel: "26 December 2026",
  privacyEmail: "privacy@wtggrlg.com",
  contactEmail: "hello@wtggrlg.com",
  /** TODO(before launch): the operator's full legal name and a postal address in the Philippines. */
  operator: "the person who runs wtggrlg (the project owner)",
  /** What we aim for on removal requests. Policy, not enforced by code: staff work the Review queue. */
  responseBusinessDays: 3,
  /** Retention commitments (see docs/legal.md for which are implemented). */
  guestInactiveMonths: 12,
  requesterDetailsMonths: 12,
  removedPhotoOriginalMonths: 12,
  /** "Ask the business" preview links (built separately, /preview/<token>) expire after this many days. */
  previewLinkDays: 30,
  /** A business's consent record is kept while the listing/photos are shown, plus this long after (proof of permission). */
  consentRecordYears: 3,
  /** Nightly database dumps expire after 30 days, plus 14 days of S3 versioning (deploy/backup.sh, infra). */
  backupDays: 45,
} as const;
