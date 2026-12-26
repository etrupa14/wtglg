import Link from "next/link";
import { Plus } from "lucide-react";
import "@/styles/submissions.css";
import { PlansLink } from "./PlansLink";
import { BrandLockup } from "./brand/Wordmark";

export function AppHeader() {
  return (
    <header className="app-header">
      <div className="wrap">
        <Link href="/" className="brand-link" aria-label="wtggrlg">
          <BrandLockup />
        </Link>
        <nav className="sg-header-actions" aria-label="Main">
          <Link href="/suggest" className="btn btn-sm btn-ghost sg-header-link" aria-label="Suggest a place">
            <Plus aria-hidden />
            <span className="sg-long">Suggest a place</span>
            <span className="sg-short">Suggest</span>
          </Link>
          <PlansLink />
        </nav>
      </div>
    </header>
  );
}
