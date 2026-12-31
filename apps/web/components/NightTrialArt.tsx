import { memo, useId } from "react";
import { NIGHT_TRIAL_ROLES, type NightTrialRoleId } from "@tablefolk/game-night-trial";

// The same twelve insignia appear on private cards, deck lists, tutorials and public reveals.
const badges = {
  inspector: (
    <>
      <path d="m26 26 11 11" strokeWidth="7" />
      <path d="m27 27 10 10" stroke="#c98045" strokeWidth="3.5" />
      <circle cx="19" cy="19" r="12" fill="#efb05d" />
      <circle cx="19" cy="19" r="8.5" fill="#93dadd" />
      <path d="M14 18q1-4 5-4" stroke="white" strokeWidth="2.7" />
    </>
  ),
  tracker: (
    <>
      <path fill="#b87550" d="M7 9q8 1 15 5 9-6 15-5l-2 10q5 15-13 20Q4 35 9 19Z" />
      {[15, 29].map((x) => (
        <g key={x}>
          <circle cx={x} cy="22" r="8" fill="#ffe5ab" />
          <circle cx={x} cy="22" r="3" fill="#172139" />
        </g>
      ))}
      <path d="m19 27 3 5 3-5" fill="#ffb248" />
    </>
  ),
  healer: (
    <>
      <path fill="#fff4d9" d="M16 6h12v6H16z" />
      <path d="M14 12h16M17 13v5C3 24 10 38 15 38h14c5 0 12-14-2-20v-5" fill="#b5ebdc" />
      <path d="M12 26q4-4 10-1t10-1q3 8-4 12H16q-5-3-4-10" fill="#dd595a" stroke="none" />
      <path d="M22 24v9m-4.5-4.5h9" strokeWidth="3" stroke="#fff4d9" />
    </>
  ),
  bodyguard: (
    <>
      <path d="M6 12 22 5l16 7q0 21-16 27Q6 33 6 12Z" fill="#f4c777" />
      <path d="m11 15 11-5 11 5q0 13-11 18-11-5-11-18Z" fill="#447e9c" />
      <path d="m16 21 4 4 8-8" stroke="#ffefbf" strokeWidth="3" />
    </>
  ),
  warden: (
    <>
      <path d="m16 24 16-16 5 5-4 4-2-2-4 4 2 2-4 4-3-2-3 4a9.5 9.5 0 1 1-3-3Z" fill="#f1bd55" />
      <circle cx="13.5" cy="31" r="3.5" fill="#403450" />
      <path d="m8 11 1-5 2 5 5 1-5 2-2 5-1-5-5-2Z" fill="#ffefd0" stroke="none" />
    </>
  ),
  distractor: (
    <>
      <path d="M10 20a12 12 0 1 1 24 0l4 10H6Z" fill="#faba5c" />
      <circle cx="22" cy="34" r="4" fill="#f9d787" />
      <path d="M6 30h32M22 5v3M4 18v-5m36 5v-5" />
      <path d="M15 19q0-5 5-6" stroke="#fff0ba" strokeWidth="3" />
    </>
  ),
  mayor: (
    <>
      <path d="m6 11 9 9 7-13 7 13 9-9-4 21H10Z" fill="#f8c15e" />
      <path d="M10 29h24v6H10Z" fill="#ffd787" />
      <path d="m22 18 4 5-4 5-4-5Z" fill="#52bda0" />
    </>
  ),
  boss: (
    <>
      <path d="M10 7q12-4 24 0l-3 22H13Z" fill="#443650" />
      <path d="m12 22 20-1-1 8H13Z" fill="#d65766" />
      <ellipse cx="22" cy="31" rx="18" ry="5" fill="#554964" />
      <path d="M16 11v8" stroke="#877e99" strokeWidth="3" />
    </>
  ),
  enforcer: (
    <>
      <path d="m5 20 5-8h6m23 8-5-8h-6" stroke="#f7c477" strokeWidth="3" />
      <path d="M4 18h15q3 16-8 13-7-2-7-13Zm21 0h15q0 13-8 13-9 0-7-13ZM19 21q3-2 6 0" fill="#273249" />
      <path d="m9 24 3-3m18 3 3-3" stroke="#b4dbff" />
    </>
  ),
  framer: (
    <>
      <path d="M4 11q9-2 18 4 10-6 18-4-1 25-18 16Q5 36 4 11Z" fill="#c84d62" />
      <path d="M9 18q7 0 9 5-7 3-9-5Zm26 0q-7 0-9 5 7 3 9-5Z" fill="#ffebbb" />
      <path d="m22 15 3 4-3 4-3-4Z" fill="#f8c15e" />
    </>
  ),
  trickster: (
    <>
      <path d="M10 9h23v29H10Z" transform="rotate(16 22 22)" fill="#ab4264" />
      <g transform="rotate(-12 22 22)">
        <rect x="9" y="5" width="23" height="32" rx="3" fill="#ffefd6" />
        <path d="m20 12 7 9-7 9-7-9Z" fill="#d75155" />
        <path d="M13 10h1m13 22h1" />
      </g>
    </>
  ),
  lone_wolf: (
    <>
      <path d="M6 5 17 13h10L38 5l-3 16 3 6-16 12L6 27l3-6Z" fill="#798ba6" />
      <path d="m9 25 9 1 4 6 4-6 9-1-13 13Z" fill="#f6e9cf" />
      <path d="m12 20 5 2m15-2-5 2M20 32h4l-2 2Z" />
    </>
  ),
} satisfies Record<NightTrialRoleId, React.ReactNode>;

