import {
  OVERCOOK_GRACE_MS, SKILLET_INGREDIENTS, type SkilletChef, type CookwareItem, type KitchenTile, type SkilletPublicState,
} from "@tablefolk/game-skillet-rush";
import { paintKitchenMark } from "./KitchenArt";

// All artwork uses a 64-unit square. Surfaces are painted once per layout.
// Only moving parts, items and station indicators run on the animation clock.
type Pen = CanvasRenderingContext2D;
const ink = "#40291f";
const cream = "#fff5da";
const brass = "#edb55c";
const steel = "#cad8d6";
const tau = Math.PI * 2;
const unit = 64;

function box(c: Pen, x: number, y: number, w: number, h: number, r: number, fill: string, edge?: string) {
  c.beginPath();
  c.roundRect(x,y,w,h,r);
  c.fillStyle = fill;
  c.fill();
  if (edge) { c.strokeStyle = edge; c.lineWidth = 2; c.stroke(); }
}
function dot(c: Pen, x: number, y: number, r: number, fill: string, edge?: string) {
  c.beginPath();
  c.arc(x,y,r,0,tau);
  c.fillStyle = fill;
  c.fill();
  if (edge) { c.strokeStyle = edge; c.lineWidth = 2; c.stroke(); }
}
function line(c: Pen, color: string, weight: number, x: number, y: number, ...points: number[]) {
  c.beginPath();
  c.moveTo(x,y);
  for (let i = 0; i < points.length; i += 2) c.lineTo(points[i]!,points[i+1]!);
  c.strokeStyle = color;
  c.lineWidth = weight;
  c.stroke();
}
function text(c: Pen, label: string, x: number, y: number, size: number, color: string, width = 52) {
  c.fillStyle = color;
  c.font = `800 ${size}px system-ui,sans-serif`;
  c.textBaseline = "middle";
  c.textAlign = "center";
  c.fillText(label,x,y,width);
}
function glow(c: Pen, x: number, y: number, radius: number, color: string) {
  const g = c.createRadialGradient(x,y,1,x,y,radius);
  g.addColorStop(0,color);
  g.addColorStop(1,"transparent");
  c.fillStyle = g;
  c.fillRect(x-radius,y-radius,radius*2,radius*2);
}

