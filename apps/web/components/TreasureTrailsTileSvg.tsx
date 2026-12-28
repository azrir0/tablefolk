"use client";

import React from "react";
import type { PathEdges, VaultKind } from "@tablefolk/game-treasure-trails";
import { renderIconArt } from "./GameIcons";

interface PathTileSvgProps {
  edges: PathEdges;
  connectedCenter: boolean;
  kind?: "BASE_CAMP" | "PATH" | "VAULT";
  vaultRevealed?: boolean;
  vaultKind?: VaultKind;
  privateScoutHint?: VaultKind;
  compact?: boolean;
}

/**
 * Crisp stylized botanical-ruins SVG tile artwork for Treasure Trails.
 * Renders cleanly at both board scale and handheld card scale.
 */
export function PathTileSvg({
  edges,
  connectedCenter,
  kind = "PATH",
  vaultRevealed = false,
  vaultKind,
  privateScoutHint,
  compact = false,
}: PathTileSvgProps) {
  // Unrevealed Sealed Vault
  if (kind === "VAULT" && !vaultRevealed) {
    return (
      <svg viewBox="0 0 60 80" className="h-full w-full select-none">
        <rect x="2" y="2" width="56" height="76" rx="8" fill="#5D4A3E" stroke="#3B2B26" strokeWidth="2.5" />
        <rect x="6" y="6" width="48" height="68" rx="5" fill="#756050" stroke="#9D846D" strokeWidth="1.5" strokeDasharray="3 2" />
        <path fill="#4c392e" stroke="#c5985e" strokeWidth="1.4" d="M12 8h6v51h-6zM42 8h6v51h-6zM6 15h48v6H6zM6 53h48v6H6z" />
        <path d="M15 17h1m28 0h1M15 56h1m28 0h1" stroke="#f3c872" strokeWidth="2.5" strokeLinecap="round"/>
        <circle cx="30" cy="40" r="15" fill="#3B2B26" opacity="0.38" />
        <text x="30" y="48" textAnchor="middle" fontSize="24" fontWeight="800" fill="#F5D076">
          ?
        </text>
        <text x="30" y="68" textAnchor="middle" fontSize="8" fontWeight="800" fill="#EFE2CE">
          VAULT
        </text>
        {privateScoutHint && (
          <g>
            <rect
              x="4"
              y="4"
              width="52"
              height="20"
              rx="5"
              fill={privateScoutHint === "TRUE_RELIC" ? "#F4C145" : "#E6D8C7"}
              stroke="#3B2B26"
              strokeWidth="1.6"
            />
            <text x="30" y="17.5" textAnchor="middle" fontSize="8.2" fontWeight="900" fill="#3B2B26">
              {privateScoutHint === "TRUE_RELIC" ? "★ CHEST" : "✕ EMPTY"}
            </text>
          </g>
        )}
      </svg>
    );
  }

  // Revealed Vault (Treasure Chest or Empty Ruins)
  if (kind === "VAULT" && vaultRevealed) {
    const isRelic = vaultKind === "TRUE_RELIC";
    return (
      <svg viewBox="0 0 60 80" className="h-full w-full select-none">
        <rect
          x="2"
          y="2"
          width="56"
          height="76"
          rx="8"
          fill={isRelic ? "#FBE6A2" : "#D9CEBE"}
          stroke={isRelic ? "#B97D16" : "#5D4A3E"}
          strokeWidth="2.5"
        />
        {/* Connectors */}
        {edges.N && <rect x="23" y="2" width="14" height="24" fill="#E6C999" />}
        {edges.S && <rect x="23" y="54" width="14" height="24" fill="#E6C999" />}
        {edges.W && <rect x="2" y="33" width="24" height="14" fill="#E6C999" />}
        {edges.E && <rect x="34" y="33" width="24" height="14" fill="#E6C999" />}
        <circle
          cx="30"
          cy="39"
          r="18"
          fill={isRelic ? "#F5B82E" : "#A99B89"}
          stroke="#3B2B26"
          strokeWidth="2"
        />
        <g transform="translate(15, 24) scale(0.94)">
          {renderIconArt(isRelic ? "vault-treasure" : "vault-decoy")}
        </g>
        <text x="30" y="70" textAnchor="middle" fontSize="7.5" fontWeight="900" fill="#3B2B26">
          {isRelic ? "TREASURE!" : "EMPTY"}
        </text>
      </svg>
    );
  }

  const bgFill = kind === "BASE_CAMP" ? "#CFE5C8" : "#DFEAD4";
  const trailFill = "#EBD1A3";
  const trailStroke = "#B28B59";

  return (
    <svg viewBox="0 0 60 80" className="h-full w-full select-none">
      {/* Mossy ruin tile background */}
      <rect
        x="1.5"
        y="1.5"
        width="57"
        height="77"
        rx={compact ? "6" : "8"}
        fill={bgFill}
        stroke="#6B7E62"
        strokeWidth="2"
      />

      <path fill="#86ad76" d="M6 7Q15 8 16 18Q6 18 6 7ZM17 16Q15 7 20 6L20 12ZM52 74Q41 73 41 63Q51 63 52 74ZM46 62Q49 56 54 58L53 63Z" />
      <path d="M11 68l2-6 4 3 1 4ZM45 15l3-7 4 6Z" fill="#bbb78b" stroke="#8c8c6e" strokeWidth="1" />
      <circle cx="11" cy="13" r="3" fill="#BBD1AC" />
      <circle cx="49" cy="67" r="3.5" fill="#BBD1AC" />

      {/* Trail Arms */}
      {edges.N && (
        <rect
          x="22"
          y="1.5"
          width="16"
          height={connectedCenter ? 39 : 24}
          fill={trailFill}
          stroke={trailStroke}
          strokeWidth="1.6"
        />
      )}
      {edges.S && (
        <rect
          x="22"
          y={connectedCenter ? 39.5 : 54.5}
          width="16"
          height={connectedCenter ? 39 : 24}
          fill={trailFill}
          stroke={trailStroke}
          strokeWidth="1.6"
        />
      )}
      {edges.W && (
        <rect
          x="1.5"
          y="32"
          width={connectedCenter ? 29 : 18}
          height="16"
          fill={trailFill}
          stroke={trailStroke}
          strokeWidth="1.6"
        />
      )}
      {edges.E && (
        <rect
          x={connectedCenter ? 29.5 : 40.5}
          y="32"
          width={connectedCenter ? 29 : 18}
          height="16"
          fill={trailFill}
          stroke={trailStroke}
          strokeWidth="1.6"
        />
      )}

      {/* Center Hub: Open Path vs Blocked Rockfall vs Base Camp */}
      {kind === "BASE_CAMP" ? (
        <g>
          <circle cx="30" cy="39" r="17" fill="#F2B84B" stroke="#5A3E24" strokeWidth="2.2" />
          <g transform="translate(16.5, 25) scale(0.84)">
            {renderIconArt("base-camp")}
          </g>
          <text x="30" y="71" textAnchor="middle" fontSize="7.4" fontWeight="900" fill="#3B2B26">
            CAMP
          </text>
        </g>
      ) : connectedCenter ? (
        <circle cx="30" cy="40" r="9.5" fill={trailFill} />
      ) : (
        <g>
          {/* Jagged boulder / bramble dead-end */}
          <polygon
            points="18,45 23,29 37,28 43,43 34,52 22,51"
            fill="#8D7C72"
            stroke="#3B2B26"
            strokeWidth="2"
          />
          <line x1="25" y1="35" x2="35" y2="45" stroke="#D96E5B" strokeWidth="2.2" strokeLinecap="round" />
          <line x1="35" y1="35" x2="25" y2="45" stroke="#D96E5B" strokeWidth="2.2" strokeLinecap="round" />
        </g>
      )}
    </svg>
  );
}
