import { Dumbbell, MapPin, MicVocal, Shirt, Utensils, type LucideIcon } from "lucide-react";
import type { CategorySlug } from "@/lib/types";

const icons: Record<string, LucideIcon> = {
  food: Utensils,
  sports: Dumbbell,
  clothing: Shirt,
  events: MicVocal,
};

export function CategoryIcon({ category, ...props }: { category: CategorySlug } & React.ComponentProps<LucideIcon>) {
  // Categories added in admin have no bundled icon: fall back to a generic pin.
  const Icon = icons[category] ?? MapPin;
  return <Icon aria-hidden {...props} />;
}
