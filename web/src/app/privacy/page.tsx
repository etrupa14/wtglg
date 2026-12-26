import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "What wtggrlg collects, why, where it's kept and for how long. No accounts for visitors, no ads, no trackers.",
};

const SECTIONS = [
  ["short-version", "The short version"],
  ["who-we-are", "Who we are"],
  ["what-we-collect", "What we collect and why"],
  ["photos", "Photos"],
  ["not-collected", "What we don't collect"],
  ["cookies", "Cookies and browser storage"],
  ["sharing", "Who else handles it"],
  ["where", "Where it's stored"],
  ["retention", "How long we keep it"],
  ["rights", "Your rights"],
  ["children", "Children"],
  ["security", "How we protect it"],
  ["changes", "Changes and contact"],
] as const;

export default function PrivacyPage() {
  const months = LEGAL.guestInactiveMonths;
  return (
    <article className="legal">
      <h1>Privacy policy</h1>
      <p className="legal-meta">Last updated <time dateTime={LEGAL.lastUpdated}>{LEGAL.lastUpdatedLabel}</time></p>
      <p className="legal-lead">
        We collect as little as we can. This page explains what we do with personal information, as required by the Philippine
        Data Privacy Act of 2012 (Republic Act No. 10173).
      </p>

      <nav aria-label="On this page">
        <ol className="legal-toc">
          {SECTIONS.map(([id, title]) => (
            <li key={id}><a href={`#${id}`}>{title}</a></li>
          ))}
        </ol>
      </nav>

      <h2 id="short-version">1. The short version</h2>
      <ul>
        <li>Visitors don&apos;t have accounts. A nickname and email with a suggestion are optional. We only require a name and contact when you send a removal request or answer for a business.</li>
        <li>One cookie holds a random id so your saved plans come back. No ads, no analytics, no trackers, no selling.</li>
        <li>Your location stays on your phone unless you choose to send a pin with a suggestion.</li>
        <li>Photos are published without camera or location data.</li>
        <li>You can ask to see, fix or delete your information at <a href={`mailto:${LEGAL.privacyEmail}`}>{LEGAL.privacyEmail}</a>.</li>
      </ul>

      <h2 id="who-we-are">2. Who we are</h2>
      <p>
        wtggrlg is a community trip-planning project. The personal information controller is {LEGAL.operator}, who also acts as our
        data protection officer. Contact: <a href={`mailto:${LEGAL.privacyEmail}`}>{LEGAL.privacyEmail}</a>.
      </p>

      <h2 id="what-we-collect">3. What we collect and why</h2>
      <h3>Everyone who visits</h3>
      <ul>
        <li>
          <strong>Your IP address</strong>, for a short time, to stop spam and abuse: we count how many suggestions, plans and sign-in
          attempts come from one address. These counts live only in the server&apos;s memory, for at most 24 hours, and are lost when the
          server restarts. We don&apos;t write visitors&apos; IP addresses to our database, and we don&apos;t keep visit logs of which pages you open.
        </li>
        <li>
          <strong>Technical error logs.</strong> When something breaks, the server logs an error code. These logs rotate automatically
          and are kept only for as long as they fit in a small fixed size.
        </li>
      </ul>

      <h3>If you save a plan, suggest something or add a photo</h3>
      <ul>
        <li>
          <strong>A random guest id</strong>, created the first time you do one of these things and kept in a cookie. It isn&apos;t linked
          to your name, email or device, unless you choose to add a nickname or email below. We use it to give you your plans back, to limit how much one visitor can send per day, and to
          keep a record of who sent what to the review team.
        </li>
        <li>
          <strong>Your plans</strong>: their names, the places in them and your notes. They are kept in your browser and copied to our
          server. Each plan has a private share link; <strong>anyone you give that link to can see the plan</strong> (but not who made it).
        </li>
        <li>
          <strong>Suggestions, edits and reports</strong>: what you type, and the map pin if you add one. &ldquo;Use my location&rdquo; only
          fills in the pin on the form; it is sent only when you submit. If you paste a shortened Google Maps link, our server asks
          Google where it leads, to find the pin (Google sees our server, not you).
        </li>
      </ul>

      <h3>If you tell us who you are with a suggestion (optional)</h3>
      <ul>
        <li>
          <strong>A nickname</strong>, so the review team knows what to call you, and <strong>an email</strong> if you leave one after
          sending. We use the email only to ask or reply about what you sent, or to invite you to help add places. Both are kept with your guest id, seen only by our
          review team and never shown on the site. Ask us any time to remove them.
        </li>
      </ul>

      <h3>If you send a removal request</h3>
      <ul>
        <li>
          <strong>Your name, email, how you&apos;re connected</strong> (owner, manager or photographer) and your note. We use these only to
          check the request and reply to you. They are visible only to our review team.
        </li>
      </ul>

      <h3>If you answer for a business (&ldquo;Ask the business&rdquo;)</h3>
      <ul>
        <li>
          Before or after we list a place, our team may send the business a private preview link. It expires after{" "}
          {LEGAL.previewLinkDays} days. If you answer through it, we collect <strong>your name, your role</strong> (owner, manager,
          staff of the business, or other), <strong>a contact</strong> (email or phone), your decision (publish, change, or don&apos;t
          list), which photos you allow, any photos you upload, and when you answered.
        </li>
        <li>
          We use this to publish (or not publish) the listing as you asked, to contact you about it, and to keep proof that we had
          permission. Only our review team sees it.
        </li>
      </ul>

      <h3>Our team (staff)</h3>
      <ul>
        <li>
          Our team (staff and invited collaborators) signs in with an emailed link or with Google. If you use Google, it tells us your
          name, email, profile picture link and an account id; we keep the email and the id to recognise you, and we don&apos;t keep
          access to your Google account. We keep their name, email, role, and for each signed-in session the IP address and
          browser, for security. Changes staff make are recorded in an audit log.
        </li>
      </ul>
      <p>
        Our legal bases under RA 10173 are our legitimate interest in running a useful, safe, spam-free service (Section 12(f)), and
        your consent where you choose to send us something, such as a removal request or a business&apos;s answer to a preview link (Section 12(a)). We don&apos;t collect sensitive
        personal information.
      </p>

      <h2 id="photos">4. Photos</h2>
      <ul>
        <li>When you upload, your browser usually shrinks and re-saves the photo first, which removes camera and location data.</li>
        <li>
          On our server we make the copies that are shown on the site. <strong>These copies have all metadata removed</strong>,
          including GPS location, camera details and dates.
        </li>
        <li>
          We also keep a private copy of the file you uploaded. It is never shown on the site, and within seconds of upload we
          re-save it without metadata too, so it no longer holds your location or camera details.
        </li>
        <li>
          We store the time you confirmed you have the right to share the photo, your guest id, and your caption. Staff may add a
          credit (&ldquo;Photo: name&rdquo;) when the photographer wants one.
        </li>
        <li>Please don&apos;t upload photos where people can be recognised. If you&apos;re in a photo on wtggrlg and want it gone, <Link href="/removal">ask us</Link>.</li>
      </ul>

      <h2 id="not-collected">5. What we don&apos;t collect</h2>
      <ul>
        <li>No visitor accounts, passwords, phone numbers or payment details.</li>
        <li>No advertising, analytics or social media trackers, and no third-party scripts.</li>
        <li>We never sell or rent personal information, and never share it for marketing.</li>
        <li>
          When our team lists a place from a public social media post, we copy only facts about the business (name, location, hours,
          contact details). We don&apos;t copy names, faces, comments or photos of people from posts, and the link to the post is seen
          only by staff.
        </li>
        <li>&ldquo;Near me&rdquo; sorts places on your device; your location isn&apos;t sent to us.</li>
      </ul>

      <h2 id="cookies">6. Cookies and browser storage</h2>
      <p>We only use what the site needs to work, so there is no cookie banner.</p>
      <table className="legal-table">
        <thead>
          <tr><th>Name</th><th>What it does</th><th>How long</th></tr>
        </thead>
        <tbody>
          <tr><td><code>wtg_guest</code> (cookie)</td><td>Your random guest id, so your plans and suggestions stay yours. Set only once you save, suggest or upload something.</td><td>1 year</td></tr>
          <tr><td>Plans (browser storage)</td><td>Your plans, kept on your device so the site works instantly and offline.</td><td>Until you clear your browser data</td></tr>
          <tr><td>Staff session cookie</td><td>Keeps our team signed in to the staff area. Visitors never get it.</td><td>Until the session ends</td></tr>
        </tbody>
      </table>

      <h2 id="sharing">7. Who else handles it</h2>
      <p>We use a few service providers (&ldquo;personal information processors&rdquo;), each only for running the site:</p>
      <ul>
        <li><strong>Amazon Web Services</strong>: our server, database, photo storage, photo delivery (CloudFront) and sign-in emails to staff (SES).</li>
        <li><strong>Google</strong>: only when someone on our team chooses to sign in with Google.</li>
        <li><strong>Cloudflare</strong>: our domain name and DNS. Site traffic doesn&apos;t pass through Cloudflare.</li>
        <li><strong>Our email provider</strong>, for the {LEGAL.contactEmail} and {LEGAL.privacyEmail} mailboxes.</li>
      </ul>
      <p>
        When you tap &ldquo;Navigate&rdquo; or open a map, you go to Google Maps, and Google&apos;s privacy policy applies there. We may also
        disclose information if the law requires it, for example a lawful order from a Philippine court or the National Privacy
        Commission.
      </p>

      <h2 id="where">8. Where it&apos;s stored</h2>
      <p>
        Our server, database, photos and backups are in Amazon Web Services&apos; Tokyo region, in Japan. That is a transfer of
        personal information outside the Philippines. We remain responsible for it under RA 10173, and our providers are bound by
        their own contracts and security commitments.
      </p>

      <h2 id="retention">9. How long we keep it</h2>
      <table className="legal-table">
        <thead>
          <tr><th>What</th><th>How long</th></tr>
        </thead>
        <tbody>
          <tr><td>IP address counts (anti-spam)</td><td>Up to 24 hours, in memory only</td></tr>
          <tr><td>Guest id, saved plans, and the nickname and email if you gave them</td><td>Deleted after {months} months without use</td></tr>
          <tr><td>Suggestions, edits and reports</td><td>Kept as the record of how a listing changed. When the guest id is deleted, they are no longer linked to anyone.</td></tr>
          <tr><td>Name and email in a removal request</td><td>Deleted within {LEGAL.requesterDetailsMonths} months after we close the request</td></tr>
          <tr><td>A business&apos;s answer to a preview link (name, role, contact, what was approved, when)</td><td>As long as the listing or those photos are shown, plus {LEGAL.consentRecordYears} years after, as proof of permission. Unused preview links expire after {LEGAL.previewLinkDays} days.</td></tr>
          <tr><td>Approved photos</td><td>While they are shown on the site</td></tr>
          <tr><td>Rejected or removed photos</td><td>Taken off the site straight away. The private original is deleted within {LEGAL.removedPhotoOriginalMonths} months, or sooner if you ask.</td></tr>
          <tr><td>Staff accounts</td><td>While the person is on the team; sign-in sessions expire on their own</td></tr>
          <tr><td>Backups</td><td>Deleted data disappears from our backups within {LEGAL.backupDays} days</td></tr>
        </tbody>
      </table>

      <h2 id="rights">10. Your rights</h2>
      <p>Under the Data Privacy Act you have the right to:</p>
      <ul>
        <li>be informed about how we process your information (this page);</li>
        <li>access the information we hold about you;</li>
        <li>object to processing, and withdraw consent you gave;</li>
        <li>have wrong information corrected;</li>
        <li>have your information deleted or blocked;</li>
        <li>get a copy in a common electronic format (data portability);</li>
        <li>be compensated for damage caused by inaccurate, incomplete, outdated or unlawfully used information; and</li>
        <li>file a complaint with the <a href="https://privacy.gov.ph" rel="noopener noreferrer">National Privacy Commission</a>.</li>
      </ul>
      <p>
        To use any of these, email <a href={`mailto:${LEGAL.privacyEmail}`}>{LEGAL.privacyEmail}</a>. Because we don&apos;t know who
        visitors are, tell us something that lets us find your data, such as the share link of your plan, or the place and day you
        sent a suggestion or photo. We&apos;ll reply within {LEGAL.responseBusinessDays} business days and finish within 30 days. It&apos;s free.
      </p>

      <h2 id="children">11. Children</h2>
      <p>
        wtggrlg is made for planning trips and isn&apos;t aimed at children. If you&apos;re under 18, please use it with a parent or
        guardian, and don&apos;t send us personal information or photos of yourself or other children. If you think a child has sent us
        personal information, email us and we&apos;ll delete it.
      </p>

      <h2 id="security">12. How we protect it</h2>
      <ul>
        <li>Everything travels over HTTPS. Photo storage and backups are private and encrypted; only approved photos are public.</li>
        <li>Only our small, signed-in team can see what visitors send, each limited to what their role needs. Sign-in links work once and expire after 15 minutes.</li>
        <li>Every staff change is recorded in an audit log. We keep the minimum we need and delete what we no longer need.</li>
        <li>If a breach puts your information at real risk, we&apos;ll tell you (where we can reach you) and the National Privacy Commission within 72 hours, as the law requires.</li>
      </ul>

      <h2 id="changes">13. Changes and contact</h2>
      <p>
        If we change this policy, we&apos;ll update the date at the top and put a note on the site for big changes. Questions or
        requests: <a href={`mailto:${LEGAL.privacyEmail}`}>{LEGAL.privacyEmail}</a>. See also our <Link href="/terms">Terms</Link>{" "}
        and <Link href="/removal">how removal works</Link>.
      </p>
    </article>
  );
}