function surface(c: Pen, tile: KitchenTile, small: boolean) {
  const { kind, team, x, y } = tile;
  const even = (x+y)%2 === 0;
  if (kind === "floor" || (kind === "sliding_counter" && tile.slidingOpen)) {
    const tint = team === "red" ? (even ? "#f2ceb5" : "#fce4cc")
      : team === "blue" ? (even ? "#c2d6d5" : "#e1eeea") : even ? "#e5c7a1" : "#f7e5c9";
    box(c,0,0,64,64,0,"#bda081");
    box(c,.6,.6,62.8,62.8,3,tint);
    line(c,"#fff9e84a",1.6,3,60,3,3,60,3);
    for (const i of [0,64]) for (const j of [0,64]) {
      line(c,"#95694655",2,i,j+(j ? -4 : 4),i+(i ? -4 : 4),j);
    }
    if (kind === "sliding_counter") {
      c.setLineDash([5,4]);
      box(c,5,5,54,54,5,"#f9ad2722","#af6c2e");
      c.setLineDash([]);
    }
    return;
  }
  if (kind === "wall") {
    box(c,0,0,64,64,0,"#473329");
    box(c,2,1,60,58,5,"#76513a",ink);
    box(c,6,5,52,47,4,"#4c3227");
    // Glazed herb planter on the corner posts.
    dot(c,32,31,19,"#bc6641","#2d201a");
    dot(c,32,29,15,"#533628","#eba670");
    c.translate(32,28);
    for (let i=0; i<9; i++) {
      c.rotate(2.4);
      c.beginPath();
      c.ellipse(0,-12+i*.55,6,14-i*.6,.25,0,tau);
      c.fillStyle = ["#275948","#578044","#92ae56"][i%3]!;
      c.fill();
      line(c,"#e8df8644",1,0,-4,1,-16);
    }
    return;
  }

  // End grain, a recessed drawer front, and a long top highlight.
  const sliding = kind === "sliding_counter";
  const pass = kind === "pass_counter";
  box(c,0,0,64,64,0,"#583725");
  box(c,1,5,62,58,5,pass ? "#37675b" : "#935330",ink);
  box(c,1,1,62,54,5,sliding ? "#f8ab42" : pass ? "#8fc0a2" : even ? "#daa06a" : "#e0ac73","#754328");
  line(c,"#fff2c398",2,4,46,4,5,59,5);
  line(c,"#67391d55",2,5,52,59,52);
  for (let i=0;i<3;i++) {
    const offset = (i*9+x*5+y*3)%24;
    line(c,"#74422532",1.6,7+offset,13+i*15,19+offset,13+i*15,27+offset,15+i*15);
  }
  if (pass || sliding) {
    line(c,ink,3,22,24,16,30,22,36);
    line(c,ink,3,42,24,48,30,42,36);
    line(c,ink,3,17,30,47,30);
  }
  if (kind === "counter" || pass || sliding) {
    line(c,"#5b3522",4,24,59,40,59);
    line(c,brass,2,25,58,39,58);
  } else if (kind === "crate" && tile.crateIngredient) {
    const meta = SKILLET_INGREDIENTS[tile.crateIngredient];
    box(c,3,3,58,57,5,"#a76032",ink);
    box(c,7,6,50,45,4,"#764229","#f4b95e");
    for (const i of [0,1]) {
      c.save();
      c.translate(i ? 44 : 19,21);
      c.rotate(i ? .28 : -.28);
      paintKitchenMark(c,meta.emoji,0,0,25);
      c.restore();
    }
    paintKitchenMark(c,meta.emoji,31,small ? 31 : 28,small ? 45 : 35);
    if (!small) {
      box(c,6,40,52,18,3,cream,"#68381f");
      text(c,meta.shortName,32,49,13,ink,47);
    } else {
      line(c,"#f2b357",6,8,52,56,52);
      for (const i of [10,54]) dot(c,i,52,1.6,ink);
    }
  } else if (kind === "chop_board") {
    box(c,4,8,56,47,7,"#a37646",ink);
    box(c,4,5,56,46,7,"#f9dc98","#744626");
    for (const i of [12,25,38]) line(c,"#c08c4555",2,i,9,i,46);
    box(c,9,12,5,16,3,"#936037");
    line(c,"#b4784044",1.5,23,36,35,16);
    line(c,"#b4784044",1.5,21,32,38,19);
  } else if (kind === "stove") {
    box(c,2,2,60,59,6,"#65706e",ink);
    box(c,5,4,54,47,4,"#303639","#abb2a7");
    dot(c,32,27,19,"#192528","#917766");
    dot(c,32,27,11,"#4a5757","#151e20");
    for (let i=0;i<4;i++) {
      const a = i*tau/4+.75;
      line(c,"#8a9893",3,32+12*Math.cos(a),27+12*Math.sin(a),32+26*Math.cos(a),27+26*Math.sin(a));
    }
    for (const x of [12,23,52]) dot(c,x,56,3,steel,"#272c29");
  } else if (kind === "oven") {
    box(c,2,2,60,59,6,"#9f3f2d",ink);
    box(c,3,3,58,13,3,"#dc6841");
    for (const i of [10,22,54]) dot(c,i,9,4,cream,ink);
    box(c,7,19,50,36,4,"#302529",ink);
    for (const j of [31,40,48]) line(c,"#8a6354",2,11,j,53,j);
    line(c,steel,4,13,19,51,19);
  } else if (kind === "sink") {
    box(c,2,2,60,58,8,"#96afae",ink);
    box(c,6,9,52,43,9,"#347a92","#e4f4ed");
    box(c,9,14,46,34,8,"#89d4df");
    dot(c,33,35,5,"#548e9c","#b2ecf1");
    line(c,"#2c4850",9,21,11,21,6,32,6,32,17);
    line(c,"#e4f4ed",5,21,11,21,6,32,6,32,16);
    dot(c,44,7,3,"#c54d35");
  } else if (kind === "plate_return") {
    box(c,2,2,60,59,6,"#455257",ink);
    box(c,6,6,52,34,6,"#263131","#889790");
    for (const x of [18,27,36,45]) line(c,"#f1d3ad",6,x,14,x,31);
    text(c,"RETURN",32,50,11,cream);
  } else if (kind === "serve") {
    box(c,2,2,60,59,6,"#195949",ink);
    box(c,6,5,52,38,5,"#267461","#85b793");
    dot(c,32,25,15,"#f8ae36",ink);
    dot(c,32,9,3.5,brass,ink);
    line(c,"#fff4b8",4,23,25,25,20,28,18);
    box(c,11,33,42,6,3,"#ffd36c",ink);
    text(c,"SERVE",32,51,12,cream);
  } else if (kind === "trash") {
    box(c,4,4,56,53,7,"#3d4643",ink);
    paintKitchenMark(c,"🗑️",32,29,51);
  } else if (kind === "extinguisher_stand") {
    box(c,4,4,56,54,5,"#973731",ink);
    box(c,8,8,48,46,4,"#f7b196");
    line(c,"#a54233",4,16,32,48,32);
    line(c,"#a54233",4,32,16,32,48);
  } else if (kind.startsWith("conveyor")) {
    box(c,2,2,60,59,4,"#404c49",ink);
    for (const i of [8,20,32,44,56]) {
      if (kind.endsWith("e") || kind.endsWith("w")) line(c,"#687571",4,i,7,i,55);
      else line(c,"#687571",4,7,i,56,i);
    }
  }
}

