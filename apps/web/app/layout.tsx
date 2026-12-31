import type { Metadata, Viewport } from "next";
import { FpsBadge } from "@/components/FpsControls";
import { PwaServiceWorkerRegistrar } from "@/components/PwaServiceWorkerRegistrar";
import "./globals.css";
import "./system.css";
import "./site.css";
import "./interface.css";
import "./boutique.css";
import "./matches.css";
import "./achievements.css";
import "./voice.css";
import "./tv.css";
import "./night-trial.css";

export const metadata: Metadata = {
  title: "TableFolk — Virtual Board Game Café",
  description:
    "Meet friends in a cozy top-down virtual board game café, customize your character, grab a box from the shelf, and play 15 multiplayer games including Night Trial, Crowd Hunt, Chef Pass, Cook Rush and One Card.",
  applicationName: "TableFolk",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
  appleWebApp: {
    capable: true,
    title: "TableFolk",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#fff9ee",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Fraunces:wght@600;700&family=Nunito:wght@400;600;700;800&display=swap"
        />
      </head>
      <body className="min-h-screen bg-oat-100 text-espresso antialiased selection:bg-sage-300/40">
        <PwaServiceWorkerRegistrar />
        <FpsBadge />
        {children}
      </body>
    </html>
  );
}
