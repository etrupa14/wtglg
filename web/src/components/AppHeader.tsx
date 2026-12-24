import Link from "next/link";
import { PlansLink } from "./PlansLink";

export function AppHeader() {
  return (
    <header className="app-header">
      <div className="wrap">
        <Link href="/" className="wordmark" aria-label="wtggrlg home">wtggrlg</Link>
        <PlansLink />
      </div>
    </header>
  );
}
