import Link from "next/link";
import { Plus } from "lucide-react";
import "@/styles/submissions.css";
import { PlansLink } from "./PlansLink";

export function AppHeader() {
  return (
    <header className="app-header">
      <div className="wrap">
        <Link href="/" className="wordmark" aria-label="wtggrlg home">wtggrlg</Link>
        <nav className="sg-header-actions" aria-label="Main">
          <Link href="/suggest" className="btn btn-sm btn-ghost sg-header-link">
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
