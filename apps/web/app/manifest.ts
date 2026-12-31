import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "TableFolk — Virtual Board Game Café",
    short_name: "TableFolk",
    description:
      "Meet friends in a cozy top-down virtual board game café and play 15 multiplayer games including Night Trial, Crowd Hunt, Chef Pass, Cook Rush and One Card.",
    start_url: "/cafe",
    scope: "/",
    display: "standalone",
    display_override: ["fullscreen", "standalone"],
    background_color: "#FAF4EA",
    theme_color: "#215440",
    orientation: "any",
    categories: ["games", "entertainment", "social"],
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
    shortcuts: [
      {
        name: "Enter Sunlit Oak Café",
        short_name: "Café",
        url: "/cafe",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Browse 15 Tabletop Games",
        short_name: "Games",
        url: "/games",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Registered Leaderboard",
        short_name: "Leaderboard",
        url: "/leaderboard",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}
