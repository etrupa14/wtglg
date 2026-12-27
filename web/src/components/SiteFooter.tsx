import Link from "next/link";

/** Site-wide footer: the tagline, About and the legal links (terms, privacy, removal requests). Hidden on staff screens (admin.css). */
export function SiteFooter() {
  return (
    <footer className="sample-note site-footer">
      <p>wtggrlg — where to go, get ready, let&apos;s go.</p>
      <nav aria-label="About and legal">
        <ul className="site-footer-links">
          <li><Link href="/about">About</Link></li>
          <li><Link href="/terms">Terms</Link></li>
          <li><Link href="/privacy">Privacy</Link></li>
          <li><Link href="/removal">Request removal</Link></li>
        </ul>
      </nav>
    </footer>
  );
}
