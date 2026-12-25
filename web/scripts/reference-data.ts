/**
 * Reference data every environment needs: the Philippine destinations and the place categories.
 * Loaded by `npm run db:seed` (production-safe, insert-only). Imports are type-only or tiny so the
 * migrate image can run the seed without the rest of the app.
 */
import type { Destination } from "../src/lib/types";

export { categories } from "../src/lib/categories";

/** `isActive` is the default on first insert only; after that admins own it. */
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
