import { Basketball, Coffee, Compass, CupSoda, Drumstick, Dumbbell, Heart, Mic, Moon, Recycle, Shirt, Shuttlecock, Store, Utensils, type LucideIcon } from "lucide-react";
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
};

export function TopicIcon({ icon, className }: { icon: TopicIconKey; className?: string }) {
  const Icon = ICONS[icon] ?? Compass;
  return <Icon aria-hidden className={className} />;
}