export function isTrialRole(icon: string): icon is NightTrialRoleId {
  return Object.prototype.hasOwnProperty.call(badges, icon);
}

export function RoleGlyph({ role }: { role: NightTrialRoleId }) {
  return (
    <g stroke="#201b2c" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {badges[role]}
    </g>
  );
}

export function RoleSeal({ role }: { role: NightTrialRoleId }) {
  const faction = NIGHT_TRIAL_ROLES[role].faction;
  const tint = { town: "#8cdeca", syndicate: "#ff9d96", neutral: "#f6c478" }[faction];
  return (
    <svg className="nt-seal" data-seal={role} aria-hidden="true" viewBox="0 0 52 52" fill="none">
      <circle cx="26" cy="26" r="25" fill="#181d32" stroke={tint} strokeWidth="1.5" />
      <circle cx="26" cy="26" r="22" fill={tint} opacity=".23" />
      <g transform="translate(4 4)">
        <RoleGlyph role={role} />
      </g>
    </svg>
  );
}

export function deckRole(label: string) {
  return Object.values(NIGHT_TRIAL_ROLES).find((r) => label.endsWith(r.name));
}

export const SquareSky = memo(function SquareSky({ night }: { night: boolean }) {
  const id = useId();
  const light = night ? "#ffd385" : "#ffedb1";
  return (
    <svg
      className="nt-sky"
      aria-hidden="true"
      preserveAspectRatio="xMaxYMax meet"
      viewBox="0 0 390 142"
      fill="none"
    >
      <defs>
        <radialGradient id={id}>
          <stop stopColor={light} stopOpacity=".54" />
          <stop offset="1" stopColor="#ffb258" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="230" cy="51" r="74" fill={`url(#${id})`} />
      {night ? (
        <>
          <path fill="#ffe4a3" d="M238 17a28 28 0 1 0 16 46q-39 1-16-46Z" />
          {[
            [74, 47],
            [146, 25],
            [172, 63],
            [268, 26],
            [294, 42],
            [364, 33],
            [113, 74],
            [49, 79],
          ].map(([x, y], i) => (
            <path
              key={x}
              className="nt-star"
              style={{ animationDelay: -i * 0.66 + "s" }}
              transform={`translate(${x} ${y})`}
              d="M0-5 1-1 5 0 1 1 0 5-1 1-5 0-1-1Z"
              fill="#fff7cd"
            />
          ))}
        </>
      ) : (
        <>
          <circle cx="230" cy="50" r="28" fill="#ffedac" />
          <path
            d="M50 54h58q-8-13-22-8-18-17-36 8Zm176-3h68q-7-16-24-10-17-12-44 10Z"
            fill="#ffe5bc"
            opacity=".62"
          />
          <path d="M128 33q6-3 10 4 4-9 10-8m4 15q5-3 9 2 2-6 7-5" stroke="#5b4b61" strokeWidth="2" />
        </>
      )}
      <path d="m0 142 80-50 49 12 53-28 39 12 74-30 39 25 56-26v85Z" fill={night ? "#353955" : "#ab7270"} />
      <g stroke="#172037" strokeWidth="2.6" strokeLinejoin="round">
        <path d="M292 133V59h43v74" fill="#856052" />
        <path d="m286 60 17-22 10-27 11 27 17 22Z" fill="#2b3856" />
        <path d="M313 13V3m-26 94h53M286 64h54" strokeLinecap="round" />
        <circle cx="313" cy="78" r="12" fill={light} />
        <path d="m313 70v8l5 3" />
        {[
          [41, 125, 0],
          [99, 111, 1],
          [155, 118, 2],
          [210, 98, 3],
          [264, 120, 0],
          [338, 111, 2],
          [388, 88, 1],
        ].map(([x, y, i]) => (
          <g key={x} transform={`translate(${x} ${y})`}>
            <path d="M-24 44v-49L0-29 24-5v49" fill={["#72525a", "#946452", "#4f6071", "#b87951"][i]} />
            <path d="M11-15v-14h8v19M-30-4 0-35 30-4l-4 4L0-26-26 0Z" fill={i % 2 ? "#764455" : "#29405d"} />
            <path d="M-24 1h48M-22 2l22 27L22 2M0-21V1" />
            <path d="M-16 23V10h9v13Zm23 0V10h9v13Z" fill={i === 0 ? "#31384f" : light} />
          </g>
        ))}
        <path d="M0 142Q110 125 209 138t181-8v19H0Z" fill="#151c32" />
        <path d="M124 142V72h20v9m-24-9h10m-6-9v9" strokeWidth="5" strokeLinecap="round" />
        <path d="M137 86h14l-2 16h-10Z" fill={light} />
        <path d="m135 86 9-7 9 7Z" fill="#b67c4c" />
      </g>
      <circle className="nt-glow" cx="144" cy="95" r="34" fill={`url(#${id})`} />
    </svg>
  );
});

