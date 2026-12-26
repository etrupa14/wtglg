import { Basketball, BoxingGlove, Coffee, Compass, CupSoda, Drumstick, Dumbbell, Football, Footprints, Heart, Mic, Moon, Mountain, Recycle, Shirt, Shuttlecock, Store, TennisBall, Utensils, Volleyball, Waves, type LucideIcon } from "lucide-react";
import type { TopicIconKey } from "@/lib/topics";

const ICONS: Record<TopicIconKey, LucideIcon> = {
  utensils: Utensils,
  coffee: Coffee,
  cup: CupSoda,
  heart: Heart,
  drumstick: Drumstick,
  moon: Moon,
  basketball: Basketball,
  shuttlecock: Shuttlecock,
  dumbbell: Dumbbell,
  recycle: Recycle,
  shirt: Shirt,
  mic: Mic,
  compass: Compass,
  store: Store,
  volleyball: Volleyball,
  tennis: TennisBall,
  football: Football,
  boxing: BoxingGlove,
  mountain: Mountain,
  waves: Waves,
  footprints: Footprints,
};

export function TopicIcon({ icon, className }: { icon: TopicIconKey; className?: string }) {
  const Icon = ICONS[icon] ?? Compass;
  return <Icon aria-hidden className={className} />;
}