function drawShelf(c: Pen, x: number, y: number) {
  c.save();
  c.translate(x,y);
  // Glazed spice jars on a floating walnut shelf.
  box(c,-74,4,148,20,4,"#21131066");
  box(c,-76,0,152,10,3,"#945932",ink);
  line(c,"#d09152",2,-74,1,74,1);
  for (let i=0;i<4;i++) {
    const px = -50+i*33;
    const h = i%2 ? 26 : 36;
    const color = ["#648673","#d9ae64","#b1573e","#cf8943"][i]!;
    box(c,px-12,-h,24,h,5,color,ink);
    box(c,px-10,-h-5,20,7,2,"#c99358",ink);
    box(c,px-11,-h*.7,22,12,2,"#f2ddb1");
    line(c,"#794931",2,px-6,-h*.7+6,px+6,-h*.7+6);
    line(c,"#ffefd759",2,px-8,-h+4,px-8,-4);
  }
  c.restore();
}

function tools(c: Pen, x: number, y: number, scale: number) {
  c.save();
  c.translate(x,y);
  c.scale(scale,scale);
  line(c,ink,8,-100,0,100,0);
  line(c,"#bd8a51",4,-100,-2,100,-2);
  for (const x of [-100,100]) dot(c,x,-2,5,brass,ink);
  for (let i=0;i<5;i++) {
    c.save();
    c.translate(-77+39*i,-2);
    c.rotate(i%2 ? -.08 : .08);
    line(c,ink,7,0,0,0,31);
    line(c,"#dfaa6c",4,0,0,0,31);
    const metal = i%2 ? "#88a59d" : "#bc683f";
    if (i===1 || i===3) {
      box(c,-9,25,18,21,i===1 ? 4 : 9,metal,ink);
      if (i===1) for (const j of [-4,0,4]) line(c,ink,2,j,31,j,41);
    } else {
      const r=i===2 ? 19 : 15;
      dot(c,0,32,r,metal,ink);
      dot(c,0,32,r-4,"#904529","#e4975b");
      line(c,"#f7c486",2,-r+7,31,-r+9,27,-3,25);
    }
    c.restore();
  }
  c.restore();
}

function backdrop(c: Pen, w: number, h: number, cols: number, rows: number, tile: number, banner: number) {
  const spare = (w-cols*tile)/2;
  const top = (h-rows*tile+banner)/2;
  if (top-banner > 54) {
    const scale = Math.min(w/258,(top-banner)/67,1.45);
    tools(c,w/2,(top-banner)/2-22*scale,scale);
  }
  if (spare > 94) {
    for (const side of [0,1]) {
      const x=side ? w-spare/2 : spare/2;
      c.save();
      c.translate(x,h*.5);
      const scale = Math.min(1.4,spare/215,h/415);
      c.scale(scale,scale);
      glow(c,0,-115,185,"#f5a55454");
      if (!side) drawShelf(c,0,-78);
      else {
        // Recipe books and a pair of pepper mills on the service side.
        box(c,-76,-78,152,10,3,"#945932",ink);
        line(c,"#d09152",2,-74,-77,74,-77);
        for (const [i,color] of ["#be6142","#408072","#c98943","#984433"].entries()) {
          const y = -90-i*12;
          box(c,4+(i%2)*6,y,58,12,3,color,ink);
          line(c,"#e5b368",2,17,y+3,17,y+9);
          line(c,"#fce0b3",2,27,y+6,48,y+6);
        }
        for (const x of [-54,-25]) {
          const h = x===-54 ? 45 : 31;
          box(c,x-8,-78-h,16,h,6,"#995936",ink);
          box(c,x-11,-90,22,11,3,"#b97d48",ink);
          dot(c,x,-80-h,11,"#ad6640",ink);
          dot(c,x-4,-84-h,2,"#ffdd99");
          line(c,brass,4,x-7,-69-h,x+7,-69-h);
        }
      }
      if (side || spare < 172 || h < 385) tools(c,0,-37,.78);
      // Folded striped linen beside a potted basil plant.
      const dir=side ? -1 : 1;
      c.scale(dir,1);
      box(c,-68,120,136,10,3,"#915933",ink);
      for (let i=0;i<3;i++) {
        box(c,-53+i*2,109-i*10,61,11,5,"#f4dfc4",ink);
        box(c,-42+i*2,110-i*10,6,9,0,"#b65c41");
      }
      box(c,22,86,37,34,6,"#bb623e",ink);
      box(c,17,83,47,9,3,"#e2905b",ink);
      for (let i=0;i<7;i++) {
        const a = i*.53-.1;
        const bx=40+19*Math.cos(a);
        const by=81-27*Math.sin(a);
        line(c,"#73915b",3,40,84,bx,by);
        c.beginPath();
        c.ellipse(bx,by,7,14,a-1.6,0,tau);
        c.fillStyle = i%2 ? "#578255" : "#98ac5e";
        c.fill();
      }
      c.restore();
    }
  }
  box(c,spare-3,top-3,cols*tile+6,rows*tile+6,4,"#482a1e","#c28d50");
}

