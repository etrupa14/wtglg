import { BedDouble, MapPin, Coffee, Landmark, Mountain, Ship, ShoppingBag, Trees, Utensils, Waves, Wine, type LucideIcon } from "lucide-react";
import type { CategorySlug } from "@/lib/types";

const icons: Record<string, LucideIcon> = {
  food: Utensils,
  cafe: Coffee,
  bar: Wine,
  beach: Waves,
  viewpoint: Mountain,
  nature: Trees,
  tour: Ship,
  sights: Landmark,
  stay: BedDouble,
  shopping: ShoppingBag,
};

export function CategoryIcon({ category, ...props }: { category: CategorySlug } & React.ComponentProps<LucideIcon>) {
  // Categories added in admin have no bundled icon: fall back to a generic pin.
  const Icon = icons[category] ?? MapPin;
  return <Icon aria-hidden {...props} />;
}
