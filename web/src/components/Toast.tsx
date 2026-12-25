"use client";

import Link from "next/link";
import { useEffect } from "react";

export type ToastMessage = { text: string; href?: string; linkText?: string; key: number };

/** A short confirmation that disappears after a few seconds; announced to screen readers. */
export function Toast({ message, onDone }: { message: ToastMessage | null; onDone: () => void }) {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(onDone, 4000);
    return () => clearTimeout(t);
  }, [message, onDone]);

  return (
    <div role="status" aria-live="polite">
      {message && (
        <div className="toast" key={message.key}>
          {message.text}
          {message.href && <Link href={message.href}>{message.linkText ?? "View"}</Link>}
        </div>
      )}
    </div>
  );
}