/** One cache per mounted game, bounded even on high-density displays. */
export function kitchenBackdrop() {
  const layer = document.createElement("canvas");
  let previous = "";
  let lastState: SkilletPublicState | null = null;
  let layout = "";
  return (c: Pen, st: SkilletPublicState, w: number, h: number, ts: number, banner: number,
    side: KitchenTile["team"] | null, dpr: number) => {
    const cols = side ? (st.width-1)/2 : st.width;
    const start = side === "blue" ? st.width-cols : 0;
    if (st !== lastState) {
      lastState = st;
      const sliding = st.tiles.filter(t => t.kind === "sliding_counter").map(t => Number(t.slidingOpen)).join("");
      layout = [st.seed, st.width, st.height, st.config.mode, st.metrics.cuisine, st.metrics.archetype, sliding].join("/");
    }
    const key = [w, h, dpr, layout, side, banner].join("/");
    if (previous !== key) {
      const ratio = Math.min(dpr,2200/w,1500/h);
      layer.width = Math.ceil(w*ratio);
      layer.height = Math.ceil(h*ratio);
      const p = layer.getContext("2d");
      if (!p) return;
      previous = key;
      p.scale(layer.width/w,layer.height/h);
      p.lineCap = p.lineJoin = "round";
      backdrop(p,w,h,cols,st.height,ts,banner);
      p.translate((w-cols*ts)/2,(h-st.height*ts+banner)/2);
      p.scale(ts/unit,ts/unit);
      p.beginPath();
      p.rect(0,0,cols*unit,st.height*unit);
      p.clip();
      p.fillStyle = "#876140";
      p.fillRect(0,0,cols*unit,st.height*unit);
      for (const t of st.tiles) {
        if (side && t.team!==side) continue;
        p.save();
        p.translate((t.x-start)*unit,t.y*unit);
        if (st.config.mode === "versus" && !side && t.x === (st.width - 1) / 2) {
          // One continuous copper divider between the two kitchens.
          box(p,0,0,64,64,0,"#443128");
          for (const x of [14,50]) {
            box(p,x-5,0,10,64,0,"#b7683b");
            box(p,x-2,0,3,64,0,"#e4a468");
            box(p,x-8,29,16,7,2,brass,ink);
          }
        } else {
          surface(p,t,ts<41);
        }
        p.restore();
      }
      // Short contact shadows on walkable tiles below raised counters.
      for (const t of st.tiles) {
        if ((side && t.team!==side) || t.kind!=="floor") continue;
        const above = st.tiles[(t.y-1)*st.width+t.x];
        if (!above || above.kind==="floor" || above.slidingOpen) continue;
        const x=(t.x-start)*unit, y=t.y*unit;
        const shadow=p.createLinearGradient(0,y,0,y+12);
        shadow.addColorStop(0,"#653b234d");
        shadow.addColorStop(1,"#653b2300");
        p.fillStyle=shadow;
        p.fillRect(x,y,unit,12);
      }
      // Raking window light falls across the floor. Sprites and labels stay crisp.
      const light=p.createLinearGradient(0,0,cols*unit,st.height*unit*.52);
      for (const [pos,color] of [[0,"#68311924"],[.21,"#ffecad21"],[.48,"#fff2c53b"],
        [.49,"#fff2c504"],[.53,"#fff2c504"],[.54,"#fff2c526"],[.78,"#fff2c500"],[1,"#67321625"]] as const)
        light.addColorStop(pos,color);
      p.fillStyle=light;
      p.fillRect(0,0,cols*unit,st.height*unit);
    }
    c.drawImage(layer,0,0,w,h);
  };
}

