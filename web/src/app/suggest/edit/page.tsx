import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { findPublicPlace, listPublicPhotos } from "@/lib/submissions";
import { EditPlaceForms } from "../_components/EditPlaceForms";

export default function SuggestEditPage({ searchParams }: PageProps<"/suggest/edit">) {
  return (
    <Suspense fallback={<div className="sg-loading" aria-busy="true" />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/suggest/edit">["searchParams"] }) {
  const { place: ref, reason, photo } = await searchParams;
  const place = typeof ref === "string" ? await findPublicPlace(ref.slice(0, 200)) : null;

  if (!place) {
    return (
      <>
        <header className="results-head">
          <h1 className="results-title">Suggest an edit</h1>
          <p className="results-sub">We couldn&apos;t find that place. Open it from the site and use the link on its page.</p>
        </header>
        <p className="help">Want something removed? See <Link href="/removal">how removal works</Link>.</p>
        <Link href="/suggest" className="btn btn-secondary">Suggest a new place instead</Link>
      </>
    );
  }

  return (
    <>
      <Link href={`/${place.destinationSlug}/${place.slug}`} className="back-link"><ArrowLeft aria-hidden />{place.name}</Link>
      <header className="results-head">
        <h1 className="results-title">Help us fix {place.name}</h1>
        <p className="results-sub">Spotted something wrong or out of date? A person checks every change before it shows.</p>
      </header>
      <EditPlaceForms
        place={place}
        photos={await listPublicPhotos(place.id)}
        initialReason={typeof reason === "string" ? reason : undefined}
        initialPhoto={typeof photo === "string" ? photo.slice(0, 64) : undefined}
      />
    </>
  );
}
