import { serializeJsonLd, type JsonLd as Data } from "@/lib/seo/structured-data";

/** Structured data for search engines (schema.org JSON-LD), escaped. */
export function JsonLd({ data }: { data: Data | Data[] }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />;
}
