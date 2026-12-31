import { memo } from "react";
import type { AchievementTier } from "@tablefolk/shared";
import { RoleGlyph } from "./NightTrialArt";
import { renderIconArt, type GameIconName } from "./GameIcons";

// Reuse the actual pieces from each game's box and board on the enamel centres.
const pieces: Record<string, GameIconName> = {
  cafe_first_match: "cafe-cup",
  cafe_first_win: "trophy",
  cafe_regular_10: "window-nook",
  cafe_veteran_50: "hv-crest",
  cafe_hot_streak: "srush-fire",
  cafe_grand_tour: "sg-crown",
  tt_win: "vault-treasure",
  hv_win: "hv-town",
  hv_grand_architect: "hv-wall",
  vm_win: "game-masque",
  vm_master_bluffer: "vm-trickster",
  sg_win: "sg-emerald",
  sg_royal_patron: "sg-patron",
  hr_win: "hr-harbor",
  hr_trade_baron: "tool-compass",
  ds_win: "ds-civic",
  ds_full_wonder: "ds-wonder",
  lw_win: "tool-lantern",
  lw_perfect_sweep: "lw-nightblade",
  gp_win: "gp-hotel",
  gp_rent_empire: "gp-auction",
  gd_win: "gd-dealbreaker",
  gd_vault_mogul: "gd-bank",
  cf_win: "cf-stack",
  cf_big_finish: "cf-wild",
  sr_play: "sr-brush",
  sr_crowd_favorite: "sr-album",
  bp_win: "bp-dish",
  sk_win: "srush-skillet",
  ch_eagle_eye: "lw-spyglass",
  nt_win: "game-night",
};

function centre(id: string) {
  switch (id) {
    case "nt_master_sleuth":
      return <g transform="scale(.73)"><RoleGlyph role="tracker" /></g>;
    case "tt_clutch_vault":
      return <g stroke="#603b20" strokeWidth="1.8">
        <path d="m3 25 18-18 4 4-18 18q-5 1-4-4Z" fill="#c4773c"/>
        <path d="M6 5q7 0 13 7l2 4q6 3 8 11C32 13 18 0 6 5Z" fill="#f6b227"/>
        <path d="M14 6q9 2 12 11" stroke="#fff7a6" strokeWidth="2"/>
        <path d="m15 12 5-5 5 5-5 5Z" fill="#ffdb59"/>
        <path d="m7 11 1 3 3 1-3 1-1 3-1-3-3-1 3-1Z" fill="#ffdf53" strokeWidth="1"/>
      </g>;
    case "cafe_unstoppable":
      return <g stroke="#65371d" strokeWidth="1.8">
        <path fill="#ffbe39" d="M17 2 5 18h9l-2 12 15-18h-9l3-10Z" />
        <path d="m15 8-5 7h5" stroke="#fff3af" />
      </g>;
    case "cafe_sampler_5":
      return <g transform="rotate(-14 16 16)" fill="#70362a">
        <rect x="5" y="6" width="23" height="23" rx="5" fill="#c46847" stroke="#4a3024" strokeWidth="1.8"/>
        <rect x="4" y="3" width="22" height="22" rx="5" fill="#fff9e5" stroke="#4a3024" strokeWidth="1.8"/>
        <circle cx="9" cy="8" r="2"/><circle cx="21" cy="8" r="2"/><circle cx="15" cy="14" r="2"/>
        <circle cx="9" cy="20" r="2"/><circle cx="21" cy="20" r="2"/>
      </g>;
    case "bp_three_stars":
      return <g>
        <path d="M4 26h24M6 23a10 10 0 0 1 20 0Z" fill="#c2d9dd" stroke="#473228" strokeWidth="1.8" />
        <path d="M10 20q1-3 4-4" stroke="#fff" strokeWidth="2"/>
        {[5,16,27].map(x => <path key={x} transform={`translate(${x} ${x === 16 ? 6 : 10})`}
          d="m0-5 1.6 3.2 3.6.6-2.6 2.5.6 3.6L0 3.2l-3.2 1.7.6-3.6-2.6-2.5 3.6-.6Z"
          fill="#ffc942" stroke="#673915" strokeWidth="1.3"/>)}
      </g>;
    case "sk_three_stars":
      return <g stroke="#493226" strokeWidth="1.8">
        <path d="M7 25v-8A6 6 0 0 1 10 5a7 7 0 0 1 12 0 6 6 0 0 1 3 12v8Z" fill="#fffdf5"/>
        <path d="M12 14v5m8-5v5" stroke="#bdac93"/>
        <rect x="6" y="21" width="20" height="6" rx="1.5" fill="#c96849"/>
      </g>;
    case "ch_win":
      return <g stroke="#382c27" strokeWidth="1.7">
        <path d="M8 12 11 4l6 2 6-1 2 8Z" fill="#9a623f"/>
        <path d="M7 12h18" stroke="#402f2c" strokeWidth="3"/>
        <path d="M2 15q13-5 28 0l-4 2H6Z" fill="#e3b371"/>
        <path d="M3 20q6-2 11 0c-1 10-10 9-11 0Zm15 0q5-2 11 0c-1 9-10 10-11 0ZM14 21h4" fill="#264e57"/>
        <path d="m6 23 2-2m13 2 2-2" stroke="#c7f5e2"/>
      </g>;
    default:
      return renderIconArt(pieces[id] ?? "star-gold");
  }
}

