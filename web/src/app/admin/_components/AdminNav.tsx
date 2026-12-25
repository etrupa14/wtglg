"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Item = { href: string; label: string; count?: number };

/** The two main places in the staff area. Marks the current one; the review count is read out with the label. */
export function AdminNav({ items }: { items: Item[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Staff" className="admin-nav">
      {items.map((item) => (
        <Link key={item.href} href={item.href} aria-current={pathname === item.href || pathname.startsWith(`${item.href}/`) ? "page" : undefined}>
          {item.label}
          {item.count ? (
            <span className="admin-nav-count">
              {item.count > 99 ? "99+" : item.count}
              <span className="sr-only"> waiting</span>
            </span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}
