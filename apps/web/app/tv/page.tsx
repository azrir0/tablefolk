import React, { Suspense } from "react";
import { TvScreenExperience } from "@/components/TvScreenExperience";

export const metadata = {
  title: "Shared TV Big Screen — TableFolk",
  description:
    "Cast any TableFolk tabletop board to your TV while friends scan the QR code to play with private hand controllers on their phones.",
  robots: { index: false, follow: false },
};

export default function TvPage() {
  return (
    <Suspense
      fallback={
        <div className="tv-shell flex h-dvh items-center justify-center font-display text-xl font-bold text-oat-50">
          Setting up Living Room TV...
        </div>
      }
    >
      <TvScreenExperience />
    </Suspense>
  );
}
