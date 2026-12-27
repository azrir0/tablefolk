"use client";

import React, { useMemo } from "react";
import QRCode from "qrcode";

export interface QrCodeSvgProps {
  value: string;
  size?: number;
  className?: string;
  fgColor?: string;
  bgColor?: string;
  label?: string;
}

/**
 * Pure client vector SVG QR code powered by ISO/IEC 18004 `qrcode`.
 * Crisp at any display size (phones to 4K TVs), zero external network calls,
 * and includes a full 4-module quiet zone for instant iOS/Android camera scanning.
 */
export function QrCodeSvg({
  value,
  size = 220,
  className = "",
  fgColor = "#2B1D12",
  bgColor = "#FFFFFF",
  label,
}: QrCodeSvgProps) {
  const qr = useMemo(() => {
    if (!value) return null;
    try {
      const generated = QRCode.create(value, { errorCorrectionLevel: "M" });
      const count = generated.modules.size;
      const data = generated.modules.data;
      const paths: string[] = [];
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (data[r * count + c]) {
            paths.push(`M${c},${r}h1v1h-1z`);
          }
        }
      }
      return { count, pathData: paths.join("") };
    } catch {
      return null;
    }
  }, [value]);

  if (!qr) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`flex items-center justify-center rounded-2xl bg-oat-100 text-xs font-bold text-espresso-muted ${className}`}
      >
        Generating QR...
      </div>
    );
  }

  const margin = 4;
  const viewSize = qr.count + margin * 2;

  return (
    <svg
      role="img"
      aria-label={label || `QR code for ${value}`}
      width={size}
      height={size}
      viewBox={`0 0 ${viewSize} ${viewSize}`}
      shapeRendering="crispEdges"
      className={className}
    >
      <rect width={viewSize} height={viewSize} fill={bgColor} />
      <g transform={`translate(${margin}, ${margin})`}>
        <path d={qr.pathData} fill={fgColor} />
      </g>
    </svg>
  );
}
