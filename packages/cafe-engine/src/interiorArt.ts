import { GAME_STAMPS } from "@tablefolk/shared";
import { drawCircle, drawEllipse, drawLine, drawRoundedRect } from "./smoothCanvas.js";

type Brush = CanvasRenderingContext2D;
const wood = "#59392b";
const flax = "#ffe6ac";

function paint(ctx: Brush, d: string, fill: string, stroke?: string) {
  const path = new Path2D(d);
  ctx.fillStyle = fill;
  ctx.fill(path, "evenodd");
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.stroke(path);
  }
}

// All decoration here is painted once into the scene's existing texture cache.
export function paintBox(ctx: Brush, slug: string) {
  const mark = GAME_STAMPS[slug] ?? GAME_STAMPS["treasure-trails"]!;
  ctx.translate(22, 17);
  ctx.rotate(-0.12);
  drawRoundedRect(ctx, -17,-10,37,26,3,"#351a1740");
  drawRoundedRect(ctx, -18,-10,36,24,3,"#c18652",wood,1.6);
  drawRoundedRect(ctx, -18,-13,36,24,3,mark.ink,wood,1.6);
  drawRoundedRect(ctx, -16,-11,32,20,2,null,flax,0.8);
  ctx.translate(-11,-12);
  ctx.scale(.9,.9);
  paint(ctx,mark.solid,"#fff3cc");
  ctx.strokeStyle = slug === "sunstone-guild" ? mark.ink : "#efb75f";
  ctx.lineWidth = 1.8;
  ctx.stroke(new Path2D(mark.detail));
}

export function paintHouseplant(ctx: Brush) {
  ctx.translate(34,38);
  drawEllipse(ctx,2,15,37,12,"#46241238");
  paint(ctx,"M-13-3L-10 14Q0 20 10 14L13-3Z","#b85d37",wood);
  drawRoundedRect(ctx,-14,-5,28,7,3,"#e7985e",wood,1.6);
  drawLine(ctx,-8,5,-7,11,"#ffcf86",1.4);
  for (const [angle, size, color] of [
    [-1.22,.92,"#264f39"],[1.3,.88,"#335d3a"],[-.42,1.12,"#558243"],
    [.65,1.07,"#39734b"],[-.94,.89,"#779f52"],[.21,.87,"#8ca951"],
    [.98,.68,"#729849"],[-.25,.56,"#4c884c"],
  ] as const) {
    ctx.save();
    ctx.translate(0,-3);
    ctx.rotate(angle);
    ctx.scale(size,size);
    paint(ctx,"M0 0C-4-12-16-14-4-26Q-2-29 1-30C12-24 9-11 0 0Z",color,"#344d2c");
    paint(ctx,"M0-3Q-7-17 1-29Q-1-18 0-3Z","#ffffbc3d");
    drawLine(ctx,0,-1,0,-22,"#efeba37a",1.2);
    ctx.restore();
  }
}

export function paintNap(ctx: Brush, x: number, y: number) {
  ctx.save();
  ctx.translate(x,y);
  drawEllipse(ctx,1,8,50,14,"#69291550");
  drawEllipse(ctx,4,0,36,23,"#cf712f",wood,1.6);
  for (const a of [-2,5,12]) paint(ctx,`M${a} -10q-2 6 2 8l2-7Z`,"#934020");
  paint(ctx,"M-20-1L-21-13L-13-8Q-9-9-7-8L0-13L-1-3C4 12-22 13-20-1Z","#ea9342",wood);
  paint(ctx,"M-18 1Q-12-4-10 0Q-5-4-2 1Q-7 9-15 6Z","#ffdf9f");
  for (const dx of [-15,-7]) {
    ctx.strokeStyle=wood;
    ctx.stroke(new Path2D(`M${dx-2} -2q2 2 4 0`));
  }
  drawCircle(ctx,-11,1,1.1,wood);
  paint(ctx,"M20-3C28 8 13 16-7 12C-14 10-10 4-5 5Q14 8 20-3Z","#f1a447",wood);
  drawLine(ctx,2,7,1,11,"#a24e25",2);
  drawLine(ctx,9,6,10,10,"#a24e25",2);
  ctx.restore();
}

