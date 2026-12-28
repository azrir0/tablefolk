"use client";

import React from "react";
import {
  DISTRICT_META,
  MAX_SHOPS_PER_TILE,
  PROMENADE_TILES,
  type BoardTileSpec,
  type GrandPromenadePublicState,
  type PromenadePublicPlayer,
} from "@tablefolk/game-grand-promenade";
import { getPlayerColorMeta } from "@tablefolk/shared";

interface GrandPromenadeBoardSvgProps {
  publicState: GrandPromenadePublicState;
  selectedTileId: number | null;
  buildableTileIds: Set<number>;
  myUserId: string;
  onSelectTile: (tileId: number) => void;
}

const CELL = 100;
const BOARD_PX = 700;

function shortInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return "?";
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function getTileOrigin(tile: BoardTileSpec): { x: number; y: number } {
  return {
    x: tile.gridCol * CELL,
    y: tile.gridRow * CELL,
  };
}

function getTokenPosition(
  tile: BoardTileSpec,
  slotIndex: number,
  slotCount: number,
  inJail: boolean
): { x: number; y: number } {
  const { x, y } = getTileOrigin(tile);

  // Inside Cozy Jail tile (id 6): jailed players sit inside top-right tea cell; visitors stroll bottom-left edge
  if (tile.id === 6) {
    if (inJail) {
      const offsets: Array<[number, number]> = [
        [63, 35],
        [81, 35],
        [63, 53],
        [81, 53],
        [72, 44],
        [54, 44],
      ];
      const [dx, dy] = offsets[slotIndex % offsets.length]!;
      return { x: x + dx, y: y + dy };
    }
    const visitOffsets: Array<[number, number]> = [
      [20, 78],
      [38, 84],
      [58, 84],
      [78, 84],
      [18, 56],
      [18, 36],
    ];
    const [dx, dy] = visitOffsets[slotIndex % visitOffsets.length]!;
    return { x: x + dx, y: y + dy };
  }

  // Standard 1..6 cluster inside cell center avoiding inner district color strip
  let cx = x + 50;
  let cy = y + 54;
  if (tile.side === "bottom") cy = y + 58;
  else if (tile.side === "top") cy = y + 44;
  else if (tile.side === "left") cx = x + 44;
  else if (tile.side === "right") cx = x + 56;

  if (slotCount <= 1) return { x: cx, y: cy };

  const ringOffsets: Array<[number, number]> =
    slotCount === 2
      ? [
          [-14, 0],
          [14, 0],
        ]
      : slotCount === 3
        ? [
            [-16, -9],
            [16, -9],
            [0, 13],
          ]
        : slotCount === 4
          ? [
              [-15, -12],
              [15, -12],
              [-15, 12],
              [15, 12],
            ]
          : [
              [-18, -13],
              [0, -13],
              [18, -13],
              [-18, 13],
              [0, 13],
              [18, 13],
            ];

  const [dx, dy] = ringOffsets[slotIndex % ringOffsets.length]!;
  return { x: cx + dx, y: cy + dy };
}

function DieFace({ x, y, value }: { x: number; y: number; value: number }) {
  const pips: Record<number, Array<[number, number]>> = {
    1: [[0, 0]],
    2: [
      [-9, -9],
      [9, 9],
    ],
    3: [
      [-9, -9],
      [0, 0],
      [9, 9],
    ],
    4: [
      [-9, -9],
      [9, -9],
      [-9, 9],
      [9, 9],
    ],
    5: [
      [-9, -9],
      [9, -9],
      [0, 0],
      [-9, 9],
      [9, 9],
    ],
    6: [
      [-9, -10],
      [9, -10],
      [-9, 0],
      [9, 0],
      [-9, 10],
      [9, 10],
    ],
  };

  return (
    <g transform={`translate(${x}, ${y})`} filter="url(#gpSoftShadow)">
      <rect
        x="-20"
        y="-20"
        width="40"
        height="40"
        rx="9"
        fill="#FFFDF8"
        stroke="#4A352C"
        strokeWidth="2.4"
      />
      {(pips[value] ?? pips[1]!).map(([px, py], idx) => (
        <circle key={idx} cx={px} cy={py} r="3.6" fill="#3B2B26" />
      ))}
    </g>
  );
}

