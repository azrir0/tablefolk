import React from "react";
import { avatarArt, DEFAULT_AVATAR_CONFIG, type AvatarConfig } from "@tablefolk/shared";

interface AvatarSvgProps {
  config?: AvatarConfig | null;
  size?: number;
  className?: string;
}

/** Portrait uses the same layers as the walking avatar. */
export function AvatarSvg({
  config,
  size = 96,
  className = "",
}: AvatarSvgProps) {
  const c = config ?? DEFAULT_AVATAR_CONFIG;
  const layers = avatarArt(c);
  return (
    <svg width={size} height={size} viewBox="-32 -74 64 84"
      className={className} role="img" aria-label="Character avatar"
      strokeLinejoin="round" strokeLinecap="round">
      <ellipse cx="0" cy="3" rx="15" ry="3.8" fill="#392311" opacity=".14" />
      {Object.values(layers).flat().map(({ d, fill, stroke, width, mirror }, i) => (
        <path key={i} d={d} transform={mirror ? "scale(-1 1)" : undefined}
          fill={fill} stroke={stroke} strokeWidth={width} />
      ))}
    </svg>
  );
}