function gauge(c: Pen, value: number, color: string, top = false) {
  // A chef's hat can cover the lower edge of the far counter.
  const y = top ? 2 : 52;
  box(c,4,y,56,10,5,"#2a1c18");
  box(c,6,y+2,Math.max(1,52*Math.min(1,value)),6,3,color);
}

function knife(c: Pen, active: boolean, now: number, empty: boolean) {
  const stroke = active && now ? Math.pow(.5+.5*Math.cos(now/54),1.65) : 0;
  c.save();
  c.translate(empty ? 15 : active ? 10 : 39,empty ? 18 : active ? 31-11*stroke : 9);
  c.rotate(empty ? .67 : active ? .23-.61*stroke : 1.22);
  // Riveted walnut handle, bolster and honed edge.
  box(c,-8,-4,20,9,3,"#704436",ink);
  for (const x of [-3,5]) dot(c,x,0,1.4,brass);
  c.beginPath();
  c.moveTo(10,-5);
  c.lineTo(46,-5);
  c.quadraticCurveTo(42,10,22,10);
  c.lineTo(10,10);
  c.closePath();
  c.fillStyle=steel;
  c.fill();
  c.strokeStyle=ink;
  c.lineWidth=2;
  c.stroke();
  line(c,"white",2.2,13,7,26,7,36,4,41,0);
  line(c,"#697675",2,13,-3,13,5);
  c.restore();
}

function steam(c: Pen, now: number, burned = false) {
  for (let i=0;i<3;i++) {
    const u = now ? (now/1160+i/3)%1 : .3+i*.16;
    const x = 18+i*13;
    const y = 18-19*u;
    c.save();
    c.globalAlpha=.95*(1-u*u);
    c.beginPath();
    c.moveTo(x,y);
    c.bezierCurveTo(x+8,y-6,x-8,y-9,x+Math.sin(6*u)*4,y-17);
    c.strokeStyle=burned ? "#3a2821" : "#fffcf3";
    c.lineWidth=burned ? 5 : 3;
    c.stroke();
    c.restore();
  }
}

function readiness(c: Pen, progress: number, ready: boolean, burn: number, burned: boolean, hot: boolean) {
  if (burned) {
    paintKitchenMark(c,"💨",32,28,41);
    return;
  }
  if (!ready) {
    if (progress>0 || hot) gauge(c,progress,"#71dfa0");
    return;
  }
  const urgent = burn >= .55 && hot;
  dot(c,51,12,12,urgent ? "#b62d1d" : "#146449",cream);
  if (urgent) text(c,"!",51,12,20,"white");
  else line(c,"#fff8df",4,45,12,49,16,57,7);
  if (hot) gauge(c,1-burn,urgent ? "#ff5940" : "#ffcb54");
}

function cookware(c: Pen, pan: CookwareItem, hot: boolean, now: number) {
  const pot = pan.tool==="pot";
  const first = pan.contents[0];
  const ready = pan.cookProgress>=1;
  const base = pot ? "#ba5d35" : "#343f44";
  const brim = pot ? "#ffd793" : "#92aaac";
  if (hot) {
    glow(c,32,31,39,"#ff8f3ae8");
    for (let i=0;i<13;i++) {
      const a=i*tau/13;
      const r=22+Math.sin(now/114+i*4);
      line(c,ready ? "#ffa034" : "#4bc7ff",4,32+Math.cos(a)*17,29+Math.sin(a)*17,
        32+Math.cos(a)*r,29+Math.sin(a)*r);
    }
  }
  c.save();
  c.translate(pot ? 32 : 27,28);
  if (pot) {
    for (const x of [-28,18]) box(c,x,-6,10,13,3,"#ce7a46",ink);
  } else {
    c.rotate(-.45);
    box(c,15,-4,22,9,3,"#ba7041",ink);
    dot(c,32,.5,1.7,ink);
    c.rotate(.45);
  }
  dot(c,0,4,20,base,ink);
  dot(c,0,-1,20,brim,ink);
  dot(c,0,-1,17,first && !pan.burned ? (pot ? "#cf7932" : "#67402d") : "#263436",base);
  line(c,"#ffffff58",2,-14,-3,-12,-9,-7,-13);
  if (first && !pan.burned) {
    const bob = hot && pot ? Math.sin(now/180)*1.4 : 0;
    paintKitchenMark(c,SKILLET_INGREDIENTS[first.ingredientId].emoji,0,bob,30);
    if (hot) {
      for (let i=0; i<8; i++) {
        const u = now ? (now/(pot ? 790 : 445)+i*.37)%1 : .55;
        const a = tau*i/8 + u*.3;
        const rad = pot ? 13 : 14+u*9;
        const x = Math.cos(a)*rad, y=Math.sin(a)*rad-1;
        if (pot) {
          dot(c,x,y,1+u*2.6,"#fff6c166","#fff4ce");
        } else {
          line(c,"#ffe591",2.4,x,y,x+Math.cos(a)*3,y+Math.sin(a)*3);
        }
      }
    }
  }
  c.restore();
  if (first) {
    if (hot || pan.burned) steam(c,now,pan.burned);
    if (pan.contents.length>1) {
      dot(c,11,12,10,ink,cream);
      text(c,String(pan.contents.length),11,12,13,cream);
    }
    readiness(c,pan.cookProgress,ready,pan.burnProgress,pan.burned,hot);
  }
}

