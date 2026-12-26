import { matchNeighbourhood, type NeighbourhoodRef } from "./match";

/**
 * Well-known neighbourhood names per seeded city, by destination slug. Only offered in the staff place editor's list:
 * a name becomes a real neighbourhood when a place that uses it is saved. Not exhaustive, and staff can type any other.
 */
// prettier-ignore
export const SUGGESTED_NEIGHBOURHOODS: Record<string, readonly string[]> = {
  manila: ["Binondo", "Ermita", "Intramuros", "Malate", "Paco", "Pandacan", "Quiapo", "Sampaloc", "San Miguel", "San Nicolas", "Santa Ana", "Santa Cruz", "Santa Mesa", "Tondo"],
  mandaluyong: ["Addition Hills", "Barangka", "Boni", "Highway Hills", "Hulo", "Plainview", "Wack-Wack"],
  pasay: ["Baclaran", "Libertad", "Malibay", "Maricaban", "MOA / Bay City", "Newport City", "San Isidro", "Villamor"],
  caloocan: ["Bagong Barrio", "Bagong Silang", "Camarin", "Deparo", "Grace Park", "Monumento", "Sangandaan"],
  makati: ["Bangkal", "Bel-Air", "Chino Roces", "Guadalupe Nuevo", "Guadalupe Viejo", "Legazpi Village", "Magallanes", "Olympia", "Palanan", "Poblacion", "Rockwell", "Salcedo Village", "San Antonio Village", "San Lorenzo"],
  navotas: ["Bangkulasi", "Daanghari", "San Jose", "San Roque", "Sipac-Almacen", "Tangos", "Tanza"],
  malabon: ["Catmon", "Concepcion", "Hulong Duhat", "Longos", "Potrero", "Tinajeros", "Tugatog"],
  "san-juan": ["Addition Hills", "Greenhills", "Little Baguio", "Pinaglabanan", "Santa Lucia"],
  marikina: ["Barangka", "Concepcion Uno", "Concepcion Dos", "Kalumpang", "Marikina Heights", "Parang", "San Roque", "Santa Elena", "Santo Niño"],
  taguig: ["Bagumbayan", "BGC", "Bicutan", "Fort Bonifacio", "McKinley Hill", "Pinagsama", "Signal Village", "Tuktukan", "Ususan"],
  "las-pinas": ["Almanza", "BF Resort", "Pamplona", "Pilar Village", "Pulang Lupa", "Talon", "Zapote"],
  "quezon-city": ["Batasan Hills", "Commonwealth", "Cubao", "Diliman", "Fairview", "Kamuning", "Katipunan", "Maginhawa", "New Manila", "Novaliches", "Project 4", "Project 6", "Project 8", "Scout Area", "Tandang Sora", "Tomas Morato", "West Avenue"],
  pasig: ["Bagong Ilog", "Buting", "Caniogan", "Kapasigan", "Kapitolyo", "Manggahan", "Maybunga", "Ortigas Center", "Pinagbuhatan", "Rosario", "San Joaquin", "Santolan", "Ugong"],
  valenzuela: ["Dalandanan", "Gen. T. de Leon", "Karuhatan", "Malinta", "Marulas", "Paso de Blas", "Polo"],
  paranaque: ["Baclaran", "BF Homes", "Don Bosco", "La Huerta", "Merville", "Moonwalk", "San Antonio", "Sucat", "Tambo"],
  mandaue: ["Bakilid", "Banilad", "Cabancalan", "Casuntingan", "Centro", "Subangdaku", "Tipolo"],
  bacoor: ["Habay", "Molino", "Niog", "Panapaan", "Queens Row", "Talaba", "Zapote"],
  muntinlupa: ["Alabang", "Ayala Alabang", "Bayanan", "Cupang", "Filinvest City", "Poblacion", "Putatan", "Sucat", "Tunasan"],
  "san-pedro": ["Landayan", "Pacita", "Poblacion", "San Antonio", "San Vicente"],
  binan: ["Canlalay", "Poblacion", "San Antonio", "San Francisco", "Santo Tomas", "Southwoods"],
  "cavite-city": ["Caridad", "Dalahican", "San Antonio", "San Roque", "Santa Cruz"],
  "lapu-lapu": ["Basak", "Mactan", "Maribago", "Marigondon", "Opon", "Pajo", "Pusok"],
  cabuyao: ["Banlic", "Mamatid", "Poblacion", "Pulo", "Sala"],
  dasmarinas: ["Burol", "Paliparan", "Salawag", "Salitran", "Sampaloc", "Zone IV"],
  "santa-rosa": ["Balibago", "Nuvali", "Pulong Santa Cruz", "Tagapo"],
};

/** The city's suggested names that aren't a neighbourhood there yet, by name or alias. */
export function suggestedNeighbourhoods(citySlug: string, existing: readonly Pick<NeighbourhoodRef, "name" | "aliases">[]): string[] {
  const refs = existing.map((n) => ({ id: "", slug: "", ...n }));
  return (SUGGESTED_NEIGHBOURHOODS[citySlug] ?? []).filter((name) => !matchNeighbourhood(refs, name));
}
