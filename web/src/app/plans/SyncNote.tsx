"use client";

import { useSyncStatus } from "@/lib/plans/store";

/** Only speaks up when the server can't be reached: plans are still safe on this device. */
export function SyncNote() {
  const { error } = useSyncStatus();
  if (!error) return null;
  return (
    <p role="status" className="sync-note">
      Couldn’t reach the server just now. Your plans are safe on this device and will sync when you’re back online.
    </p>
  );
}