const metals = {
  bronze:   { edge: "#794327", face: "#dc925a", light: "#ffe0aa", ribbon: "#a34329" },
  silver:   { edge: "#426078", face: "#98b5cb", light: "#f1fcff", ribbon: "#315f85" },
  gold:     { edge: "#825020", face: "#efad37", light: "#fff2a7", ribbon: "#236552" },
  platinum: { edge: "#614683", face: "#b599d9", light: "#fcf4ff", ribbon: "#734998" },
};

export const AchievementMedal = memo(function AchievementMedal({
  id, tier, locked = false,
}: { id: string; tier: AchievementTier; locked?: boolean }) {
  const metal = locked
    ? { edge: "#88796b", face: "#c8bfae", light: "#fffaf0", ribbon: "#998d7f" }
    : metals[tier];
  return (
    <svg className="achievement-medal" data-medal={id} viewBox="0 0 72 82" fill="none"
      strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      <path d="M19 45 9 77l13-5 7 8 7-28 7 28 7-8 13 5-10-32Z" fill={metal.ribbon} stroke={metal.edge} strokeWidth="2" />
      <path d="M16 69 22 53m34 16-6-16" stroke={metal.light} strokeWidth="2" opacity=".72"/>
      <circle cx="36" cy="36" r="31" fill={metal.edge}/>
      <circle cx="36" cy="33" r="30" fill={metal.face} stroke={metal.edge} strokeWidth="2"/>
      <path d="M9 33A27 27 0 0 1 54 13" stroke={metal.light} strokeWidth="3"/>
      <path d="M63 34A27 27 0 0 1 24 57" stroke={metal.edge} opacity=".42" strokeWidth="2"/>
      <circle cx="36" cy="33" r="23.4" stroke={metal.edge} strokeWidth="1.6" fill={locked ? "#f1ede4" : "#fffae9"}/>
      <g transform="translate(14 11) scale(1.375)" className={locked ? "medal-muted" : undefined}>{centre(id)}</g>
      <path d="m36 55 3 4-3 4-3-4Z" fill={metal.light} stroke={metal.edge} strokeWidth="1"/>
      {locked ? (
        <g stroke="#635649" strokeWidth="2.6">
          <rect x="47" y="52" width="20" height="17" rx="4" fill="#fffaf0"/>
          <path d="M51 52v-3a6 6 0 0 1 12 0v3M57 59v4"/>
        </g>
      ) : (
        <path d="M58 1q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9Z" fill="#fff6ad" stroke={metal.edge} strokeWidth="1.4"/>
      )}
    </svg>
  );
});

/** A brass two-handled cup on the wooden plinth above the collection. */
export function TrophyCup() {
  return (
    <svg viewBox="0 0 108 86" fill="none" aria-hidden="true" className="trophy-cup" strokeLinejoin="round">
      <ellipse cx="54" cy="77" rx="45" ry="5" fill="#132b24" opacity=".6"/>
      <g fill="#87ad84">
        {[false,true].map(flip => <g key={String(flip)} transform={flip ? "translate(108) scale(-1 1)" : ""}>
          <path d="M33 70Q9 56 9 32" stroke="#aac29a" strokeWidth="2"/>
          <path d="M11 45Q1 40 4 28q10 5 7 17Zm5 10Q4 54 2 43q10 1 14 12Zm11 11Q12 68 9 58q10-2 18 8Zm-9-11q-5-10 1-16 5 8-1 16Zm10 9q-8-6-4-15 6 3 4 15Z"/>
        </g>)}
      </g>
      <g stroke="#452e21" strokeWidth="2.4">
        <path d="M36 17H20q-2 21 20 24m32-24h16q2 21-20 24" stroke="#dea747" strokeWidth="5"/>
        <path d="M49 46v12l-10 7h30l-10-7V46" fill="#cf8931"/>
        <path d="M32 12h44l-2 19c-2 28-38 28-40 0Z" fill="#f1b844"/>
        <path d="M69 14q-2 32-24 32c19 12 29-7 28-32" fill="#c77d28" stroke="none"/>
        <path d="M38 15q0 18 4 21" stroke="#ffed9e" strokeLinecap="round" strokeWidth="4"/>
        <rect x="29" y="8" width="50" height="8" rx="4" fill="#ffdd79"/>
        <path d="m54 21 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z" fill="#fff7c6" stroke="#966021" strokeWidth="1.6"/>
        <rect x="35" y="63" width="38" height="12" rx="3" fill="#9c5b39"/>
        <rect x="30" y="73" width="48" height="5" rx="2" fill="#bb7951"/>
        <rect x="43" y="66" width="22" height="5" rx="1.5" fill="#ffcd68" stroke="none"/>
      </g>
      <path d="m13 8 2 6 6 2-6 2-2 6-2-6-6-2 6-2Zm76 30 2 4 4 2-4 1-2 5-1-5-5-1 5-2Z" fill="#ffe394"/>
    </svg>
  );
}