function SpecialTileGlyph({ tile, cx, cy }: { tile: BoardTileSpec; cx: number; cy: number }) {
  if (tile.kind === "start") {
    return (
      <g transform={`translate(${cx}, ${cy})`} pointerEvents="none">
        <circle cx="0" cy="-6" r="16" fill="#FDE68A" stroke="#C5811E" strokeWidth="2.2" />
        <path
          d="M0 -18L3 -9L12 -6L3 -3L0 6L-3 -3L-12 -6L-3 -9Z"
          fill="#B55335"
        />
        <text y="22" textAnchor="middle" fontSize="9.5" fontWeight="900" fill="#215440">
          +$200 / +$300
        </text>
      </g>
    );
  }
  if (tile.kind === "jail") {
    return (
      <g transform={`translate(${cx}, ${cy})`} pointerEvents="none">
        {/* Cozy Tea Parlour cell box in upper-right quadrant */}
        <rect
          x="-4"
          y="-42"
          width="46"
          height="46"
          rx="6"
          fill="#FBEAE5"
          stroke="#A85237"
          strokeWidth="2"
        />
        <line x1="8" y1="-42" x2="8" y2="4" stroke="#B55335" strokeWidth="1.4" opacity="0.45" />
        <line x1="20" y1="-42" x2="20" y2="4" stroke="#B55335" strokeWidth="1.4" opacity="0.45" />
        <line x1="32" y1="-42" x2="32" y2="4" stroke="#B55335" strokeWidth="1.4" opacity="0.45" />
        <text x="19" y="-17" textAnchor="middle" fontSize="8" fontWeight="900" fill="#7D2E1B">
          COZY
        </text>
        <text x="19" y="-7" textAnchor="middle" fontSize="8.5" fontWeight="900" fill="#7D2E1B">
          JAIL
        </text>
        <text x="-22" y="25" textAnchor="middle" fontSize="8" fontWeight="800" fill="#665047">
          VISITING
        </text>
      </g>
    );
  }
  if (tile.kind === "plaza") {
    return (
      <g transform={`translate(${cx}, ${cy})`} pointerEvents="none">
        <circle cx="0" cy="-7" r="16" fill="#E6F2EA" stroke="#337355" strokeWidth="2.2" />
        <path
          d="M-8 -4Q0 -15 8 -4M-11 0H11M-6 4H6"
          fill="none"
          stroke="#215440"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <text y="22" textAnchor="middle" fontSize="9" fontWeight="900" fill="#215440">
          +$100 STIPEND
        </text>
      </g>
    );
  }
  if (tile.kind === "go_to_jail") {
    return (
      <g transform={`translate(${cx}, ${cy})`} pointerEvents="none">
        <circle cx="0" cy="-7" r="16" fill="#FBEAE5" stroke="#B55335" strokeWidth="2.2" />
        <path
          d="M-7 -12H7V-2L0 4L-7 -2Z"
          fill="#B55335"
          stroke="#FFFDF8"
          strokeWidth="1.2"
        />
        <text y="22" textAnchor="middle" fontSize="9.5" fontWeight="900" fill="#A85237">
          GO TO JAIL
        </text>
      </g>
    );
  }
  if (tile.kind === "tram") {
    return (
      <g transform={`translate(${cx}, ${cy})`} pointerEvents="none">
        <rect x="-13" y="-12" width="26" height="16" rx="4" fill="#4A5568" stroke="#2D3748" strokeWidth="1.5" />
        <rect x="-9" y="-9" width="7" height="6" rx="1" fill="#FEF4DC" />
        <rect x="2" y="-9" width="7" height="6" rx="1" fill="#FEF4DC" />
        <circle cx="-7" cy="6" r="2.5" fill="#2D3748" />
        <circle cx="7" cy="6" r="2.5" fill="#2D3748" />
      </g>
    );
  }
  if (tile.kind === "exchange") {
    return (
      <g transform={`translate(${cx}, ${cy})`} pointerEvents="none">
        <circle cx="0" cy="-3" r="12" fill="#E6F4F4" stroke="#2C7A7B" strokeWidth="1.8" />
        <path
          d="M-6 -3H6M0 -9V3M-5 2H5"
          stroke="#235C5D"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </g>
    );
  }
  if (tile.kind === "gazette") {
    return (
      <g transform={`translate(${cx}, ${cy})`} pointerEvents="none">
        <rect x="-11" y="-12" width="22" height="19" rx="3" fill="#FEF4DC" stroke="#985917" strokeWidth="1.7" />
        <line x1="-7" y1="-6" x2="7" y2="-6" stroke="#985917" strokeWidth="2.2" />
        <line x1="-7" y1="-1" x2="5" y2="-1" stroke="#985917" strokeWidth="1.4" />
        <line x1="-7" y1="3" x2="7" y2="3" stroke="#985917" strokeWidth="1.4" />
      </g>
    );
  }
  if (tile.kind === "chest") {
    return (
      <g transform={`translate(${cx}, ${cy})`} pointerEvents="none">
        <rect x="-12" y="-10" width="24" height="16" rx="3" fill="#EBB354" stroke="#7A4812" strokeWidth="1.7" />
        <line x1="-12" y1="-3" x2="12" y2="-3" stroke="#7A4812" strokeWidth="1.7" />
        <circle cx="0" cy="-3" r="2.6" fill="#FFFDF8" stroke="#7A4812" strokeWidth="1.4" />
      </g>
    );
  }
  return null;
}