export function carriedCookware(c: Pen, pan: CookwareItem, x: number, y: number, size: number) {
  c.save();
  c.translate(x-size/2,y-size/2);
  c.scale(size/unit,size/unit);
  c.lineCap = c.lineJoin = "round";
  cookware(c,pan,false,0);
  c.restore();
}

function washing(c: Pen, tile: KitchenTile, active: boolean, now: number) {
  if (active) {
    line(c,"#dbffff",4,32,17,32,35);
    for (let i=0;i<8;i++) {
      const u = now ? (now/930+i*.17)%1 : .5;
      dot(c,32+Math.cos(2.3*i)*(5+15*u),34-12*u+5*Math.sin(i),4.2-2.3*u,"#cef3ff","#ffffff");
    }
  }
  if (tile.dirtyPlatesQueued) {
    const x = tile.kind==="sink" ? 18 : 32;
    dot(c,x,31,11,"#704531","#fbe3bf");
    text(c,String(tile.dirtyPlatesQueued),x,31,15,"white");
  }
  if (tile.cleanPlatesQueued) {
    dot(c,46,31,11,"white","#32657c");
    text(c,String(tile.cleanPlatesQueued),46,31,15,"#174159");
  }
  if (tile.washProgress) gauge(c,tile.washProgress,"#73ddff",tile.y===0);
}

function chopping(c: Pen, tile: KitchenTile, working: boolean, now: number) {
  const item = tile.item;
  if (item?.kind!=="ingredient") {
    if (!item) knife(c,false,0,true);
    return;
  }
  const meta = SKILLET_INGREDIENTS[item.ingredientId];
  const active = working && item.state==="raw" && meta.needsChop;
  const done = item.state==="chopped";
  paintKitchenMark(c,meta.emoji,done ? 22 : 26,27,done ? 32 : 40);
  if (item.chopProgress || done) {
    const n = done ? 6 : Math.ceil(item.chopProgress*5);
    for (let i=0; i<n; i++) {
      const jump = active && now ? Math.max(0,Math.sin(now/27-i*.3))*4 : 0;
      box(c,35+i%3*7,35-Math.floor(i/3)*9-jump,7,7,2,meta.color,ink);
    }
    if (!done) gauge(c,item.chopProgress,"#7de19b",tile.y===0);
  }
  if (done) {
    dot(c,49,15,11,"#1a6b45",cream);
    line(c,cream,3,44,15,48,19,55,11);
  } else knife(c,active,now,false);
}

function baking(c: Pen, tile: KitchenTile, now: number) {
  const item = tile.item;
  if (item?.kind!=="plate") return;
  const hot = !item.burned && !tile.onFire;
  if (hot) {
    box(c,9,22,46,30,4,"#82381f");
    glow(c,32,37,29,"#ffca57");
    for (let i=0;i<6;i++) {
      const y=46+Math.sin(now/153+i)*1.6;
      line(c,"#ffd378",2,11+i*6,y,15+i*6,y-3,18+i*6,y);
    }
    if (item.baked) steam(c,now);
  }
  dot(c,32,35,14,item.burned ? "#362420" : "#ffce77","#673521");
  if (!item.burned) paintKitchenMark(c,"🍕",32,34,28);
  readiness(c,item.cookProgress ?? 0,!!item.baked,item.burnProgress ?? 0,!!item.burned,hot);
}

