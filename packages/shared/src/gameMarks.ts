/** Compact two-ink stamps. The paths share a 24-unit grid with the table box lids.
 * Detailed card illustrations keep their own larger artwork. */
export type GameStamp = { ink: string; solid: string; detail: string };

export const GAME_STAMPS: Record<string, GameStamp> = {
  "night-trial": {
    ink: "#252c4c",
    solid: "M10 2A10 10 0 0 0 10 22Q13 22 15 20A10 10 0 0 1 10 2ZM14 1L14.9 3.1L17 4L14.9 4.9L14 7L13.1 4.9L11 4L13.1 3.1Z",
    detail: "M12 11L19 6L22 10L15 15ZM17 13L22 20",
  },
  "crowd-hunt": {
    ink: "#264e68",
    solid: "M10.5 4A6.5 6.5 0 1 0 17 10.5A6.5 6.5 0 1 0 10.5 4ZM10.5 7A3.5 3.5 0 1 1 7 10.5A3.5 3.5 0 1 1 10.5 7ZM15.5 14L21.5 20L19.5 22L13.5 16Z",
    detail: "M4 21C4 18 7 17 10 17M10.5 9.2A1.3 1.3 0 1 0 10.5 11.8",
  },
  "skillet-rush": {
    ink: "#a03922",
    solid: "M2 12H17Q16 20 10 20Q3 20 2 12ZM15 13L21 8Q23 8 22 10L17 15Z",
    detail: "M6 10C2 6 9 7 6 3M11 10C7 6 14 6 11 2M15 9Q14 8 16 5",
  },
  "bistro-pass": {
    ink: "#14655b",
    solid: "M3 16A9 9 0 0 1 21 16ZM10 4A2 2 0 1 1 14 4V6H10Z",
    detail: "M2 19H22M5 21H19",
  },
  "sketch-relay": {
    ink: "#693e79",
    solid: "M4 15L14 5L19 10L9 20L2 22ZM16 3L18 1Q20 0 23 5L21 8Z",
    detail: "M13 21Q22 22 21 18T16 17",
  },
  "chroma-flip": {
    ink: "#4b3169",
    solid: "M10 6L22 9L19 22L7 19ZM15 10L11 13L14 17L18 14Z",
    detail: "M5 16L2 4L13 2L14 4",
  },
  "gilded-deeds": {
    ink: "#944526",
    solid: "M10 9A5.7 5.7 0 1 1 15 14L12 17L10 16L9 17L10 19L7 22H2V18ZM13 8A3 3 0 1 0 19 8A3 3 0 1 0 13 8",
    detail: "M4 20L10 14",
  },
  "grand-promenade": {
    ink: "#205d51",
    solid: "M3 18V9L8 13L12 5L16 13L21 9V18ZM12 12L10 15L12 17L14 15Z",
    detail: "M4 21H20M2 6H3M11.5 2H12.5M21 6H22",
  },
  "lantern-watch": {
    ink: "#243e58",
    solid: "M4 8L12 3L20 8ZM5 18H19L21 21H3ZM12 10Q18 16 12 16Q7 16 12 10Z",
    detail: "M6 10L7 18M18 10L17 18M10 4Q12-1 14 4",
  },
  dawnspire: {
    ink: "#78405b",
    solid: "M3 20V11L7 7V20ZM9 20V10L12 2L15 10V20ZM17 20V7L21 11V20ZM11 20V16Q12 13 13 16V20Z",
    detail: "M2 22H22M3 7V4H6M18 4H21V7",
  },
  harborreach: {
    ink: "#175b71",
    solid: "M3 15L11 3V15ZM13 2Q20 7 21 14H13ZM2 17H22L18 21H6Z",
    detail: "M4 22Q7 20 11 22T20 22",
  },
  "sunstone-guild": {
    ink: "#785021",
    solid: "M2 9L6 4H18L22 9L12 21Z",
    detail: "M2 9H22M11 4L8 9L12 20L16 9L13 4",
  },
  "velvet-masque": {
    ink: "#732e4d",
    solid: "M2 5Q8 5 12 9Q16 5 22 5Q23 21 12 16Q1 21 2 5ZM5 10Q5 14 10 14Q9 10 5 10ZM19 10Q15 10 14 14Q19 14 19 10Z",
    detail: "M4 18L2 21M20 18L22 21",
  },
  hearthvale: {
    ink: "#425f36",
    solid: "M7 21L9 12H15L17 21ZM11 21V17H13V21ZM11 8L7 3L10 1L13 7ZM15 9L20 5L22 8L16 11ZM13 13L17 18L14 20L11 14ZM9 11L4 15L2 12L8 9Z",
    detail: "M12 10H12.1M5 22H19",
  },
  "treasure-trails": {
    ink: "#80422c",
    solid: "M3 11V8Q3 4 7 4H17Q21 4 21 8V11ZM3 13H9V16H15V13H21V20H3Z",
    detail: "M7 5V10M17 5V10M12 12V14",
  },
};
