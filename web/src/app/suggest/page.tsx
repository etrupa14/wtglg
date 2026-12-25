import { Suspense } from "react";
import { connection } from "next/server";
import { ShieldCheck } from "lucide-react";
import { listSuggestOptions } from "@/lib/submissions";
import { SuggestPlaceForm } from "./_components/SuggestPlaceForm";

export default function SuggestPage() {
  return (
    <>
      <header className="results-head">
        <h1 className="results-title">Suggest a place</h1>
        <p className="results-sub">Know somewhere the rest of us should go? Tell us about it.</p>
      </header>
      <p className="note sg-note">
        <ShieldCheck aria-hidden />
        <span>
          Everything is checked by a person before it appears, so nothing you send goes live straight away. You don&apos;t need an account. We keep a small cookie so
          we can tell suggestions apart and stop spam.
        </span>
      </p>
      <Suspense fallback={<div className="sg-loading" aria-busy="true" />}>
        <SuggestForm />
      </Suspense>
    </>
  );
}

async function SuggestForm() {
  // Load the options per request (not at build time): the image is built without a database.
  await connection();
  const options = await listSuggestOptions();
  return (
    <SuggestPlaceForm
      destinations={options.destinations.map((d) => ({ value: d.id, label: `${d.name}, ${d.province}` }))}
      categories={options.categories.map((c) => ({ value: c.id, label: c.name }))}
    />
  );
}