// Center the secret cards independently of the skyline so the same lid works
// on a square table thumbnail and the much wider wardrobe shelf.
export function NightTrialCover() {
  const cards = [
    { role: "inspector", x: 45, y: 42, angle: -23, paper: "#42737b" },
    { role: "trickster", x: 127, y: 39, angle: 23, paper: "#b86b44" },
    { role: "framer", x: 86, y: 24, angle: -4, paper: "#833750" },
  ] as const;
  return (
    <span className="game-cover nt-cover" data-cover="night-trial" aria-hidden="true">
      <SquareSky night />
      <svg className="nt-cards" viewBox="0 0 172 144" fill="none">
        <ellipse cx="86" cy="125" rx="66" ry="10" fill="#171322" opacity=".5" />
        {cards.map(({ role, x, y, angle, paper }) => (
          <g key={role} transform={`translate(${x} ${y}) rotate(${angle} 0 45)`}>
            <rect
              x="-33"
              y="3"
              width="66"
              height="91"
              rx="8"
              fill="#19112d"
              stroke="#17142c"
              strokeWidth="4"
            />
            <rect
              x="-33"
              y="0"
              width="66"
              height="91"
              rx="8"
              fill="#ffe9b9"
              stroke="#312138"
              strokeWidth="2"
            />
            <rect x="-28" y="5" width="56" height="81" rx="5" fill={paper} />
            <path d="M-19 20h12m14 0h12m-38 51h12m14 0h12" stroke="#ffcc80" strokeWidth="1.5" />
            <path d="M0 10l2 6 5 1-5 2-2 6-2-6-5-2 5-1ZM0 66l2 6 5 2-5 1-2 6-2-6-5-1 5-2Z" fill="#ffe1a2" />
            <circle cy="45.5" r="21" fill="#1d243c" stroke="#ffc980" strokeWidth="1.5" />
            <g transform="translate(-22 23.5)">
              <RoleGlyph role={role} />
            </g>
          </g>
        ))}
      </svg>
    </span>
  );
}
