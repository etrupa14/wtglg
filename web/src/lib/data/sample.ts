/**
 * SAMPLE DATA for building the visitor screens before the database exists.
 *
 * - Public landmarks (beaches, viewpoints, museums) are real places; coordinates are approximate.
 * - Cafés, restaurants and bars are INVENTED names, so we don't imply anything about real businesses.
 * - Photos: freely licensed images from Wikimedia Commons where we found one (sample-photos.json,
 *   made by scripts/fetch-sample-photos.mjs and reviewed by hand), credited to their authors.
 *   For invented businesses they show a typical dish or drink, not the business. Others are placeholders.
 */
import type { Destination, Photo, PhotoTone, Place } from "../types";
import commons from "./sample-photos.json";

export { categories } from "../categories";

export const destinations: Destination[] = [
  { slug: "siargao", name: "Siargao", kind: "island", province: "Surigao del Norte", islandGroup: "Mindanao", center: { lat: 9.85, lng: 126.05 }, tagline: "Surf, lagoons and coconut roads", isActive: true },
  { slug: "el-nido", name: "El Nido", kind: "municipality", province: "Palawan", islandGroup: "Luzon", center: { lat: 11.1956, lng: 119.4072 }, tagline: "Limestone cliffs and hidden lagoons", isActive: true },
  { slug: "cebu-city", name: "Cebu City", kind: "city", province: "Cebu", islandGroup: "Visayas", center: { lat: 10.3157, lng: 123.8854 }, tagline: "Lechon, history and mountain views", isActive: true },
  { slug: "baguio", name: "Baguio", kind: "city", province: "Benguet", islandGroup: "Luzon", center: { lat: 16.4023, lng: 120.596 }, tagline: "Pine trees, cool air and night markets", isActive: true },
  { slug: "manila", name: "Manila", kind: "city", province: "Metro Manila", islandGroup: "Luzon", center: { lat: 14.5995, lng: 120.9842 }, tagline: "Old walls, Binondo bites and bay sunsets", isActive: true },
  { slug: "makati", name: "Makati", kind: "city", province: "Metro Manila", islandGroup: "Luzon", center: { lat: 14.5547, lng: 121.0244 }, tagline: "Weekend markets and Poblacion nights", isActive: true },
  { slug: "taguig-bgc", name: "Taguig (BGC)", kind: "area", province: "Metro Manila", islandGroup: "Luzon", center: { lat: 14.5509, lng: 121.0509 }, tagline: "Walkable streets, murals and food halls", isActive: true },
  { slug: "coron", name: "Coron", kind: "municipality", province: "Palawan", islandGroup: "Luzon", center: { lat: 11.998, lng: 120.204 }, tagline: "Wrecks and clear lakes", isActive: false },
  { slug: "boracay", name: "Boracay", kind: "island", province: "Aklan", islandGroup: "Visayas", center: { lat: 11.9674, lng: 121.9248 }, tagline: "White sand and sunset sails", isActive: false },
  { slug: "bohol", name: "Bohol", kind: "island", province: "Bohol", islandGroup: "Visayas", center: { lat: 9.85, lng: 124.1435 }, tagline: "Hills, rivers and tarsiers", isActive: false },
  { slug: "la-union", name: "La Union", kind: "area", province: "La Union", islandGroup: "Luzon", center: { lat: 16.6159, lng: 120.3209 }, tagline: "Beginner waves and beach cafés", isActive: false },
  { slug: "dumaguete", name: "Dumaguete", kind: "city", province: "Negros Oriental", islandGroup: "Visayas", center: { lat: 9.3068, lng: 123.3054 }, tagline: "Boulevard walks and dive trips", isActive: false },
];

const credits = ["@islandhopper", "@mara.eats", "@jun.outdoors", "@kai.surfs", "staff", "@lakbay.ni.bea", "@tita.travels"];
const tones: PhotoTone[] = ["blue", "violet", "neutral"];
const ratios = [0.75, 1.25, 1, 1.4, 0.8, 1.1];

/** Builds placeholder photos with varied shapes and credits. */
function photos(placeId: string, captions: string[]): Photo[] {
  return captions.map((caption, i) => ({
    id: `${placeId}-ph${i + 1}`,
    tone: tones[(placeId.length + i) % tones.length],
    ratio: ratios[(placeId.length + i * 2) % ratios.length],
    caption,
    credit: credits[(placeId.length * 3 + i) % credits.length],
    status: "approved",
  }));
}

