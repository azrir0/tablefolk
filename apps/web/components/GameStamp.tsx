import { GAME_STAMPS } from "@tablefolk/shared";

export function GameStamp({ slug }: { slug: string }) {
  const stamp = GAME_STAMPS[slug];
  if (!stamp) return null;
  return (
    <svg viewBox="0 0 32 32" className="game-stamp" aria-hidden="true" fill="none">
      <rect x="1" y="1" width="30" height="30" rx="8" fill={stamp.ink} stroke="#f9dfad" strokeWidth="1.3" />
      <g transform="translate(4 4)">
        <path d={stamp.solid} fill="#fff5d8" fillRule="evenodd" />
        <path d={stamp.detail} stroke={slug === "sunstone-guild" ? stamp.ink : "#efb75f"}
          strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}
