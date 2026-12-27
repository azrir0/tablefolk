import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "TableFolk — Virtual Board Game Café",
    short_name: "TableFolk",
    description:
      "Meet friends in a cozy top-down virtual board game café and play 13 multiplayer tabletop games like Gold Mole, Cook Rush, Tile Town, and One Card.",
    start_url: "/cafe",
    display: "standalone",
    background_color: "#FAF4EA",
    theme_color: "#215440",
    orientation: "any",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