type Seed = Omit<Place, "id" | "photos" | "status"> & { status?: Place["status"]; captions: string[] };

const seeds: Seed[] = [
  // ---------- Siargao ----------
  { slug: "cloud-9-boardwalk", destinationSlug: "siargao", name: "Cloud 9 Boardwalk", category: "viewpoint", tags: [], location: { lat: 9.8126, lng: 126.1611 }, area: "General Luna", address: "Tourism Road, General Luna, Siargao", description: "The wooden boardwalk out to the famous reef break. Come at golden hour to watch surfers from the viewing deck.", hours: "Open daily, 6:00–18:00", tip: "Small entrance fee; bring cash.", captions: ["Boardwalk at golden hour", "Surfers on the reef", "The viewing deck", "Morning glass"] },
  { slug: "magpupungko-rock-pools", destinationSlug: "siargao", name: "Magpupungko Rock Pools", category: "nature", tags: ["gem"], location: { lat: 9.8765, lng: 126.1037 }, area: "Pilar", address: "Barangay Pilar, Siargao", description: "Natural tide pools carved into the rocks, only swimmable at low tide. Clear water and a balancing boulder.", hours: "Best at low tide", tip: "Check the tide chart before you drive out.", captions: ["Pools at low tide", "The balancing rock", "Clear water"] },
  { slug: "sugba-lagoon", destinationSlug: "siargao", name: "Sugba Lagoon", category: "tour", tags: [], location: { lat: 9.8806, lng: 125.9727 }, area: "Del Carmen", address: "Del Carmen, Siargao", description: "A turquoise lagoon reached by boat through the mangroves. Paddleboard, swim, or jump from the diving board.", hours: "Boats leave 8:00–14:00", captions: ["Paddleboards on the lagoon", "Mangrove ride", "Diving board", "Turquoise water", "Floating cottage"] },
  { slug: "daku-island", destinationSlug: "siargao", name: "Daku Island", category: "tour", tags: [], location: { lat: 9.7486, lng: 126.1718 }, area: "General Luna", address: "Off General Luna, Siargao", description: "The biggest of the three islands on the classic island-hopping trip. Long beach, coconut trees and grilled seafood lunches.", captions: ["Daku shoreline", "Island-hopping boats", "Seafood lunch"] },
  { slug: "coconut-road-viewpoint", destinationSlug: "siargao", name: "Coconut Road Viewpoint", category: "viewpoint", tags: ["community"], location: { lat: 9.8236, lng: 126.0911 }, area: "Maasin", address: "Circumferential road near Maasin, Siargao", description: "The stretch of road lined by endless coconut palms. Pull over safely; mornings are quiet.", captions: ["Palm-lined road", "From the scooter", "Sunrise haze"] },
  { slug: "bahay-kape", destinationSlug: "siargao", name: "Bahay Kape", category: "cafe", tags: ["community"], location: { lat: 9.7869, lng: 126.1563 }, area: "General Luna", address: "Tourism Road, General Luna, Siargao", description: "Small café brewing local Mindanao beans. Coconut cold brew and banana bread.", hours: "Daily 7:00–17:00", captions: ["Coconut cold brew", "The bar", "Banana bread", "Morning crowd"] },
  { slug: "lolas-kinilaw-stall", destinationSlug: "siargao", name: "Lola's Kinilaw Stall", category: "food", tags: ["gem"], location: { lat: 9.7841, lng: 126.1585 }, area: "General Luna", address: "Near the public market, General Luna", description: "A roadside stall serving kinilaw made fresh from the morning catch. Locals queue at sunset.", hours: "Daily 15:00 until sold out", captions: ["Kinilaw, three ways", "The stall at sunset"] },
  { slug: "tide-bar", destinationSlug: "siargao", name: "Tide Bar", category: "bar", tags: [], location: { lat: 9.7855, lng: 126.1601 }, area: "General Luna", address: "Tourism Road, General Luna", description: "Open-air bar with live acoustic sets on weekends and calamansi cocktails.", hours: "Daily 17:00–1:00", captions: ["Live set", "Calamansi sour"] },
  { slug: "secret-beach-unverified", destinationSlug: "siargao", name: "Secret Beach (unverified)", category: "beach", tags: [], status: "pending", location: { lat: 9.79, lng: 126.18 }, area: "General Luna", address: "Unknown", description: "Submitted by a visitor; waiting for review. Must never appear publicly.", captions: ["Unreviewed photo"] },

  // ---------- El Nido ----------
  { slug: "nacpan-beach", destinationSlug: "el-nido", name: "Nacpan Beach", category: "beach", tags: [], location: { lat: 11.3197, lng: 119.4183 }, area: "Nacpan", address: "Barangay Bucana, El Nido", description: "Four kilometres of golden sand with a twin-beach view from the hill at the north end.", captions: ["Twin beach view", "Hammocks", "Empty sand", "Sunset"] },
  { slug: "las-cabanas-beach", destinationSlug: "el-nido", name: "Las Cabañas Beach", category: "beach", tags: ["community"], location: { lat: 11.1572, lng: 119.3925 }, area: "Corong-Corong", address: "Barangay Corong-Corong, El Nido", description: "The sunset beach of El Nido, with a short zipline to the island offshore.", captions: ["Sunset from the sand", "Zipline", "Beach bars"] },
  { slug: "big-lagoon", destinationSlug: "el-nido", name: "Big Lagoon", category: "tour", tags: [], location: { lat: 11.1667, lng: 119.3367 }, area: "Miniloc Island", address: "Miniloc Island, Bacuit Bay", description: "Kayak between limestone walls into an emerald lagoon. Part of Tour A.", hours: "Tour A boats leave 9:00", captions: ["Kayaks at the entrance", "Limestone walls", "Emerald water", "From above"] },
  { slug: "taraw-cliff", destinationSlug: "el-nido", name: "Taraw Cliff", category: "viewpoint", tags: ["gem"], location: { lat: 11.1985, lng: 119.4065 }, area: "Town proper", address: "Behind El Nido town", description: "A steep guided climb up the limestone cliff behind town for the best view over Bacuit Bay.", tip: "Go with a guide; wear shoes with grip.", captions: ["View over the bay", "The climb"] },
  { slug: "dalampasigan-coffee", destinationSlug: "el-nido", name: "Dalampasigan Coffee", category: "cafe", tags: [], location: { lat: 11.1949, lng: 119.4031 }, area: "Town proper", address: "Calle Hama, El Nido", description: "Beachfront coffee bar with Palawan honey lattes and quiet mornings.", hours: "Daily 6:30–16:00", captions: ["Honey latte", "Beachfront seats"] },
  { slug: "pancit-and-palms", destinationSlug: "el-nido", name: "Pancit & Palms", category: "food", tags: [], location: { lat: 11.1938, lng: 119.4048 }, area: "Town proper", address: "Rizal Street, El Nido", description: "Home-style Filipino plates: pancit, grilled fish and halo-halo after a long tour day.", hours: "Daily 11:00–22:00", captions: ["Pancit canton", "Halo-halo", "The dining room"] },

  // ---------- Cebu City ----------
  { slug: "temple-of-leah", destinationSlug: "cebu-city", name: "Temple of Leah", category: "sights", tags: [], location: { lat: 10.3664, lng: 123.8803 }, area: "Busay", address: "Roosevelt Street, Busay, Cebu City", description: "A Roman-style temple in the hills above the city, with sweeping views back over Cebu.", hours: "Daily 6:00–23:00", captions: ["The temple steps", "City view", "Statues"] },
  { slug: "tops-lookout", destinationSlug: "cebu-city", name: "Tops Lookout", category: "viewpoint", tags: [], location: { lat: 10.3717, lng: 123.8711 }, area: "Busay", address: "Busay Hills, Cebu City", description: "Hilltop deck for city lights at night. Cool breeze and snack stalls.", captions: ["City lights", "Sunset deck"] },
  { slug: "sirao-flower-farm", destinationSlug: "cebu-city", name: "Sirao Flower Farm", category: "nature", tags: ["community"], location: { lat: 10.4115, lng: 123.8686 }, area: "Sirao", address: "Sirao, Cebu City", description: "Hillside celosia fields in bright rows. Best in the morning before the heat.", captions: ["Celosia rows", "Mountain backdrop", "Morning light"] },
  { slug: "magellans-cross", destinationSlug: "cebu-city", name: "Magellan's Cross", category: "sights", tags: [], location: { lat: 10.2935, lng: 123.9019 }, area: "Downtown", address: "Magallanes Street, Cebu City", description: "The chapel housing the cross planted in 1521, steps from the Basilica del Santo Niño.", captions: ["The painted ceiling", "Chapel entrance"] },
  { slug: "sugbo-lechon-house", destinationSlug: "cebu-city", name: "Sugbo Lechon House", category: "food", tags: ["gem"], location: { lat: 10.3105, lng: 123.8932 }, area: "Downtown", address: "Colon Street, Cebu City", description: "Crisp-skinned Cebu lechon by the kilo, with puso rice and spicy vinegar.", hours: "Daily 9:00–20:00", captions: ["Lechon by the kilo", "Puso rice", "The chopping block"] },
  { slug: "carbon-market", destinationSlug: "cebu-city", name: "Carbon Market", category: "shopping", tags: [], location: { lat: 10.2923, lng: 123.8993 }, area: "Downtown", address: "Carbon, Cebu City", description: "The city's oldest and biggest public market: dried mangoes, flowers and street food.", captions: ["Fruit stalls", "Dried mangoes"] },

  // ---------- Baguio ----------
  { slug: "mines-view-park", destinationSlug: "baguio", name: "Mines View Park", category: "viewpoint", tags: [], location: { lat: 16.4194, lng: 120.6278 }, area: "Mines View", address: "Outlook Drive, Baguio", description: "Overlook across the Benguet mountains and old mining towns, with souvenir stalls.", captions: ["Mountain overlook", "Souvenir stalls"] },
  { slug: "burnham-park", destinationSlug: "baguio", name: "Burnham Park", category: "nature", tags: [], location: { lat: 16.4123, lng: 120.5933 }, area: "Downtown", address: "Jose Abad Santos Drive, Baguio", description: "The city's central park: rowing boats on the lake, bike rentals and pine shade.", captions: ["Boats on the lake", "Pine shade", "Bike lane"] },
  { slug: "session-road", destinationSlug: "baguio", name: "Session Road", category: "shopping", tags: ["community"], location: { lat: 16.4119, lng: 120.5985 }, area: "Downtown", address: "Session Road, Baguio", description: "Baguio's main street of bakeries, cafés and bookshops, pedestrian-only on some Sundays.", captions: ["Sunday walk", "Bakery window"] },
  { slug: "ube-and-pine-bakery", destinationSlug: "baguio", name: "Ube & Pine Bakery", category: "cafe", tags: ["gem"], location: { lat: 16.4108, lng: 120.5991 }, area: "Downtown", address: "Upper Session Road, Baguio", description: "Tiny bakery for ube crinkles, strawberry taho and local Benguet coffee.", hours: "Daily 7:00–19:00", captions: ["Ube crinkles", "Strawberry taho", "Coffee bar"] },
  { slug: "night-market-harrison", destinationSlug: "baguio", name: "Harrison Road Night Market", category: "shopping", tags: [], location: { lat: 16.4136, lng: 120.5958 }, area: "Downtown", address: "Harrison Road, Baguio", description: "Night stalls for thrift jackets and grilled street food once the road closes to cars.", hours: "Nightly 21:00–2:00", captions: ["Thrift racks", "Grilled corn"] },

  // ---------- Manila ----------
  { slug: "intramuros", destinationSlug: "manila", name: "Intramuros", category: "sights", tags: [], location: { lat: 14.5896, lng: 120.9747 }, area: "Intramuros", address: "Intramuros, Manila", description: "The old walled city. Walk the walls, rent a bamboo bike or ride a kalesa past Spanish-era churches.", captions: ["On the walls", "Kalesa ride", "San Agustin Church", "Cobbled street"] },
  { slug: "fort-santiago", destinationSlug: "manila", name: "Fort Santiago", category: "sights", tags: [], location: { lat: 14.5946, lng: 120.9701 }, area: "Intramuros", address: "Santa Clara Street, Intramuros", description: "The citadel at the mouth of the Pasig River and the Rizal Shrine.", hours: "Daily 8:00–22:00", captions: ["The gate", "Rizal Shrine"] },
  { slug: "binondo-food-crawl", destinationSlug: "manila", name: "Binondo Food Crawl", category: "food", tags: ["community"], location: { lat: 14.6, lng: 120.974 }, area: "Binondo", address: "Ongpin Street, Binondo, Manila", description: "The world's oldest Chinatown: dumplings, hopia and fried siopao along Ongpin Street.", captions: ["Fried siopao", "Ongpin Street", "Hopia"] },
  { slug: "national-museum-fine-arts", destinationSlug: "manila", name: "National Museum of Fine Arts", category: "sights", tags: ["gem"], location: { lat: 14.5869, lng: 120.9811 }, area: "Ermita", address: "Padre Burgos Avenue, Manila", description: "Free entry to the country's art collection, including Juan Luna's Spoliarium.", hours: "Tue–Sun 9:00–18:00", captions: ["Spoliarium hall", "The rotunda"] },
  { slug: "manila-bay-sunset", destinationSlug: "manila", name: "Manila Bay Dolomite Beach", category: "viewpoint", tags: [], location: { lat: 14.5704, lng: 120.9822 }, area: "Ermita", address: "Roxas Boulevard, Manila", description: "Bay walk known for some of the city's best sunsets.", captions: ["Sunset over the bay", "Baywalk"] },

  // ---------- Makati ----------
  { slug: "salcedo-saturday-market", destinationSlug: "makati", name: "Salcedo Saturday Market", category: "food", tags: ["community"], location: { lat: 14.5611, lng: 121.0228 }, area: "Salcedo Village", address: "Jaime Velasquez Park, Makati", description: "Weekend morning market for regional dishes, fresh produce and breakfast under the trees.", hours: "Saturdays 7:00–14:00", captions: ["Breakfast stalls", "Fresh produce", "Under the trees"] },
  { slug: "poblacion-rooftop", destinationSlug: "makati", name: "Kalye Rooftop", category: "bar", tags: [], location: { lat: 14.5652, lng: 121.0305 }, area: "Poblacion", address: "P. Burgos Street, Poblacion, Makati", description: "Rooftop bar over Poblacion's street-food alleys. DJ on Fridays.", hours: "Daily 18:00–2:00", captions: ["Skyline at night", "Cocktails"] },
  { slug: "kalye-kape", destinationSlug: "makati", name: "Kalye Kape", category: "cafe", tags: ["gem"], location: { lat: 14.5639, lng: 121.0292 }, area: "Poblacion", address: "Felipe Street, Poblacion, Makati", description: "Hole-in-the-wall café pouring barako espresso and selling pandesal sandwiches.", hours: "Daily 7:00–18:00", captions: ["Barako espresso", "Pandesal sandwich"] },

  // ---------- Taguig (BGC) ----------
  { slug: "bgc-high-street", destinationSlug: "taguig-bgc", name: "BGC High Street", category: "shopping", tags: [], location: { lat: 14.5509, lng: 121.0509 }, area: "Bonifacio Global City", address: "9th Avenue, Bonifacio Global City", description: "Open-air promenade of shops and restaurants with green lawns down the middle.", captions: ["The lawn", "Evening lights"] },
  { slug: "bgc-street-murals", destinationSlug: "taguig-bgc", name: "BGC Street Murals", category: "sights", tags: ["community"], location: { lat: 14.5525, lng: 121.05 }, area: "Bonifacio Global City", address: "Around 26th Street, Bonifacio Global City", description: "A self-guided walk past large murals by Filipino and international artists.", captions: ["Mural wall", "Walking route", "Detail"] },
];

type CommonsPhoto = { title: string; src: string; ratio: number; author: string; license: string; page: string };

/** Real photos from Wikimedia Commons, captioned with their file title and credited to their author. */
function commonsPhotos(placeId: string, slug: string): Photo[] {
  const found = (commons as Record<string, CommonsPhoto[]>)[slug] ?? [];
  return found.map((c, i) => ({
    id: `${placeId}-wc${i + 1}`,
    src: c.src,
    tone: tones[i % tones.length],
    ratio: c.ratio,
    caption: c.title.replace(/^File:/, "").replace(/\.(jpe?g|png)$/i, "").replace(/[_]/g, " "),
    credit: `${c.author.replace(/[\s,]+$/, "")}${c.license ? ` (${c.license})` : ""}`,
    sourceUrl: c.page,
    status: "approved",
  }));
}

export const places: Place[] = seeds.map(({ captions, status, ...seed }) => {
  const id = `pl_${seed.slug}`;
  const real = commonsPhotos(id, seed.slug);
  return { ...seed, id, status: status ?? "approved", photos: real.length ? real : photos(id, captions) };
});
