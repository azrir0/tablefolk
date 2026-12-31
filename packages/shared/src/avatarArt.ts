import type { EmoteId } from "./events.js";
import { GAME_STAMPS } from "./gameMarks.js";
import type { AvatarConfig } from "./avatar.js";

// The profile portrait and the café sprite use the same geometry. Coordinates
// are in the walking atlas's local space, with the origin between the shoes.
export type DollPart = "leftFoot" | "rightFoot" | "leftArm" | "rightArm" | "doll";
export type DollShape = { d: string; fill: string; stroke: string; width: number; mirror: boolean };

const ink = "#382627";
const light = "#fff4d9";
const fringe = {
  bob: "M-17-42Q-21-63 0-63Q19-64 17-40L13-46L12-51L7-50L5-55L4-50L-10-50L-12-45Z",
  wavy: "M-17-39Q-23-53-12-59Q-9-65 0-62C11-66 22-55 16-41C13-47 7-47 5-54C1-46-8-53-12-44L-14-38Z",
  curly: "M-16-42C-22-44-21-51-18-53Q-20-61-12-60Q-8-68-2-63Q4-67 9-62Q17-64 17-56Q24-50 16-42L13-48Q7-45 5-52Q-1-46-5-51Q-10-46-13-48Z",
  parted: "M-16-42C-21-53-15-65 4-62Q9-64 12-59Q20-57 16-41L11-47L8-55Q4-46-10-47L-8-51Z",
  spiky: "M-16-42L-20-54L-14-53L-16-62L-9-59L-6-67L-2-62L8-66L7-60L17-62L14-56L20-55L16-42L10-50L8-47L5-51L-4-47L-3-51L-11-49Z",
  bun: "M-16-42C-20-54-12-62 0-62C13-62 20-55 16-42Q10-45 4-55Q-2-48-13-47Z",
  ponytail: "M-16-42C-20-61-6-63 4-62Q21-60 16-42L12-46L9-53Q6-48-1-48L1-52Q-6-47-13-47Z",
  beanie: "M-16-42Q-20-62 0-62Q20-62 16-42L12-47L9-50L6-48L4-50L-8-47L-9-49Z",
};

