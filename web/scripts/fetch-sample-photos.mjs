// Dev-only: finds freely licensed photos on Wikimedia Commons for the sample places
// and writes src/lib/data/sample-photos.json (hotlinked thumbnails + author + licence).
// Run: node scripts/fetch-sample-photos.mjs   (review the output before committing)
import { writeFileSync } from "node:fs";

const terms = {
  "cloud-9-boardwalk": ["Cloud 9 Siargao", "Siargao surfing", "Siargao surf"],
  "magpupungko-rock-pools": ["Magpupungko", "Siargao rock pool", "tide pool Philippines"],
  "sugba-lagoon": ["Sugba Lagoon", "Del Carmen Siargao", "Siargao lagoon"],
  "daku-island": ["Daku Island", "Siargao island hopping", "Siargao"],
  "coconut-road-viewpoint": ["Siargao coconut", "Siargao palm", "coconut trees Philippines"],
  "bahay-kape": ["kapeng barako", "coffee Philippines"],
  "lolas-kinilaw-stall": ["kinilaw", "kilawin", "ceviche"],
  "tide-bar": ["beach bar Philippines", "cocktail beach", "beach bar"],
  "nacpan-beach": ["Nacpan Beach"],
  "las-cabanas-beach": ["Las Cabanas El Nido", "Corong Corong", "El Nido sunset"],
  "big-lagoon": ["Big Lagoon El Nido", "Miniloc Island", "El Nido lagoon"],
  "taraw-cliff": ["Taraw Cliff", "El Nido town", "Bacuit Bay"],
  "dalampasigan-coffee": ["latte art", "cappuccino"],
  "pancit-and-palms": ["pancit", "pancit canton", "halo-halo"],
  "temple-of-leah": ["Temple of Leah"],
  "tops-lookout": ["Tops Lookout", "Busay Cebu", "Cebu City skyline"],
  "sirao-flower-farm": ["Sirao", "celosia flower field", "flower farm"],
  "magellans-cross": ["Magellan's Cross"],
  "sugbo-lechon-house": ["lechon Cebu", "lechon"],
  "carbon-market": ["Carbon Market Cebu", "Cebu market", "dried mangoes"],
  "mines-view-park": ["Mines View Park"],
  "burnham-park": ["Burnham Park Baguio", "Burnham Lake"],
  "session-road": ["Session Road Baguio"],
  "ube-and-pine-bakery": ["ube halaya", "ube", "ube cake"],
  "night-market-harrison": ["Baguio night market", "Baguio night"],
  intramuros: ["Intramuros"],
  "fort-santiago": ["Fort Santiago"],
  "binondo-food-crawl": ["Binondo", "Ongpin Street"],
  "national-museum-fine-arts": ["National Museum of Fine Arts Manila", "Spoliarium"],
  "manila-bay-sunset": ["Manila Bay sunset", "Manila Baywalk"],
  "salcedo-saturday-market": ["Salcedo Saturday Market", "Salcedo Village Makati", "Philippine street food market"],
  "poblacion-rooftop": ["Makati skyline night", "Makati at night", "Makati skyline"],
  "kalye-kape": ["espresso cup", "espresso"],
  "bgc-high-street": ["Bonifacio High Street", "Bonifacio Global City"],
  "bgc-street-murals": ["Bonifacio Global City mural", "Manila mural", "street art Philippines"],
};

const strip = (html = "") => html.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
const out = {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function search(q) {
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  Object.entries({
    action: "query", format: "json", generator: "search", gsrnamespace: "6", gsrlimit: "12",
    gsrsearch: q, prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: "1200",
  }).forEach(([k, v]) => url.searchParams.set(k, v));
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": "places-app-sample-data/0.1 (development script)" } });
    const text = await res.text();
    if (text.startsWith("{")) return Object.values(JSON.parse(text).query?.pages ?? {}).sort((a, b) => a.index - b.index);
    await sleep(5000 * (attempt + 1));
  }
  throw new Error(`Commons kept refusing: ${q}`);
}

for (const [slug, queries] of Object.entries(terms)) {
  const found = [];
  for (const q of queries) {
    if (found.length >= 3) break;
    const pages = await search(q);
    for (const p of pages) {
      const info = p.imageinfo?.[0];
      if (!info || info.mime !== "image/jpeg" || info.width < 800 || /map|logo|seal|flag|diagram|chart|coat of arms/i.test(p.title)) continue;
      if (found.some((f) => f.title === p.title) || found.length >= 3) continue;
      found.push({
        title: p.title,
        src: info.thumburl,
        ratio: +(info.thumbheight / info.thumbwidth).toFixed(3),
        author: strip(info.extmetadata?.Artist?.value).slice(0, 60) || "Unknown",
        license: strip(info.extmetadata?.LicenseShortName?.value),
        page: info.descriptionurl,
      });
    }
    await sleep(1500);
  }
  out[slug] = found;
  console.log(slug.padEnd(28), found.length, found.map((p) => p.title.replace("File:", "")).join(" | ").slice(0, 170));
}
writeFileSync(new URL("../src/lib/data/sample-photos.json", import.meta.url), JSON.stringify(out, null, 2) + "\n");
