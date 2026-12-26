import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { PLACEHOLDER_PARAM, getNeighbourhood } from "@/lib/data";
import { getLanding } from "@/lib/seo/landing";
import { getTopic } from "@/lib/topics";
import { LandingView } from "../../_views/LandingView";
import { landingMetadata } from "../../_views/metadata";

/** `/<city>/<neighbourhood>/<topic>`, e.g. /pasig/kapitolyo/coffee. "where-to-go" here is the neighbourhood page itself. */
export async function generateStaticParams() {
  // Rendered on demand and cached; Cache Components needs at least one entry (the placeholder 404s).
  return [{ city: PLACEHOLDER_PARAM, place: PLACEHOLDER_PARAM, topic: PLACEHOLDER_PARAM }];
}

async function load(params: PageProps<"/[city]/[place]/[topic]">["params"]) {
  const { city, place: hood, topic } = await params;
  if (!getTopic(topic) || !(await getNeighbourhood(city, hood))) return null;
  if (topic === "where-to-go") permanentRedirect(`/${city}/${hood}`);
  return getLanding(city, topic, hood);
}

export async function generateMetadata({ params }: PageProps<"/[city]/[place]/[topic]">): Promise<Metadata> {
  const landing = await load(params);
  return landing ? landingMetadata(landing) : {};
}

export default async function NeighbourhoodTopicPage({ params }: PageProps<"/[city]/[place]/[topic]">) {
  const landing = await load(params);
  if (!landing) notFound();
  return <LandingView landing={landing} />;
}
