import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Terms of use",
  description: "The rules for using wtggrlg, a free community tool for planning trips in the Philippines.",
};

const SECTIONS = [
  ["what-we-are", "What wtggrlg is"],
  ["listings", "Listings and accuracy"],
  ["your-content", "What you send us"],
  ["rules", "Things you must not do"],
  ["moderation", "How we moderate"],
  ["removal", "Removal requests"],
  ["no-warranty", "No warranties"],
  ["liability", "Limits on our liability"],
  ["ending", "Ending and changes"],
  ["law", "Governing law"],
  ["contact", "Contact"],
] as const;

export default function TermsPage() {
  return (
    <article className="legal">
      <h1>Terms of use</h1>
      <p className="legal-meta">Last updated <time dateTime={LEGAL.lastUpdated}>{LEGAL.lastUpdatedLabel}</time></p>
      <p className="legal-lead">
        wtggrlg is a free tool for planning trips in the Philippines. These terms explain what you can expect from us and what we
        expect from you. By using the site, you agree to them.
      </p>

      <nav aria-label="On this page">
        <ol className="legal-toc">
          {SECTIONS.map(([id, title]) => (
            <li key={id}><a href={`#${id}`}>{title}</a></li>
          ))}
        </ol>
      </nav>

      <h2 id="what-we-are">1. What wtggrlg is</h2>
      <p>
        wtggrlg (&ldquo;we&rdquo;, &ldquo;us&rdquo;) is a community project, run by {LEGAL.operator}, not a registered company. It
        helps you find places worth visiting, save them to a plan and get directions. We start with Luzon and the Visayas.
      </p>
      <ul>
        <li><strong>We are a planning tool, not a seller.</strong> We don&apos;t sell, book, broker or take payment for anything a listed place offers. Any deal you make is between you and the business.</li>
        <li><strong>We are not affiliated with the places we list.</strong> A listing doesn&apos;t mean the business endorses us, or that we endorse it. We don&apos;t accept payment to list, rank or remove places, and we don&apos;t run ads.</li>
        <li><strong>Names and trademarks belong to their owners.</strong> We use a business&apos;s name only to identify it.</li>
        <li><strong>The site is free.</strong> You don&apos;t need an account. Directions open in Google Maps, which has its own terms.</li>
      </ul>

      <h2 id="listings">2. Listings and accuracy</h2>
      <p>
        Listings are for information. They are built from publicly available facts (name, location, opening hours, contact
        details) and from what visitors and our team tell us. A person checks every listing and change before it goes live,
        but places change their hours, prices and rules all the time, and we will sometimes be wrong.
      </p>
      <p>
        <strong>Check with the business before you travel</strong>, especially for opening hours, prices, entrance fees,
        bookings, accessibility, safety and weather or road conditions. If something is wrong,{" "}
        tell us with the &ldquo;Suggest an edit or report a problem&rdquo; link on the place&apos;s page.
      </p>

      <h2 id="your-content">3. What you send us</h2>
      <p>You can suggest places, suggest edits, report problems and add photos. When you do:</p>
      <ul>
        <li><strong>You confirm you have the right to send it.</strong> For photos, that means you took the photo, or the person who took it gave you permission to share it here.</li>
        <li><strong>It stays yours.</strong> You keep any copyright you have.</li>
        <li>
          <strong>You give us a licence to use it on wtggrlg.</strong> The licence is non-exclusive (you can share it anywhere else),
          royalty-free (we don&apos;t pay and you don&apos;t pay), worldwide, and lets us store, display, resize, crop and reformat it as part of the
          service, and copy it into backups. It doesn&apos;t let us sell your photo or use it in ads.
        </li>
        <li><strong>We may edit or remove it at any time</strong>, for example to fix facts, shorten text, or because it breaks these terms.</li>
        <li>
          <strong>You can ask us to take your photo down.</strong> We&apos;ll remove it from the site, and the licence ends for anything new
          we publish (copies already in our backups expire on their own; see the <Link href="/privacy#retention">Privacy policy</Link>).
        </li>
      </ul>

      <h3 id="business-permission">Permission from businesses</h3>
      <p>
        We may send a business a private preview link of its listing (it expires after {LEGAL.previewLinkDays} days). Someone who
        answers for the business confirms they are allowed to, and can approve publishing, choose which photos we may use, upload the
        business&apos;s own photos, ask for changes, or say no. Photos a business approves or uploads are covered by the same licence as
        above. We keep a record of who answered, when and what they approved, as proof of permission.
      </p>
      <p>
        <strong>A business can withdraw its permission at any time</strong>, through <Link href="/removal">Request removal</Link> or by
        emailing <a href={`mailto:${LEGAL.contactEmail}`}>{LEGAL.contactEmail}</a>. We then remove the photos it approved or uploaded,
        and unlist the place if it asks.
      </p>

      <h2 id="rules">4. Things you must not do</h2>
      <ul>
        <li>Send anything unlawful, defamatory, hateful, sexual, violent or harassing.</li>
        <li>Upload photos you don&apos;t have the right to share, including photos copied from social media or other websites.</li>
        <li>Send other people&apos;s personal information, or photos where people can be recognised without their permission. Close-ups of other people, children, ID cards, licence plates and screens are a no.</li>
        <li>Post fake listings, fake reviews or advertising, or pretend to be a business or person you&apos;re not.</li>
        <li>Spam us, scrape the site in bulk, try to break or overload it, or get around our limits.</li>
      </ul>

      <h2 id="moderation">5. How we moderate</h2>
      <p>
        Nothing you send appears on the site until a person on our team has checked it. We may approve, change or reject anything,
        and we don&apos;t have to explain each decision. We keep a record of what was sent and what we decided.
      </p>

      <h2 id="removal">6. Removal requests</h2>
      <ul>
        <li><strong>Businesses</strong> can ask us to unlist their place. We&apos;ll hide the page and won&apos;t list it again unless you ask.</li>
        <li><strong>Photographers</strong> (and businesses who own a photo) can ask us to remove a photo.</li>
        <li><strong>Anyone</strong> can ask us to remove their personal information or a photo they appear in.</li>
      </ul>
      <p>
        Use the &ldquo;Request removal&rdquo; links on a place&apos;s page, or email us. We aim to act within{" "}
        {LEGAL.responseBusinessDays} business days. If a request looks genuine, we take the content down first and check the
        details after. We may ask you to show you&apos;re connected to the business or the photo. See{" "}
        <Link href="/removal">how removal works</Link>.
      </p>

      <h2 id="no-warranty">7. No warranties</h2>
      <p>
        We provide wtggrlg &ldquo;as is&rdquo;, for free. We do our best, but we don&apos;t promise that the site will always be
        available, that listings are complete, current or accurate, or that a place is open, safe or suitable for you.
      </p>

      <h2 id="liability">8. Limits on our liability</h2>
      <p>
        To the extent Philippine law allows, we are not responsible for losses that come from relying on a listing (a closed place,
        a changed price, a wasted trip), from what businesses or other visitors do, or from the site being unavailable. Nothing in
        these terms limits any liability that the law does not allow us to limit, such as liability for fraud or gross negligence,
        or your rights as a consumer.
      </p>

      <h2 id="ending">9. Ending and changes</h2>
      <p>
        We may stop or change any part of the site, or block someone who breaks these terms. We may update these terms; the date at
        the top shows the latest version, and we&apos;ll put a note on the site for big changes. If you keep using wtggrlg after a
        change, the new terms apply.
      </p>

      <h2 id="law">10. Governing law</h2>
      <p>
        These terms are governed by the laws of the Republic of the Philippines. If we disagree about something, let&apos;s try to
        sort it out by email first; otherwise, the courts of the Philippines decide.
      </p>

      <h2 id="contact">11. Contact</h2>
      <p>
        Questions: <a href={`mailto:${LEGAL.contactEmail}`}>{LEGAL.contactEmail}</a>. Personal information:{" "}
        <a href={`mailto:${LEGAL.privacyEmail}`}>{LEGAL.privacyEmail}</a>. How we handle data is in our{" "}
        <Link href="/privacy">Privacy policy</Link>.
      </p>
    </article>
  );
}