function conveyor(c: Pen, kind: KitchenTile["kind"], reversed: boolean, now: number) {
  c.save();
  c.translate(32,32);
  const angle=kind==="conveyor_n" ? -.25 : kind==="conveyor_s" ? .25 : kind==="conveyor_w" ? .5 : 0;
  c.rotate((angle+(reversed ? .5 : 0))*tau);
  const drift = now ? (now/55)%12-6 : 0;
  for (const x of [-12,2]) line(c,reversed ? brass : "#d1ebe2",5,x+drift,-11,x+drift+11,0,x+drift,11);
  c.restore();
}

function fire(c: Pen, tile: KitchenTile, working: boolean, now: number) {
  const flicker = Math.sin(now/110+tile.x*3);
  glow(c,32,32,44,"#ff4710");
  paintKitchenMark(c,"🔥",32,30-flicker*2,56+3*flicker);
  if (working) {
    for (let i=0;i<8;i++) {
      const u = now ? (now/455+i/8)%1 : i/8;
      dot(c,12+u*37,45-u*18+Math.cos(i*4)*7,2+4*u,"#e4f7ffde");
    }
  }
  if (tile.fireProgress) gauge(c,tile.fireProgress,"#6ddfff",tile.y===0);
}

type DrawItem = (c: Pen, item: NonNullable<KitchenTile["item"]>, x: number, y: number, size: number, time: number)=>void;

// Tapping sends a single work pulse without setting the held-input flag.
// Animate a confirmed change for one stroke, excluding a released hold.
export function trackWork(
  active: Map<number, number>, previous: SkilletPublicState | null, st: SkilletPublicState, time: number
) {
  if (st.phase !== "SHIFT" || st.seed !== previous?.seed) active.clear();
  if (st.phase !== "SHIFT") return;
  for (const [index, t] of st.tiles.entries()) {
    const was = active.get(index) ?? 0;
    if (was <= time || was === Infinity) active.delete(index);
    if (!t.onFire && t.kind !== "chop_board" && t.kind !== "sink") continue;
    const held = st.chefs.some(chef => chef.holdingAction && chef.workingTileKey === `${t.x},${t.y}`);
    if (held) {
      active.set(index, Infinity);
    } else if (was !== Infinity && previous?.phase === "SHIFT" && previous.seed === st.seed) {
      const prev = previous.tiles[index];
      if (!prev) continue;
      const cut = t.item?.kind === "ingredient" && prev.item?.kind === "ingredient"
        && prev.item.ingredientId === t.item.ingredientId && t.item.chopProgress > prev.item.chopProgress;
      if (cut || (t.washProgress ?? 0) > (prev.washProgress ?? 0)
        || (t.fireProgress ?? 0) > (prev.fireProgress ?? 0)) active.set(index, time + 340);
    }
  }
}

type WorkState = (tile: KitchenTile) => boolean;

function movingParts(c: Pen, st: SkilletPublicState, t: KitchenTile, now: number, drawItem: DrawItem, active: WorkState) {
  const kind = t.kind;
  const belt = kind.startsWith("conveyor");
  const work = active(t);
  if (belt) conveyor(c,kind,st.conveyorsReversed,now);
  if (kind==="sink" || kind==="plate_return") washing(c,t,work,now);
  if (kind==="chop_board") chopping(c,t,work,now);
  if (t.item?.kind==="cookware") {
    const hot = kind==="stove" && !t.onFire && !t.item.burned && t.item.contents.length>0;
    cookware(c,t.item,hot,now);
  } else if (kind==="oven" && t.item?.kind==="plate") {
    baking(c,t,now);
  } else if (t.item && !(kind==="chop_board" && t.item.kind==="ingredient")) {
    drawItem(c,t.item,32,29,58,now);
  }
  if (t.onFire) fire(c,t,work,now);
}

export function drawStations(
  c: Pen, st: SkilletPublicState, ts: number, side: KitchenTile["team"] | null,
  now: number, drawItem: DrawItem, active: WorkState,
) {
  c.save();
  c.scale(ts/unit,ts/unit);
  c.lineCap = c.lineJoin = "round";
  for (const t of st.tiles) {
    if (side && t.team!==side) continue;
    const kind=t.kind;
    const belt=kind.startsWith("conveyor");
    if (!t.onFire && !t.item && !belt && kind!=="sink" && kind!=="plate_return" && kind!=="chop_board") continue;
    c.save();
    c.translate(t.x*unit,t.y*unit);
    movingParts(c, st, t, now, drawItem, active);
    c.restore();
  }
  c.restore();
}

