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
  let part: DollPart = "doll", mirror = false;
  function shape(d: string, fill: string, stroke = ink, width = 1.55) {
    layers[part].push({ d, fill, stroke, width, mirror });
  }
  const line = (d: string, color = ink, width = 1.25) => shape(d, "none", color, width);
  function oval(x: number, y: number, rx: number, ry: number, color: string, stroke = "none", width = 1.45) {
    shape(`M${x-rx} ${y}a${rx} ${ry} 0 1 0 ${2*rx} 0a${rx} ${ry} 0 1 0 ${-2*rx} 0Z`, color, stroke, width);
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

  if (c.hairStyle === "bun" && c.accessory !== "beret") {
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
  shape(c.accessory === "beret" ? fringe.parted : fringe[c.hairStyle],hair);
  line("M-12-54Q-10-58-5-58M-2-59H0","#fff6d750",1.8);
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
  if (c.accessory === "headphones") {
    line("M-18-44C-21-71 21-71 18-44",ink,3.4);
    for (const x of [-17,17]) oval(x,-42,3.6,6,"#d86952",ink,1.9);
  } else if (c.accessory === "glasses" && !back) {
    const x = side ? -1 : -7;
    for (const i of [x,side ? 11 : 7]) oval(i,-40,5.15,5,"#fff9e412",ink,1.45);
    line(side ? "M4-41H6M-6-41L-14-43" : "M-2-41H2M-12-41L-16-43M12-41L16-43");
  } else if (c.accessory === "star_pin" && !back) {
    shape("M10-56L11-53L15-52L12-50L13-46L10-48L7-46L8-50L5-52L9-53Z","#ffd060",ink,1);
  }
  if (carrying) {
    shape("M-12-24H12V-10H-12Z", GAME_STAMPS[carriedGame]?.ink ?? "#2d6756");
    line("M-10-21H10","#fbc566",1.8);
    for (const x of [-13,13]) oval(x,-18,3.5,3.5,skin,ink);
  }
  return layers;
}
