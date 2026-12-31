import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), geolocation=(), payment=(), usb=(), microphone=(self)",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains",
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
  transpilePackages: [
    "@tablefolk/shared",
    "@tablefolk/cafe-engine",
    "@tablefolk/game-bistro-pass",
    "@tablefolk/game-chroma-flip",
    "@tablefolk/game-crowd-hunt",
    "@tablefolk/game-dawnspire",
    "@tablefolk/game-engine",
    "@tablefolk/game-gilded-deeds",
    "@tablefolk/game-grand-promenade",
    "@tablefolk/game-harborreach",
    "@tablefolk/game-hearthvale",
    "@tablefolk/game-lantern-watch",
    "@tablefolk/game-night-trial",
    "@tablefolk/game-sketch-relay",
    "@tablefolk/game-skillet-rush",
    "@tablefolk/game-sunstone-guild",
    "@tablefolk/game-treasure-trails",
    "@tablefolk/game-velvet-masque",
    "@tablefolk/ui",
  ],
  webpack: (config) => {
    // Resolve TypeScript .js relative imports in workspace packages cleanly to .ts/.tsx
    config.resolve.extensionAlias = {
      ".js": [".ts", ".tsx", ".js", ".jsx"],
      ".mjs": [".mts", ".mjs"],
    };
    return config;
  },
};

export default nextConfig;