export type StationFocus = {
  tile: KitchenTile;
  title: string;
  detail: string;
  urgent?: boolean;
};

// Resolve this once on each room update. Only report stations on the chef's side.
export function stationFocus(st: SkilletPublicState, me: SkilletChef, target: KitchenTile | null): StationFocus | null {
  if (st.phase !== "SHIFT") return null;
  let heat: StationFocus | null = null;
  let highest = -1;
  for (const tile of st.tiles) {
    if (tile.team !== me.team) continue;
    if (tile.onFire) {
      const spraying = me.held?.kind === "extinguisher";
      return { tile, title: "Kitchen fire", detail: spraying ? "Hold to spray" : "Get extinguisher", urgent: true };
    }
    const item = tile.item;
    const pot = tile.kind === "stove" && item?.kind === "cookware" && item.contents.length > 0;
    const oven = tile.kind === "oven" && item?.kind === "plate";
    if ((!pot && !oven) || item.burned) continue;
    const cooked = (item.cookProgress ?? 0) >= 1;
    const burn = item.burnProgress ?? 0;
    const priority = cooked ? 2 + burn : tile === target ? 1 : item.cookProgress ?? 0;
    if (priority <= highest) continue;
    highest = priority;
    const title = item.kind === "plate" ? "Oven" : item.tool === "pot" ? "Stockpot" : "Frying pan";
    const seconds = Math.ceil((1-burn)*OVERCOOK_GRACE_MS/1000);
    const verb = item.kind === "plate" ? "Baking" : item.tool === "pot" ? "Boiling" : "Searing";
    heat = {
      tile, title,
      detail: cooked ? `Take off · ${seconds}s` : `${verb} · ${Math.floor((item.cookProgress ?? 0)*100)}%`,
      urgent: cooked && burn >= .55,
    };
  }
  if (heat?.urgent) return heat;
  if (target && target.team===me.team) {
    const item = target.item;
    if (target.kind === "chop_board" && item?.kind === "ingredient") {
      const meta = SKILLET_INGREDIENTS[item.ingredientId];
      const detail = item.state === "chopped" ? "Chopped" : !meta.needsChop ? "No prep needed"
        : me.held ? "Free your hands" : me.workingTileKey ? `Cutting · ${Math.floor(item.chopProgress*100)}%` : "Hold to chop";
      return { tile:target, title:meta.name, detail };
    }
    if (target.kind === "sink" && target.dirtyPlatesQueued) {
      return { tile:target, title:"Dish sink", detail: me.held ? "Free your hands" : me.workingTileKey
        ? `Washing · ${Math.floor((target.washProgress ?? 0)*100)}%` : "Hold to wash" };
    }
    if (target.kind === "crate" && target.crateIngredient && !me.held && highest<2) {
      const meta=SKILLET_INGREDIENTS[target.crateIngredient];
      return { tile:target, title:meta.name, detail:meta.needsChop ? "Chop first" : meta.cookTool === "pot" ? "Cook in pot" : "Add to plate" };
    }
  }
  return heat;
}

/** Enlarge the actual station in unoccupied margins. No overlay or hit area covers the board. */
export function stationInset(c: Pen, st: SkilletPublicState, focus: StationFocus,
  w: number, h: number, gutterX: number, gutterY: number, now: number, drawItem: DrawItem, active: WorkState) {
  const below = gutterY >= 76 && w >= 220;
  if (!below && (gutterX < 172 || h < 385)) return;
  const width = below ? Math.min(w-20,274) : Math.min(gutterX-14,220);
  const height = below ? Math.min(gutterY-10,87) : 79;
  const x = below ? (w-width)/2 : (gutterX-width)/2;
  const y = below ? h-(gutterY+height)/2 : h/2-height*.58;
  const size = Math.min(width*.36,height-12);
  c.save();
  c.translate(x,y);
  c.lineCap = c.lineJoin = "round";
  box(c,0,2,width,height,10,"#211712",ink);
  box(c,0,0,width,height,10,focus.urgent ? "#852f22" : "#203e35",focus.urgent ? "#ffaf63" : "#c6995d");
  c.save();
  c.translate(7,(height-size)/2);
  c.scale(size/unit,size/unit);
  surface(c,focus.tile,true);
  movingParts(c,st,focus.tile,now,drawItem,active);
  c.restore();
  const mid=(width+size+6)/2;
  text(c,focus.title,mid,height*.37,width>200 ? 16 : 13,cream,width-size-21);
  text(c,focus.detail,mid,height*.67,width>200 ? 13 : 12,"#ffdb86",width-size-21);
  c.restore();
}
