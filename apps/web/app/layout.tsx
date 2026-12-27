import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./site.css";
import "./interface.css";
import "./matches.css";
import "./voice.css";

export const metadata: Metadata = {
  title: "TableFolk — Virtual Board Game Café",
  description:
    "Meet friends in a cozy top-down virtual board game café, customize your character, grab a box from the wardrobe, and play multiplayer tabletop games like Treasure Trails.",
  applicationName: "TableFolk",
  appleWebApp: {
    capable: true,
    title: "TableFolk",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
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
          href="https://fonts.googleapis.com/css2?family=Fraunces:wght@600;700&family=Fredoka:wght@500;600;700&family=Nunito:wght@400;600;700;800&display=swap"
        />
      </head>
      <body className="min-h-screen bg-oat-100 text-espresso antialiased selection:bg-sage-300/40">
        {children}
      </body>
    </html>
  );
}
