import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import { listDestinations } from "@/lib/data";
import { LEGAL } from "@/lib/legal";
import { siteJsonLd } from "@/lib/seo/structured-data";

const title = "What is wtggrlg?";
const description = "wtggrlg is short for where to go, get ready, let's go: a small list of good spots, kept by people who live around here. Free, no ads.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/about" },
  openGraph: { type: "website", title, description, url: "/about", siteName: "wtggrlg" },
};

export default async function AboutPage() {
  const cities = (await listDestinations()).filter((d) => d.placeCount > 0);

  return (
    <article className="legal">
      <JsonLd data={siteJsonLd()} />
      <h1>What is wtggrlg?</h1>
      <p className="legal-lead">
        It&apos;s short for <strong>w</strong>here <strong>t</strong>o <strong>g</strong>o, <strong>g</strong>et <strong>r</strong>eady,{" "}
        <strong>l</strong>et&apos;s <strong>g</strong>o. Yes, it looks like a typo. We&apos;re keeping it.
      </p>
      <p>
        We&apos;re just a few of us keeping a list of good spots around where we live: where to eat, have coffee, play, take a date
        or hang out with the barkada. Come through, and we&apos;ll point you somewhere good.
      </p>

      <h2 id="how-we-pick">How we pick</h2>
      <ul>
        <li><strong>We like it.</strong> A place is here because one of us, or someone from around there, would take you to it.</li>
        <li><strong>A person checks it.</strong> Every place and every suggestion gets looked at before it goes up.</li>
        <li><strong>Nobody pays to be here.</strong> No ads, no paid spots, no star ratings. We leave the big chains out of our picks too.</li>
      </ul>

      {cities.length > 0 && (
        <>
          <h2 id="where">Where we are so far</h2>
          <ul>
            {cities.map((c) => <li key={c.slug}><Link href={`/${c.slug}`}>{c.name}</Link></li>)}
          </ul>
          <p>We add places slowly, on purpose.</p>
        </>
      )}

      <h2 id="join-in">Know a good one?</h2>
      <p><Link href="/suggest">Suggest a place</Link>. You don&apos;t need an account, and we read every one.</p>

      <h2 id="your-place">Is your place on here?</h2>
      <p>
        We don&apos;t own, sell for or speak for the places we list. We just like them. If something&apos;s wrong, or you&apos;d rather not be
        here, <Link href="/removal">tell us</Link> and we&apos;ll sort it out.
      </p>

      <h2 id="say-hi">Say hi</h2>
      <p><a href={`mailto:${LEGAL.contactEmail}`}>{LEGAL.contactEmail}</a></p>
    </article>
  );
}
