/** Small, non-interactive prints. Effects, costs and names stay as selectable text. */
const buildings: Record<string, string> = {
  civic: "M37 30V26H40V15H37L53 5L69 15H66V26H69V30ZM44 16V26H48V16ZM52 16V26H55V16ZM59 16V26H62V16Z",
  military: "M30 30V10H34V14H38V10H42V17H49V5H53V9H57V5H61V17H68V10H72V14H76V10H80V30H60V25C60 18 50 18 50 25V30Z",
  commerce: "M25 27Q51 32 76 26L84 20H27L20 18ZM36 18L53 2V18ZM57 5Q68 8 75 18H57Z",
  science: "M36 30V23H40V19H39C39 5 60 1 66 16L70 19H65V23H69V30ZM44 17H57L66 4H62L54 14H44Z",
  guild: "M30 30V20H35V12L45 4L55 12V17L67 9L80 18V30ZM42 15V21H47V15ZM64 21V30H71V21Z",
  craft: "M31 30V18L44 12V19L57 12V17L64 15L65 3H72L74 30ZM38 23V26H43V23ZM50 23V26H55V23Z",
  raw: "M21 30L42 6L52 17L65 2L88 30ZM35 18L42 14L48 18L42 10ZM56 16L66 10L75 17L65 6Z",
};

export function WonderPrint({ category }: { category: string }) {
  return (
    <svg className="print-strip" aria-hidden="true" viewBox="0 0 110 32" preserveAspectRatio="xMidYMax slice">
      <path fill="#f7e6c6" d="M0 0H110V32H0Z" />
      <circle fill="#e9ae58" cx="80" cy="13" r="10" />
      <path fill="#c19379" d="M0 22L16 9L21 15L29 12L48 24L63 14L85 21L96 14L110 20V32H0Z" />
      <path fill="#906d64" d="M0 20Q37 14 65 27Q92 18 110 22V32H0Z" />
      <path fill="#493549" fillRule="evenodd" d={buildings[category] ?? buildings.raw} />
      <path fill="#365852" d="M0 25L10 27L13 13L16 26L20 19L22 27L53 30L90 26L94 8L97 26L100 16L102 25L110 19V32H0Z" />
      <path fill="none" stroke="#765348" strokeLinecap="round" d="M21 6q3-2 5 1q2-3 5-2M14 9q1-1 3 0q1-2 3-1" />
    </svg>
  );
}

export function DeedPrint({ kind }: { kind: string }) {
  const land = /PROPERTY|WILD|VILLA|BOUTIQUE|RENT/.test(kind);
  return (
    <svg viewBox="0 0 86 22" aria-hidden="true" className="print-strip deed-print">
      {land ? <>
        <path fill="#dbe8db" d="M0 0H86V22H0Z" />
        <path fill="#e6b570" d="M15 21V8H32V21ZM34 21V4H54V21ZM56 22V10H73V22Z" />
        <path fill="#8c4434" d="M11 9L22 2L35 9ZM30 5L34 1H54L58 5ZM54 11L65 4L76 11Z" />
        <path stroke="#603c32" strokeWidth="2.4" d="M19 12v3m5-3v9m4-9v3M39 7v4m5-4v4m5-4v4m-5 3v7m17-8v4m6-4v4" />
        <path fill="#46705c" d="M0 18Q9 6 17 18L43 21L70 19Q78 6 86 15V22H0Z" />
      </> : <>
        <path d="M4 7H30L35 11L30 15H4M82 7H56L51 11L56 15H82M12 11H26M60 11H74" stroke="#ba9760" fill="none" />
        <circle cx="43" cy="11" r="10" fill={kind === "CASH" ? "#357157" : "#974534"} />
        <path fill="#ffd98f" fillRule="evenodd" d={kind === "CASH"
          ? "M43 3L50 11L43 19L36 11ZM43 7L40 11L43 15L46 11Z"
          : "M43 13a5 5 0 1 1 3-3l4 4-2 2-2-2-1 2-2-2ZM41 7a2 2 0 1 0 .1 0Z"} />
      </>}
    </svg>
  );
}

/** Card stock pattern. Orientation and silhouette remain legible without hue. */
export function SuitPrint({ suit }: { suit: string }) {
  const symbols: Record<string,string> = {
    crimson: "M30 2L58 38L30 74L2 38Z",
    cobalt: "M30 9a29 29 0 1 0 .01 0Z",
    emerald: "M30 6L59 62H1Z",
    amber: "M30 4L39 26L60 29L44 45L48 69L30 57L12 69L16 45L0 29L21 26Z",
  };
  if (!symbols[suit]) return null;
  return (
    <svg aria-hidden="true" className="suit-print" viewBox="0 0 60 76">
      <path d={symbols[suit]} fill="#000" fillOpacity=".12" stroke="currentColor" strokeOpacity=".52" strokeWidth="1.2" />
      <path d={symbols[suit]} transform="translate(3 3.8) scale(.9)" stroke="currentColor" strokeOpacity=".36" fill="none" />
    </svg>
  );
}

export function JewelPrint({ tier }: { tier: number }) {
  return (
    <svg viewBox="0 0 56 32" className="jewel-print" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinejoin="round">
        {tier === 3 ? <path d="M4 6L17 13L28 2L39 13L52 6L46 26H10ZM9 21H47M16 13L21 21L28 14L35 21L40 13" />
          : tier === 2 ? <path d="M6 1Q27 39 50 1M11 1Q28 30 45 1M28 12L36 21L28 30L20 21Z" />
          : <path d="M14 10L21 3H35L42 10L28 26ZM14 10H42M21 3L24 10L28 26L32 10L35 3" />}
      </g>
    </svg>
  );
}