export function paintTable(ctx: Brush, w: number, h: number, id: string, compact: boolean) {
  drawRoundedRect(ctx,5,10,w+4,h+5,17,"#54302419");
  drawRoundedRect(ctx,3,8,w+3,h+3,16,"#54302422");
  drawRoundedRect(ctx,2,7,w,h+1,15,"#43211e34");
  drawRoundedRect(ctx,0,5,w,h,15,"#925738",wood,2.3);
  const stain = ctx.createLinearGradient(0,0,w*.35,h);
  stain.addColorStop(0,"#eab679");
  stain.addColorStop(.65,"#c98952");
  stain.addColorStop(1,"#bc7745");
  drawRoundedRect(ctx,0,0,w,h,15,null,wood,2.6);
  ctx.fillStyle = stain;
  ctx.fill();
  for (let i=0; i<h-16; i+=6) {
    const x = 9 + (i*13 % (w-57));
    drawLine(ctx,x,i+9,x+28+(i%13),i+9,"#85412430",1);
  }
  drawRoundedRect(ctx,4,4,w-8,h-8,12,null,"#fbe7b388",1.3);
  const linen: Record<string,string> = {
    table_std_1:"#9d4536", table_large_1:"#245549", table_std_2:"#486541", table_floor_1:"#405778",
  };
  if (!compact) {
    const length = id==="table_large_1" ? w-100 : w-66;
    const x=(w-length)/2;
    drawRoundedRect(ctx,x,8,length,h-24,7,linen[id] ?? "#704532", "#764623",1.3);
    ctx.save();
    ctx.setLineDash([3,3]);
    drawRoundedRect(ctx,x+4,12,length-8,h-32,5,null,"#ffe5b298",1);
    ctx.restore();
  }
  // The house diamond shows through only while the table has no game box.
  ctx.save();
  ctx.translate(w/2,compact ? h/2 : h*.42);
  paint(ctx,"M0-11L12 0L0 11L-12 0ZM0-9L10 0L0 9L-10 0ZM0-5L4 0L0 5L-4 0Z", "#ffe6bbbd");
  for (const x of [-16,16]) drawCircle(ctx,x,0,1.3,flax);
  ctx.restore();
}

export function paintBooks(ctx: Brush) {
  const colors=["#45635a","#ca7848","#d9ab58","#934538","#456375","#b17646","#739061"];
  drawRoundedRect(ctx,1,2,42,146,4,"#4e3027","#402822",1.4);
  for(let row=0;row<3;row++){
    const y=row*47+4;
    for(let col=0;col<5;col++) {
      const x=7+col*6, h=24+((col*5+row*7)%11);
      drawRoundedRect(ctx,x,y+40-h,6,h,1,colors[(col+row*3)%7]!, "#47251d",.9);
      drawLine(ctx,x+1,y+36,x+4,y+36,flax,.8);
      drawLine(ctx,x+1,y+43-h,x+4,y+43-h,flax,.8);
    }
    drawRoundedRect(ctx,1,y+40,42,5,1,"#b97b4c",wood,1);
  }
}

/** One cached pool of sunlight per window. Coordinates use tiles so the sash gaps
 * line up with the glazing at any device scale. */
export function paintWindowLight(ctx: Brush, tile: number) {
  ctx.save();
  ctx.scale(tile, tile);
  ctx.transform(1, 0, .31, 1, .1, 0);
  const light = ctx.createLinearGradient(0, 0, 0, 5.7);
  light.addColorStop(0, "#fff9d873");
  light.addColorStop(.45, "#fff4bf55");
  light.addColorStop(.86, "#fff2c329");
  light.addColorStop(1, "#ffebb000");
  ctx.fillStyle = light;
  for (const x of [0, 1.13]) {
    ctx.fillRect(x, 0, 1.04, 1.42);
    ctx.fillRect(x, 1.51, 1.04, 4.19);
  }
  ctx.restore();
}
