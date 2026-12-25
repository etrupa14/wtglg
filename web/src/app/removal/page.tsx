import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Request removal",
  description: "How to get a listing, a photo or your personal information taken off wtggrlg.",
};

export default function RemovalPage() {
  return (
    <article className="legal">
      <h1>Request removal</h1>
      <p className="legal-lead">
        wtggrlg is a tool for planning trips. We don&apos;t own the places we list and we don&apos;t sell anything for them. If you&apos;d
        rather not be here, or a photo is yours and you want it gone, tell us and we&apos;ll take it down.
      </p>

      <h2 id="place">For a place on the site</h2>
      <ol>
        <li>Open the place&apos;s page on wtggrlg.</li>
        <li>
          Tap <strong>&ldquo;Own this place?&rdquo;</strong> (at the bottom) to unlist it, or <strong>&ldquo;Request removal&rdquo;</strong>{" "}
          under the photos to remove a photo. You can also use &ldquo;Suggest an edit or report a problem&rdquo; and pick a reason.
        </li>
        <li>
          Tell us your name, your email and how you&apos;re connected (owner, manager or photographer). For a photo, pick which one, or
          all of them. We use these details only to check the request and reply to you.
        </li>
      </ol>
      <p>If you gave us permission through a preview link and want to withdraw it, use the same steps: we&apos;ll remove the photos you approved or uploaded, and unlist the place if you ask.</p>

      <h2 id="what-happens">What happens next</h2>
      <ul>
        <li>A person on our team reads every request. We aim to act within {LEGAL.responseBusinessDays} business days.</li>
        <li>If a request looks genuine, we take the listing or photo down first and check the details after.</li>
        <li>We may email you to confirm you&apos;re connected to the business or the photo, for example by asking you to reply from the business&apos;s own email or page.</li>
        <li>An unlisted place stays hidden. We keep a note so we don&apos;t list it again, unless you ask us to.</li>
        <li>A removed photo stops being shown straight away. We delete its private original within {LEGAL.removedPhotoOriginalMonths} months, or sooner if you ask.</li>
        <li>We email you when it&apos;s done.</li>
      </ul>

      <h2 id="other">Anything else</h2>
      <ul>
        <li>
          <strong>No place page, or something else to remove</strong> (a listing we haven&apos;t published, text about you, a photo you appear
          in): email <a href={`mailto:${LEGAL.contactEmail}`}>{LEGAL.contactEmail}</a> with the link or the place&apos;s name.
        </li>
        <li>
          <strong>Your personal information</strong> (to see, fix or delete it): email{" "}
          <a href={`mailto:${LEGAL.privacyEmail}`}>{LEGAL.privacyEmail}</a>. See our <Link href="/privacy#rights">Privacy policy</Link>.
        </li>
        <li>
          <strong>Wrong details</strong> rather than removal (hours, phone, pin): use &ldquo;Suggest an edit&rdquo; on the place&apos;s page;
          it&apos;s faster.
        </li>
      </ul>
      <p>
        How we handle content and requests is also in our <Link href="/terms#removal">Terms</Link>.
      </p>
    </article>
  );
}
