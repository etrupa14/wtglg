import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "wtggrlg",
    short_name: "wtggrlg",
    description: "Places worth the trip in the Philippines.",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#1d4ed8",
  };
}