function ShopIndicators({
  tile,
  shops,
}: {
  tile: BoardTileSpec;
  shops: number;
}) {
  if (shops <= 0) return null;
  const { x, y } = getTileOrigin(tile);
  const isHotel = shops >= MAX_SHOPS_PER_TILE;

  // Position along the inner district band
  let cx = x + 50;
  let cy = y + 11;
  let horizontal = true;

  if (tile.side === "bottom") {
    cx = x + 50;
    cy = y + 11;
    horizontal = true;
  } else if (tile.side === "top") {
    cx = x + 50;
    cy = y + 89;
    horizontal = true;
  } else if (tile.side === "left") {
    cx = x + 89;
    cy = y + 50;
    horizontal = false;
  } else if (tile.side === "right") {
    cx = x + 11;
    cy = y + 50;
    horizontal = false;
  }

  if (isHotel) {
    return (
      <g transform={`translate(${cx}, ${cy})`} pointerEvents="none">
        <rect
          x="-11"
          y="-7"
          width="22"
          height="14"
          rx="3"
          fill="#FDE047"
          stroke="#7A2E14"
          strokeWidth="1.6"
        />
        <text
          y="3.5"
          textAnchor="middle"
          fontSize="9"
          fontWeight="900"
          fill="#7A2E14"
        >
          ★H
        </text>
      </g>
    );
  }

  const count = Math.min(3, shops);
  const step = 13;
  const start = -((count - 1) * step) / 2;

  return (
    <g pointerEvents="none">
      {Array.from({ length: count }).map((_, idx) => {
        const px = horizontal ? cx + start + idx * step : cx;
        const py = horizontal ? cy : cy + start + idx * step;
        return (
          <path
            key={idx}
            d={`M${px - 4.8} ${py + 4.5}V${py - 0.5}L${px} ${py - 5}L${px + 4.8} ${py - 0.5}V${py + 4.5}Z`}
            fill="#ECFDF5"
            stroke="#14532D"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        );
      })}
    </g>
  );
}

