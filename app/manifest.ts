import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Home", short_name: "Home", start_url: "/", display: "standalone",
    background_color: "#eef1f4", theme_color: "#eef1f4",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
