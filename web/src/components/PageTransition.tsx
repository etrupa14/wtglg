"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PoseGr } from "@/components/brand/Poses";

/**
 * The "Lacing up…" moment between public pages. Every move to another page shows it for at least MIN_MS, then
 * as long as the next page needs, so it never flashes. Filters and tabs that only change the query string, hash
 * links, new tabs, downloads, other sites and /admin skip it.
 */
export const MIN_MS = 800;
const FAILSAFE_MS = 8000;
const EVENT = "wtg:navstart";

/** Call with the target right before router.push/replace: links are caught on their own. Same-page moves skip it. */
export function startPageTransition(href: string) {
  const to = new URL(href, location.href);
  if (to.origin !== location.origin || to.pathname === location.pathname || to.pathname.startsWith("/admin")) return;
  window.dispatchEvent(new Event(EVENT));
}

function isPageLink(e: MouseEvent): boolean {
  // Runs in the capture phase, before next/link's own handler calls preventDefault on every link it routes.
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
  const target = e.target as Element | null;
  const a = target?.closest?.("a");
  // A button inside a link (a card's Save) does its own thing.
  const control = target?.closest?.("button, input, select, textarea, [role=button]");
  if (control && a?.contains(control)) return false;
  if (!a || !a.href || a.hasAttribute("download") || (a.target && a.target !== "_self")) return false;
  const to = new URL(a.href, location.href);
  if (to.origin !== location.origin) return false;
  if (to.pathname === location.pathname) return false;
  if (to.pathname.startsWith("/admin") || to.pathname.startsWith("/api")) return false;
  return true;
}

export function PageTransition() {
  const pathname = usePathname();
  const [shown, setShown] = useState(false);
  const startedAt = useRef(0);
  const fromPath = useRef(pathname);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; };
    const start = () => {
      if (location.pathname.startsWith("/admin")) return;
      clear();
      fromPath.current = location.pathname;
      startedAt.current = performance.now();
      setShown(true);
      timers.current.push(window.setTimeout(() => setShown(false), FAILSAFE_MS));
    };
    const onClick = (e: MouseEvent) => { if (isPageLink(e)) start(); };
    document.addEventListener("click", onClick, true);
    window.addEventListener(EVENT, start);
    return () => { clear(); document.removeEventListener("click", onClick, true); window.removeEventListener(EVENT, start); };
  }, []);

  // The new page has rendered: keep the moment up until MIN_MS has passed, then let it go.
  useEffect(() => {
    if (!shown || pathname === fromPath.current) return;
    const left = Math.max(0, MIN_MS - (performance.now() - startedAt.current));
    const t = window.setTimeout(() => setShown(false), left);
    return () => clearTimeout(t);
  }, [pathname, shown]);

  if (!shown) return null;
  return (
    <div className="page-transition" role="status" aria-live="polite">
      <PoseGr height={110} className="brand-pose-bob" />
      <p>Lacing up…</p>
    </div>
  );
}