export function GrandPromenadeBoardSvg({
  publicState,
  selectedTileId,
  buildableTileIds,
  myUserId,
  onSelectTile,
}: GrandPromenadeBoardSvgProps) {
  const playerById = new Map<string, PromenadePublicPlayer>();
  for (const p of publicState.players) {
    playerById.set(p.userId, p);
  }

  const activePlayer = playerById.get(publicState.activePlayerId);

  // Group non-bankrupt players by tile & jail bucket so tokens never stack on top of each other
  const playersByBucket = new Map<string, PromenadePublicPlayer[]>();
  for (const p of publicState.players) {
    if (p.bankrupt) continue;
    const key = p.position === 6 ? `6_${p.inJail ? "jail" : "visit"}` : `${p.position}`;
    const list = playersByBucket.get(key) ?? [];
    list.push(p);
    playersByBucket.set(key, list);
  }

  const phaseBanner = (() => {
    if (publicState.phase === "FINISHED") {
      const winner = publicState.winnerId ? playerById.get(publicState.winnerId) : null;
      return `${winner?.displayName ?? "Tycoon"} Wins!`;
    }
    if (publicState.phase === "AUCTION" && publicState.auction) {
      const t = PROMENADE_TILES[publicState.auction.tileId];
      return `Sealed Auction · ${t?.shortName ?? "Deed"}`;
    }
    if (publicState.phase === "EVENT_CHOICE" && publicState.pendingEvent) {
      return publicState.pendingEvent.title;
    }
    if (publicState.phase === "DEBT_SETTLEMENT" && publicState.pendingDebt) {
      return `Debt Due · $${publicState.pendingDebt.amount}`;
    }
    if (publicState.phase === "BUY_OR_AUCTION" && publicState.landingTileId !== null) {
      const t = PROMENADE_TILES[publicState.landingTileId];
      return `Buy or Auction · ${t?.shortName ?? ""}`;
    }
    return `${activePlayer?.displayName ?? "Tycoon"}'s Turn`;
  })();

  return (
    <svg
      viewBox={`0 0 ${BOARD_PX} ${BOARD_PX}`}
      className="h-full w-full select-none"
      role="group"
      aria-label="Rent King 24-Space Sunlit Boulevard Board"
    >
      <defs>
        <radialGradient id="gpCourtyardGrad" cx="50%" cy="46%" r="58%">
          <stop offset="0%" stopColor="#FFFDF8" />
          <stop offset="68%" stopColor="#FAF1DF" />
          <stop offset="100%" stopColor="#EFE0C2" />
        </radialGradient>
        <pattern
          id="gpMortHatch"
          width="8"
          height="8"
          patternTransform="rotate(45 0 0)"
          patternUnits="userSpaceOnUse"
        >
          <line x1="0" y1="0" x2="0" y2="8" stroke="#A85237" strokeWidth="2.4" opacity="0.22" />
        </pattern>
        <filter id="gpSoftShadow" x="-15%" y="-15%" width="130%" height="130%">
          <feDropShadow dx="0" dy="2" stdDeviation="2.4" floodColor="#3B2B26" floodOpacity="0.22" />
        </filter>
      </defs>

      {/* Outer Warm Wood Table Backdrop */}
      <rect
        x="0"
        y="0"
        width={BOARD_PX}
        height={BOARD_PX}
        rx="20"
        fill="#E6D2B3"
        stroke="#665047"
        strokeWidth="4"
      />

      {/* Central Sunlit Boulevard Courtyard (5x5 inner region: 100..600) */}
      <rect
        x={CELL}
        y={CELL}
        width={CELL * 5}
        height={CELL * 5}
        fill="url(#gpCourtyardGrad)"
        stroke="#B89B74"
        strokeWidth="2.5"
      />

      {/* Subtle Courtyard Fountain & Sunburst Filigree */}
      <g opacity="0.24" pointerEvents="none" stroke="#B89B74" fill="none">
        <circle cx="350" cy="350" r="192" strokeWidth="1.5" strokeDasharray="6 6" />
        <circle cx="350" cy="350" r="142" strokeWidth="1.2" />
        <path d="M160 160L215 215M540 160L485 215M160 540L215 485M540 540L485 485" strokeWidth="1.5" />
      </g>

      {/* A border of townhouse roofs leaves the dice and auction readout free. */}
      <g pointerEvents="none" aria-hidden="true" stroke="#74533a" strokeWidth="1.8" strokeLinejoin="round">
        {Array.from({ length: 10 }, (_,i) => (
          <g key={i} transform={`translate(${111 + i * 48},${561 + (i % 3) * 4})`}>
            <path d="M0 10H45V38H0Z" fill={["#f6d399","#d18e68","#9ab6a3"][i%3]} />
            <path d={i%2 ? "M-1 11L7 1H39L46 11Z" : "M-1 11L22-1L46 11Z"} fill={i%2 ? "#8e5041" : "#445553"} />
            <path d="M7 17h6v7H7zM31 17h6v7h-6zM19 38V23h7v15" fill="#ffefc9" />
            <path d="M4 30H14M29 30H39" stroke="#975e47" />
          </g>
        ))}
        <path d="M101 597H599" strokeWidth="5" stroke="#a38561"/>
        {[130,570].map(x => <g key={x} transform={`translate(${x} 0)`}>
          <path d="M0 131V530" stroke="#bd986c" strokeWidth="3" />
          {[159,221,283,345,407,469,531].map(y => <g key={y}>
            <ellipse cx="4" cy={y+6} rx="18" ry="22" fill="#614519" opacity=".15" stroke="none" />
            <ellipse cx="0" cy={y} rx="15" ry="22" fill="#729469" />
            <path d={`M-8 ${y+3}q-4-11 6-17`} fill="none" stroke="#c1cd8c" strokeWidth="4" strokeLinecap="round"/>
          </g>)}
        </g>)}
      </g>

      {/* Center Emblem, Round/Target Readout, Live Dice & Status */}
      <g pointerEvents="none">
        <rect
          x="212"
          y="138"
          width="276"
          height="54"
          rx="16"
          fill="#3B2B26"
          filter="url(#gpSoftShadow)"
        />
        <text
          x="350"
          y="163"
          textAnchor="middle"
          fontSize="18"
          fontWeight="900"
          letterSpacing="1.4"
          fill="#FEF4DC"
        >
          RENT KING
        </text>
        <text
          x="350"
          y="181"
          textAnchor="middle"
          fontSize="10.5"
          fontWeight="700"
          letterSpacing="0.8"
          fill="#EBB354"
        >
          ROUND {publicState.round}/{publicState.config.maxRounds} · GOAL $
          {publicState.config.targetNetWorth.toLocaleString()}
        </text>

        {/* Active Phase Pill */}
        <rect
          x="196"
          y="214"
          width="308"
          height="34"
          rx="17"
          fill={
            publicState.phase === "AUCTION"
              ? "#FEF4DC"
              : publicState.phase === "DEBT_SETTLEMENT"
                ? "#FBEAE5"
                : "#E6F2EA"
          }
          stroke={
            publicState.phase === "AUCTION"
              ? "#D48E24"
              : publicState.phase === "DEBT_SETTLEMENT"
                ? "#B55335"
                : "#337355"
          }
          strokeWidth="2"
        />
        <text
          x="350"
          y="236"
          textAnchor="middle"
          fontSize="13"
          fontWeight="900"
          fill="#3B2B26"
        >
          {phaseBanner}
        </text>

        {/* Illustrated 2d6 Dice */}
        {publicState.lastDice ? (
          <g>
            <DieFace x={320} y={306} value={publicState.lastDice[0]} />
            <DieFace x={380} y={306} value={publicState.lastDice[1]} />
            <text
              x="350"
              y="347"
              textAnchor="middle"
              fontSize="12"
              fontWeight="900"
              fill={
                publicState.lastDice[0] === publicState.lastDice[1]
                  ? "#985917"
                  : "#665047"
              }
            >
              Total {publicState.lastDice[0] + publicState.lastDice[1]}
              {publicState.lastDice[0] === publicState.lastDice[1] ? " · DOUBLES!" : ""}
            </text>
          </g>
        ) : (
          <g>
            <DieFace x={320} y={306} value={5} />
            <DieFace x={380} y={306} value={2} />
            <text
              x="350"
              y="347"
              textAnchor="middle"
              fontSize="11.5"
              fontWeight="800"
              fill="#755E51"
            >
              Roll 2d6 to begin!
            </text>
          </g>
        )}

        {/* Recent Auction Result or Last Chronicle Line */}
        {publicState.lastAuctionReveal && (
          <g>
            <rect
              x="166"
              y="372"
              width="368"
              height="48"
              rx="12"
              fill="#FFFDF8"
              stroke="#E4D1B5"
              strokeWidth="1.6"
            />
            <text
              x="350"
              y="392"
              textAnchor="middle"
              fontSize="10.5"
              fontWeight="900"
              fill="#985917"
            >
              LAST AUCTION · {publicState.lastAuctionReveal.tileName.toUpperCase()}
            </text>
            <text
              x="350"
              y="409"
              textAnchor="middle"
              fontSize="11.5"
              fontWeight="800"
              fill="#3B2B26"
            >
              {publicState.lastAuctionReveal.winnerName
                ? `${publicState.lastAuctionReveal.winnerName} won for $${publicState.lastAuctionReveal.winningBid}`
                : "No bids placed — returned to Bank"}
            </text>
          </g>
        )}

        {/* Compact Courtyard Legend */}
        <g transform="translate(172, 444)">
          <rect
            x="0"
            y="0"
            width="356"
            height="112"
            rx="14"
            fill="rgba(255,253,247,0.82)"
            stroke="#E4D1B5"
            strokeWidth="1.6"
          />
          <text x="178" y="21" textAnchor="middle" fontSize="10.5" fontWeight="900" fill="#665047">
            SUNLIT BOULEVARD HIGHLIGHTS
          </text>
          <text x="18" y="42" fontSize="10.5" fontWeight="700" fill="#3B2B26">
            • Pass Start +$200 · Land directly on Start +$300
          </text>
          <text x="18" y="60" fontSize="10.5" fontWeight="700" fill="#3B2B26">
            • Market Plaza grants +$100 to lowest Net Worth
          </text>
          <text x="18" y="78" fontSize="10.5" fontWeight="700" fill="#3B2B26">
            • Decline a deed → fast simultaneous Sealed Auction
          </text>
          <text x="18" y="96" fontSize="10.5" fontWeight="700" fill="#3B2B26">
            • Tap any tile to inspect rent, Shops &amp; Grand Hotel
          </text>
        </g>
      </g>

      {/* 24 Perimeter Board Tiles */}
      {PROMENADE_TILES.map((tile) => {
        const { x, y } = getTileOrigin(tile);
        const st = publicState.tiles[tile.id];
        const owner = st?.ownerId ? playerById.get(st.ownerId) : null;
        const ownerColor = owner ? getPlayerColorMeta(owner.seatIndex).hex : null;
        const districtMeta = tile.district ? DISTRICT_META[tile.district] : null;
        const isSelected = selectedTileId === tile.id;
        const isLanding = publicState.landingTileId === tile.id;
        const isAuctionTile = publicState.auction?.tileId === tile.id;
        const isBuildable = buildableTileIds.has(tile.id);

        const baseFill =
          tile.kind === "start"
            ? "#FEF6DE"
            : tile.kind === "plaza"
              ? "#EAF6EE"
              : tile.kind === "go_to_jail"
                ? "#FDECE7"
                : tile.kind === "jail"
                  ? "#FAF1E4"
                  : districtMeta
                    ? "#FFFDF8"
                    : "#FAF4EA";

        // District color strip rectangle on the inner-facing side of the tile
        const bandRect =
          districtMeta && tile.side === "bottom"
            ? { x: x + 2, y: y + 2, w: CELL - 4, h: 20 }
            : districtMeta && tile.side === "top"
              ? { x: x + 2, y: y + CELL - 22, w: CELL - 4, h: 20 }
              : districtMeta && tile.side === "left"
                ? { x: x + CELL - 22, y: y + 2, w: 20, h: CELL - 4 }
                : districtMeta && tile.side === "right"
                  ? { x: x + 2, y: y + 2, w: 20, h: CELL - 4 }
                  : null;

        // Text center offset away from district band
        let textCx = x + 50;
        let nameY = y + 48;
        let priceY = y + 84;
        if (tile.side === "bottom" && districtMeta) {
          nameY = y + 44;
          priceY = y + 86;
        } else if (tile.side === "top" && districtMeta) {
          nameY = y + 26;
          priceY = y + 66;
        } else if (tile.side === "left" && districtMeta) {
          textCx = x + 39;
          nameY = y + 36;
          priceY = y + 82;
        } else if (tile.side === "right" && districtMeta) {
          textCx = x + 61;
          nameY = y + 36;
          priceY = y + 82;
        } else if (tile.side !== "corner") {
          nameY = y + 24;
          priceY = y + 86;
        }

        const splitName = tile.shortName.split(" ");
        const line1 = splitName[0] ?? tile.shortName;
        const line2 = splitName.slice(1).join(" ");

        return (
          <g
            key={tile.id}
            role="button"
            tabIndex={0}
            aria-label={`${tile.name}${tile.price ? ` ($${tile.price})` : ""}${owner ? `, owned by ${owner.displayName}` : ""}`}
            onClick={() => onSelectTile(tile.id)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelectTile(tile.id);
              }
            }}
            className="cursor-pointer outline-none"
          >
            {/* Tile Base */}
            <rect
              x={x + 1.5}
              y={y + 1.5}
              width={CELL - 3}
              height={CELL - 3}
              rx="6"
              fill={baseFill}
              stroke={
                isSelected
                  ? "#D48E24"
                  : isAuctionTile
                    ? "#B55335"
                    : ownerColor ?? "#B89B74"
              }
              strokeWidth={isSelected ? 4 : isAuctionTile ? 3.5 : ownerColor ? 3.2 : 1.6}
            />

            {/* Mortgaged Hatch Overlay */}
            {st?.mortgaged && (
              <rect
                x={x + 3}
                y={y + 3}
                width={CELL - 6}
                height={CELL - 6}
                rx="5"
                fill="url(#gpMortHatch)"
                pointerEvents="none"
              />
            )}

            {/* Owner Corner Ribbon */}
            {ownerColor && (
              <path
                d={
                  tile.side === "right"
                    ? `M${x + CELL - 3} ${y + 3}L${x + CELL - 21} ${y + 3}L${x + CELL - 3} ${y + 21}Z`
                    : `M${x + 3} ${y + 3}L${x + 21} ${y + 3}L${x + 3} ${y + 21}Z`
                }
                fill={ownerColor}
                opacity="0.92"
                pointerEvents="none"
              />
            )}

            {/* District Color Band */}
            {bandRect && districtMeta && (
              <rect
                x={bandRect.x}
                y={bandRect.y}
                width={bandRect.w}
                height={bandRect.h}
                rx="4"
                fill={districtMeta.color}
                pointerEvents="none"
              />
            )}

            {/* Shops & Grand Hotel Pips */}
            {st && st.shops > 0 && <ShopIndicators tile={tile} shops={st.shops} />}

            {/* Corner Art or Non-Property Icon */}
            {tile.side === "corner" ? (
              <>
                <text
                  x={x + 50}
                  y={tile.kind === "jail" ? y + 18 : y + 20}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="900"
                  fill="#3B2B26"
                  pointerEvents="none"
                >
                  {tile.kind === "jail" ? "" : tile.shortName}
                </text>
                <SpecialTileGlyph tile={tile} cx={x + 50} cy={y + 56} />
              </>
            ) : (
              <>
                <text
                  x={textCx}
                  y={nameY}
                  textAnchor="middle"
                  fontSize="10.2"
                  fontWeight="900"
                  fill="#3B2B26"
                  pointerEvents="none"
                >
                  {line1}
                </text>
                {line2 && (
                  <text
                    x={textCx}
                    y={nameY + 12}
                    textAnchor="middle"
                    fontSize="9.6"
                    fontWeight="800"
                    fill="#665047"
                    pointerEvents="none"
                  >
                    {line2}
                  </text>
                )}

                {!districtMeta && (
                  <SpecialTileGlyph tile={tile} cx={x + 50} cy={y + 56} />
                )}

                {/* Price or Mortgaged Pill */}
                {tile.price && (
                  <g pointerEvents="none">
                    {st?.mortgaged ? (
                      <text
                        x={textCx}
                        y={priceY}
                        textAnchor="middle"
                        fontSize="9"
                        fontWeight="900"
                        fill="#A85237"
                      >
                        MORTGAGED
                      </text>
                    ) : (
                      <text
                        x={textCx}
                        y={priceY}
                        textAnchor="middle"
                        fontSize="10.8"
                        fontWeight="900"
                        fill={ownerColor ?? "#665047"}
                      >
                        ${tile.price}
                      </text>
                    )}
                  </g>
                )}
              </>
            )}

            {/* Buildable "+" Hint Badge */}
            {isBuildable && (
              <g
                transform={`translate(${x + CELL - 13}, ${y + CELL - 13})`}
                pointerEvents="none"
              >
                <circle r="8.5" fill="#337355" stroke="#FFFDF8" strokeWidth="1.6" />
                <text
                  y="3.5"
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="900"
                  fill="#FFFFFF"
                >
                  +
                </text>
              </g>
            )}

            {/* Subtle Glow Ring for Current Landing / Active Auction Tile */}
            {(isLanding || isAuctionTile) && (
              <rect
                x={x + 3}
                y={y + 3}
                width={CELL - 6}
                height={CELL - 6}
                rx="5"
                fill="none"
                stroke={isAuctionTile ? "#D9594C" : "#EBB354"}
                strokeWidth="2.8"
                strokeDasharray="6 4"
                pointerEvents="none"
              />
            )}
          </g>
        );
      })}

      {/* Animated Player Tokens Layer */}
      {publicState.players.map((p) => {
        if (p.bankrupt) return null;
        const tile = PROMENADE_TILES[p.position]!;
        const bucketKey =
          p.position === 6 ? `6_${p.inJail ? "jail" : "visit"}` : `${p.position}`;
        const bucket = playersByBucket.get(bucketKey) ?? [p];
        const slotIdx = Math.max(
          0,
          bucket.findIndex((x) => x.userId === p.userId)
        );
        const pos = getTokenPosition(tile, slotIdx, bucket.length, p.inJail);
        const colorHex = getPlayerColorMeta(p.seatIndex).hex;
        const isActive = p.userId === publicState.activePlayerId;
        const isMe = p.userId === myUserId;

        return (
          <g
            key={p.userId}
            style={{
              transform: `translate(${pos.x}px, ${pos.y}px)`,
              transition: "transform 420ms cubic-bezier(0.22, 1, 0.36, 1)",
            }}
            pointerEvents="none"
          >
            {isActive && (
              <circle
                cx="0"
                cy="0"
                r="17"
                fill="none"
                stroke="#EBB354"
                strokeWidth="3"
                opacity="0.9"
                className="animate-pulse"
              />
            )}
            <circle
              cx="0"
              cy="0"
              r={isActive ? 13 : 11.5}
              fill={colorHex}
              stroke={isMe ? "#FEF08A" : "#FFFDF8"}
              strokeWidth={isMe ? 2.8 : 2.2}
              filter="url(#gpSoftShadow)"
            />
            <text
              y="3.6"
              textAnchor="middle"
              fontSize={isActive ? "9.5" : "8.5"}
              fontWeight="900"
              fill="#FFFFFF"
            >
              {shortInitials(p.displayName)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