export function avatarArt(c: AvatarConfig, view: "front" | "side" | "back" = "front", blink = false, carriedGame = "", reaction?: EmoteId) {
  const layers: Record<DollPart, DollShape[]> = { leftFoot: [], rightFoot: [], leftArm: [], rightArm: [], doll: [] };
  const back = view === "back", side = view === "side";
  const carrying = Boolean(carriedGame) && !back;
  const hair = c.hairColor, skin = c.skinTone, accent = c.topAccent;
  const hat = c.hat || "";
  const aura = c.aura || "";
  const hasHat = Boolean(hat);
  let part: DollPart = "doll", mirror = false;
  function shape(d: string, fill: string, stroke = ink, width = 1.55) {
    layers[part].push({ d, fill, stroke, width, mirror });
  }
  const line = (d: string, color = ink, width = 1.25) => shape(d, "none", color, width);
  function oval(x: number, y: number, rx: number, ry: number, color: string, stroke = "none", width = 1.45) {
    shape(`M${x-rx} ${y}a${rx} ${ry} 0 1 0 ${2*rx} 0a${rx} ${ry} 0 1 0 ${-2*rx} 0Z`, color, stroke, width);
  }
  function star4(cx: number, cy: number, r: number, fill: string, stroke = "none", width = 0.8) {
    const m = r * 0.34;
    shape(
      `M${cx} ${cy-r}Q${cx+m} ${cy-m} ${cx+r} ${cy}Q${cx+m} ${cy+m} ${cx} ${cy+r}Q${cx-m} ${cy+m} ${cx-r} ${cy}Q${cx-m} ${cy-m} ${cx} ${cy-r}Z`,
      fill,
      stroke,
      width
    );
  }

  for (const right of [false, true]) {
    mirror = right;
    part = right ? "rightFoot" : "leftFoot";
    shape(c.shoeStyle === "boots" ? "M-10-7H-2V1Q-4 3-11 2Q-13 0-10-3Z"
      : "M-10-4Q-7-6-2-4V1Q-5 3-11 2Q-13-1-10-4Z", c.shoeColor);
    if (c.shoeStyle === "sneakers") line("M-10 0H-4M-8-3H-6", light, 1);
    else if (c.shoeStyle === "loafers") line("M-9-2H-5", "#e1b06e", 1.3);
    else line("M-9-5H-4", "#ffffff55");
    part = right ? "rightArm" : "leftArm";
    if (!carrying) oval(-14,-17,3.25,3.7,skin,ink);
    shape(c.topStyle === "tee" ? "M-8-29Q-16-30-17-23L-10-21Z"
      : "M-8-29Q-17-30-18-19L-11-18Z", c.topColor);
    if (c.topStyle !== "tee") line("M-16-21L-12-20", accent, 1.7);
  }
  part = "doll";
  mirror = false;

  // Subtle background aura accents (drawn first in doll layer so they frame the silhouette cleanly)
  if (aura === "steam-swirl") {
    line("M-19-16Q-23-26-18-35Q-15-42-20-51", "#d4b48ca8", 2.1);
    line("M-19-16Q-23-26-18-35Q-15-42-20-51", "#fff6e8cc", 1.0);
    line("M19-20Q23-30 18-39Q15-46 20-55", "#d4b48ca8", 2.1);
    line("M19-20Q23-30 18-39Q15-46 20-55", "#fff6e8cc", 1.0);
  } else if (aura === "golden-sparkle") {
    oval(0, -34, 21.5, 29, "#f5b8411f", "#f5b84158", 1.1);
  } else if (aura === "cozy-stars") {
    oval(0, -34, 21, 28, "#f6d36518", "#f6d36544", 1.0);
  } else if (aura === "sakura-petals") {
    oval(0, -34, 21, 28, "#f7a8c018", "#f7a8c048", 1.0);
  }

  shape("M-9-16L-10-5H-2L0-10L2-5H10L9-16Z", c.bottomStyle === "jeans" ? c.bottomColor : skin);
  if (c.bottomStyle === "skirt") {
    shape("M-9-17L-13-8Q0-5 13-8L9-17Z", c.bottomColor);
    line("M-6-11L-7-8M0-11V-8M6-11L7-8", "#38262766");
  } else if (c.bottomStyle === "shorts") shape("M-10-15L-11-9H-1L0-11L1-9H11L10-15Z", c.bottomColor);
  else line("M-9-7H-3M3-7H9", "#fff4d96b", 1.8);

  if (c.hairStyle === "wavy" || c.hairStyle === "bob")
    shape(c.hairStyle === "wavy" ? "M-17-49C-14-40-23-38-17-32Q-12-24-6-32H7Q15-26 18-34C20-39 15-41 17-50Z"
      : "M-17-49L-18-34Q-13-29 0-31Q13-29 18-34L17-49Z", hair);
  if (c.hairStyle === "ponytail") {
    shape("M-9-57C-18-66-24-57-21-47Q-20-41-22-39Q-8-37-9-57Z", hair);
    line("M-15-58L-17-54",accent,3);
  }
  if (c.topStyle === "hoodie") oval(0,-27,14,6,accent,ink);
  shape("M-11-28Q0-33 11-28L12-14Q11-11 0-11Q-11-11-12-14Z", c.topColor);
  shape("M-11-28H11L11-23Q-2-20-11-25Z","#38262726","none");
  if (c.topStyle === "sweater") {
    line("M-10-15Q0-13 10-15",accent,2);
    line("M-9-21L-6-19L-3-21L0-19L3-21L6-19L9-21",accent,1.5);
  } else if (!back && c.topStyle === "cardigan") {
    shape("M-6-28L0-19L6-28Z",accent,ink,1);
    line("M0-20V-12",ink,1);
    oval(2,-16,1,1,light);
  } else if (!back && c.topStyle === "apron") {
    shape("M-8-29L-6-23H6L8-29L10-28L8-22L10-11Q0-9-10-11L-8-22L-10-28Z",accent,ink,1.1);
    line("M-4-18H4Q4-12 0-13Q-4-13-4-18Z", "#38262788",1);
  } else if (c.topStyle === "hoodie") {
    if (back) shape("M-11-27Q0-9 11-27",accent);
    else {
      line("M-4-26V-21M4-26V-22",light);
      shape("M-5-19H5L8-15Q0-13-8-15Z",accent,"#38262766",1);
    }
  } else if (!back) shape("M3-22H9V-18L6-16L3-18Z",accent,"#38262755",1);
  if (c.accessory === "scarf") {
    shape("M3-28L6-16L11-17L8-29Z",accent);
    shape("M-12-33Q0-29 12-33L12-26Q0-22-12-26Z",accent);
    line("M7-19L10-20",light);
  }

  if (c.hairStyle === "bun" && c.accessory !== "beret" && !hasHat) {
    oval(-3,-62,8,7,hair,ink);
    line("M-8-63Q-7-67-2-67","#ffffff55",1.8);
    line("M-8-60L3-61",accent,2);
  }
  if (back) {
    shape("M-17-46C-18-66 18-66 17-46Q18-32 10-31L9-33Q0-27-12-32Z",hair);
  } else {
    oval(-15,-40,4,4,skin,ink);
    if (!side) oval(15,-40,4,4,skin,ink);
    shape("M-16-45C-16-65 16-65 16-45C18-34 12-28 0-28S-18-34-16-45Z",skin,ink,1.85);
    shape("M-15-45Q-11-30 4-30L10-31Q-13-23-15-45Z","#a5472b30","none");
    const smile = reaction === "laugh" || reaction === "celebrate" || reaction === "dance";
    const mid = side ? 5 : 0;
    for (const x of side ? [-1,11] : [-7,7]) {
      const inward = x < mid ? 1 : -1;
      oval(x - inward * 2,-36,2.9,1.45, reaction === "love" ? "#d94866be" : "#e267626e");
      if (smile || (reaction === "highfive" && x < mid)) {
        line(`M${x-2.3}-40q2.3-3.8 4.6 0`,ink,1.55);
      } else if (blink || reaction === "cry") {
        line(`M${x-2}-40q2 2 4 0`,ink,1.5);
        if (reaction === "cry") oval(x - inward,-36.8,1.1,2.1,"#8cd4f0","#3d708e",0.7);
      } else {
        const radius = reaction === "surprise" ? 2.65 : 2.05;
        oval(x,-40,radius,2.85,ink);
        oval(x-.55,-41.3,.76,.8,light);
        line(`M${x-2} ${reaction === "surprise" ? -46.5 : -45}q2-1 4 0`, "#513024b0",1.1);
        if (reaction === "love") oval(x+1,-39,.7,.7,"#ffbe95");
      }
    }
    if (reaction === "surprise") oval(mid,-34,1.7,2.15,ink);
    else if (reaction === "cry") line(`M${mid-2.6}-33q2.6-3.8 5.2 0`,ink,1.5);
    else if (reaction === "laugh" || reaction === "celebrate") {
      shape(`M${mid-3.6}-36h7.2q-3.6 8-7.2 0Z`,"#c55753",ink,1.3);
    } else if (reaction === "love" || reaction === "wave") {
      line(`M${mid-3.5}-35q3.5 5.4 7 0`,ink,1.5);
    } else line(`M${mid-2.6}-35q2.6 3 5.2 0`,ink,1.5);
  }
  const usePartedFringe =
    c.accessory === "beret" || (hasHat && (c.hairStyle === "beanie" || c.hairStyle === "spiky"));
  shape(usePartedFringe ? fringe.parted : fringe[c.hairStyle], hair);
  line("M-12-54Q-10-58-5-58M-2-59H0","#fff6d750",1.8);
  if (!hasHat) {
    if (c.accessory === "beret") {
      shape("M-16-54C-22-63 12-71 17-60Q21-55 11-53L-13-51Z","#b84644");
      line("M2-64L4-67",ink,2);
      line("M-11-58L-5-60","#ffdca1",1.5);
    } else if (c.hairStyle === "beanie") {
      shape("M-16-53Q-16-65 0-65Q16-65 16-53Z",accent);
      oval(0,-66,4,4,accent,ink);
      shape("M-17-54Q0-58 17-54L17-48Q0-51-17-48Z",accent);
      line("M-12-53V-51M-7-54V-52M-2-54V-52M3-54V-52M8-54V-52M13-53V-51","#38262755");
    }
  }
  if (c.accessory === "headphones") {
    line("M-18-44C-21-71 21-71 18-44",ink,3.4);
    for (const x of [-17,17]) oval(x,-42,3.6,6,"#d86952",ink,1.9);
  } else if (c.accessory === "glasses" && !back) {
    const x = side ? -1 : -7;
    for (const i of [x,side ? 11 : 7]) oval(i,-40,5.15,5,"#fff9e412",ink,1.45);
    line(side ? "M4-41H6M-6-41L-14-43" : "M-2-41H2M-12-41L-16-43M12-41L16-43");
  } else if (c.accessory === "star_pin" && !back && !hasHat) {
    shape("M10-56L11-53L15-52L12-50L13-46L10-48L7-46L8-50L5-52L9-53Z","#ffd060",ink,1);
  }

  // Equipped Cosmetic Hats (all coordinates stay cleanly inside [-22, 22] x [-73, -48])
  if (hat === "barista-beret") {
    const sx = side ? 1.5 : 0;
    shape(`M${-16+sx}-54C${-22+sx}-64 ${11+sx}-72 ${17+sx}-61Q${21+sx}-55 ${11+sx}-53L${-13+sx}-51Z`, "#5c3a28", ink, 1.55);
    shape(`M${-13+sx}-52Q${sx}-55 ${12+sx}-53L${11+sx}-50Q${sx}-52 ${-12+sx}-49Z`, "#d9a96a", ink, 1.2);
    line(`M${2+sx}-65L${4+sx}-69`, ink, 2);
    line(`M${-10+sx}-59Q${-4+sx}-62 ${2+sx}-61`, "#f7efe2aa", 1.35);
    if (!back) {
      oval(side ? 9 : 7, -56.5, 2.2, 1.5, "#d9a96a", ink, 0.9);
    }
  } else if (hat === "chef-toque") {
    const sx = side ? 1.5 : 0;
    shape(
      `M${-11+sx}-54L${-11+sx}-59C${-18+sx}-60 ${-16+sx}-71 ${-6+sx}-68C${-4+sx}-73.5 ${4+sx}-73.5 ${6+sx}-68C${16+sx}-71 ${18+sx}-60 ${11+sx}-59L${11+sx}-54Z`,
      "#fffdf8",
      ink,
      1.55
    );
    line(`M${-4+sx}-67V-60M${4+sx}-67V-60`, "#e0d3c2", 1.2);
    shape(`M${-12+sx}-58.5Q${sx}-60.5 ${12+sx}-58.5L${12+sx}-53.5Q${sx}-55.5 ${-12+sx}-53.5Z`, "#c86b52", ink, 1.35);
    line(`M${-9+sx}-56.5Q${sx}-58 ${9+sx}-56.5`, "#fff4d988", 1.0);
  } else if (hat === "cat-ears") {
    line("M-16-51Q0-63 16-51", "#4a3a36", 2.8);
    // Left & right pointed knitted cat ears
    shape("M-15-56L-16-71L-4-61Z", "#4a3a36", ink, 1.5);
    shape("M15-56L16-71L4-61Z", "#4a3a36", ink, 1.5);
    if (!back) {
      shape("M-13.2-58.2L-14.2-67.5L-6.8-61.2Z", "#f2a8b5", "none", 0);
      shape("M13.2-58.2L14.2-67.5L6.8-61.2Z", "#f2a8b5", "none", 0);
      line("M-12-62L-10-63.5M12-62L10-63.5", "#fff4e6cc", 1.0);
    }
  } else if (hat === "detective-cap") {
    const sx = side ? 2 : 0;
    // Front/side curved visor brim
    oval(side ? 6 : 0, -54.5, side ? 13.5 : 17.5, 4.2, "#4d3b2e", ink, 1.45);
    // Domed tweed crown
    shape(`M${-14+sx}-55C${-15+sx}-69 ${15+sx}-69 ${14+sx}-55Q${sx}-52 ${-14+sx}-55Z`, "#7d6652", ink, 1.55);
    line(`M${sx}-66Q${-5+sx}-60 ${-6+sx}-55M${sx}-66Q${5+sx}-60 ${6+sx}-55`, "#4d3b2e88", 1.1);
    shape(`M${-14+sx}-57.5Q${sx}-55 ${14+sx}-57.5L${14+sx}-54.5Q${sx}-52 ${-14+sx}-54.5Z`, "#4d3b2e", ink, 1.2);
    oval(sx, -67, 2.2, 1.7, "#d4a857", ink, 1.1);
    if (!back) {
      oval(side ? 8 : 0, -56, 2.1, 2.1, "#d4a857", ink, 0.95);
    }
  } else if (hat === "flower-crown") {
    // Botanical woven sage wreath
    line("M-16-54Q0-62 16-54", "#4e7c52", 3.6);
    line("M-15-55Q0-62.5 15-55", "#78a87a", 2.0);
    // Small sculpted leaves along crown
    oval(-13, -57, 3.6, 2.1, "#6ea372", ink, 1.0);
    oval(13, -57, 3.6, 2.1, "#6ea372", ink, 1.0);
    oval(-6, -61, 3.5, 2.0, "#85b887", ink, 1.0);
    oval(6, -61, 3.5, 2.0, "#85b887", ink, 1.0);
    // Three signature cozy blossoms (sakura, cream daisy, golden buttercup)
    for (const [fx, fy, petalCol, centerCol] of [
      [-9.5, -59.5, "#f5b2c0", "#f5d06b"],
      [0, -62.5, "#fff7de", "#e8a63c"],
      [9.5, -59.5, "#f5d06b", "#d97c5e"],
    ] as const) {
      oval(fx, fy, 4.1, 3.9, petalCol, ink, 1.15);
      oval(fx, fy, 1.7, 1.6, centerCol, "none", 0);
    }
  } else if (hat === "crown-gold") {
    const sx = side ? 1 : 0;
    shape(
      `M${-11+sx}-55L${-12.5+sx}-68L${-5+sx}-61.5L${sx}-71.5L${5+sx}-61.5L${12.5+sx}-68L${11+sx}-55Q${sx}-53 ${-11+sx}-55Z`,
      "#f2c14e",
      ink,
      1.5
    );
    shape(`M${-11+sx}-57.5Q${sx}-55.8 ${11+sx}-57.5L${11+sx}-54.8Q${sx}-53 ${-11+sx}-54.8Z`, "#d18d2a", ink, 1.15);
    oval(-12.2 + sx, -68.5, 1.8, 1.8, "#fff4d9", ink, 1.0);
    oval(sx, -71.8, 2.0, 2.0, "#fff4d9", ink, 1.0);
    oval(12.2 + sx, -68.5, 1.8, 1.8, "#fff4d9", ink, 1.0);
    if (!back) {
      oval(sx, -59.5, 2.4, 2.6, "#d95d6f", ink, 0.95);
      oval(sx - 6, -58.5, 1.4, 1.4, "#7cc493", ink, 0.8);
      oval(sx + 6, -58.5, 1.4, 1.4, "#7cc493", ink, 0.8);
    }
  }

  // Foreground floating aura accents (tiny sparkles / petals / froth droplets framing avatar)
  if (aura === "steam-swirl") {
    oval(-20.5, -55, 1.8, 1.4, "#fff6e8e0", "#c9a67a88", 0.7);
    oval(20.5, -59, 1.6, 1.3, "#fff6e8e0", "#c9a67a88", 0.7);
    oval(-17.5, -62, 1.2, 1.0, "#f5e6d0cc");
  } else if (aura === "cozy-stars") {
    star4(-19.5, -56, 3.6, "#f6d365", "#9c732299", 0.7);
    star4(19.5, -50, 3.3, "#fdeaa8", "#9c732299", 0.7);
    star4(-18, -22, 2.8, "#fdeaa8", "#9c732288", 0.65);
    star4(18.5, -26, 2.6, "#f6d365", "#9c732288", 0.65);
  } else if (aura === "sakura-petals") {
    shape("M-20-56Q-23-61-17-61Q-16-56-20-56Z", "#f7a8c0", "#b8567499", 0.8);
    shape("M19-52Q23-56 22-50Q18-48 19-52Z", "#fce1ea", "#b8567499", 0.8);
    shape("M-18-24Q-22-28-16-28Q-15-24-18-24Z", "#fce1ea", "#b8567488", 0.75);
    shape("M19-20Q23-24 21-18Q17-17 19-20Z", "#f7a8c0", "#b8567488", 0.75);
  } else if (aura === "golden-sparkle") {
    star4(-20, -58, 3.9, "#ffe9a6", "#9e6d1999", 0.75);
    star4(20, -54, 3.8, "#f5b841", "#9e6d1999", 0.75);
    star4(-19, -24, 3.0, "#f5b841", "#9e6d1988", 0.7);
    star4(19.5, -18, 3.2, "#ffe9a6", "#9e6d1988", 0.7);
    oval(0, -72.2, 1.5, 1.5, "#ffe9a6");
  }

  if (carrying) {
    shape("M-12-24H12V-10H-12Z", GAME_STAMPS[carriedGame]?.ink ?? "#2d6756");
    line("M-10-21H10","#fbc566",1.8);
    for (const x of [-13,13]) oval(x,-18,3.5,3.5,skin,ink);
  }
  return layers;
}
