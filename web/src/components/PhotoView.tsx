import type { CategorySlug, Photo } from "@/lib/types";
import { CategoryIcon } from "./CategoryIcon";

const toneClass = { blue: "ph-blue", violet: "ph-violet", neutral: "" } as const;

/** An approved photo, or a tinted placeholder (with the place's category icon) until real photos exist. */
export function PhotoView({ photo, category, alt, eager = false }: { photo: Photo; category: CategorySlug; alt: string; eager?: boolean }) {
  if (photo.src) {
    // eslint-disable-next-line @next/next/no-img-element -- switch to next/image once photos live in S3/CloudFront
    return <img src={photo.src} alt={alt} loading={eager ? "eager" : "lazy"} />;
  }
  return (
    <div className={`ph ${toneClass[photo.tone]}`} role="img" aria-label={alt}>
      <CategoryIcon category={category} />
    </div>
  );
}
