// Keep the protocol's symbols as keys. Canvas tiles and React controls use identical outlines.
type Layer = readonly [string, string, string?];
const ink = "#392723";
const white = "#fff9e8";
const leaf = "#62974e";
const gold = "#ffbf4e";
const red = "#e5573d";
const blue = "#81c5db";
const circle = (x: number, y: number, r: number) =>
  `M${x-r} ${y}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0`;
const dot = (x: number, y: number, r = 1, color = ink): Layer => [circle(x,y,r), color, "none"];
const line = (d: string, color = ink): Layer => [d,"none",color];
const leaves: Layer = ["M12 7Q5 8 5 4Q9 3 11 5Q11 2 14 2L14 5Q17 3 19 5Q18 8 13 7L11 10Z",leaf];
const bowl: Layer = ["M2 10H22Q21 19 15 20H9Q3 18 2 10Z","#d56940"];
const plate: Layer = [circle(12,12,9),white];
const bun: Layer = ["M2 11Q2 3 12 3Q22 3 22 11Z","#ea9e44"];
const marks: Record<string, Layer[]> = {
  "🍅": [[circle(12,13,9),red],leaves,line("M6 14q0-2 2-3",white)],
  "🌿": [["M11 19Q3 19 2 11Q10 10 11 19ZM12 13Q5 11 6 4Q13 4 12 13ZM13 18Q14 10 22 10Q22 18 13 18ZM13 11Q12 3 18 2Q20 9 13 11Z",leaf],line("M11 22L13 10")],
  "🧀": [["M2 12L15 4Q21 6 22 11V20H2Z",gold],line("M2 12H22"),dot(7,16,1.7,"#b66019"),dot(15,9,1.3,"#b66019"),dot(18,16,2,"#b66019")],
  "🥖": [["M3 21C-1 16 14-2 20 3C26 8 8 25 3 21Z","#dda04d"],line("M6 11l4 4M10 7l4 4M15 4l3 3",white)],
  "🍄": [["M10 10L7 19Q12 23 17 19L14 10Z",white],["M2 13Q1 4 12 3Q23 4 22 13Q12 16 2 13Z","#c4593a"],dot(8,9,2,white),dot(15,7,1.6,white),dot(18,11,1,white)],
  "🥚": [["M12 2C5 2-2 22 12 22S19 2 12 2Z","#f6ddbc"],line("M8 12q0-3 3-5",white)],
  "🧄": [["M9 8L10 2H13L15 8C26 10 22 23 12 20C1 23-2 10 9 8Z",white],line("M10 10Q6 16 10 20M14 10Q18 16 14 20","#b18481")],
  "🍝": [plate,["M4 15Q4 7 9 8Q12 3 15 7Q21 8 20 15Z",gold],line("M7 13Q7 9 11 10M12 13Q14 8 17 12","#af591c"),dot(12,7,2.5,red)],
  "🐟": [["M6 12C10 3 19 5 22 12C18 19 9 20 6 12L2 17V7Z",blue],line("M15 7Q12 11 15 17"),dot(17.5,11)],
  "🍓": [["M4 11Q4 5 12 5Q21 5 20 11Q17 21 12 22Q6 20 4 11Z","#d94549"],leaves,dot(8,12,1,white),dot(15,12,1,white),dot(11,17,1,white)],
  "🥛": [["M8 3H16V7L19 11V21H5V11L8 7Z",white],["M5 12H19V18H5Z",blue],line("M8 6H16")],
  "🍫": [["M3 6L16 2L21 18L8 22Z","#945441"],line("M10 5L14 19M5 11L17 7M7 16L19 12","#4e251e")],
  "🍞": [["M5 11C-4 0 28 0 19 11V21H5Z","#dd9142"],["M8 11C2 5 22 5 16 11V18H8Z","#ffe1a4","none"]],
  "🥩": [["M2 13Q3 6 12 4C23 0 26 16 17 16Q13 15 9 20Q2 23 2 13Z","#c44d46"],line("M6 11Q11 11 13 7M7 15L10 14",white),[circle(17,9,2.7),white]],
  "🥬": [["M7 21C2 14-2 7 5 6Q8-1 14 5Q22 2 21 10Q23 17 7 21Z","#80b950"],line("M7 20L15 8M10 16L17 14M12 12L8 8",white)],
  "🧅": [["M11 2Q12 6 18 9C29 25-1 25 5 11Q11 6 11 2Z","#c28aba"],line("M11 9Q6 16 11 20M14 10Q18 16 14 20",white)],
  "🍚": [["M3 11Q2 6 7 7Q10 1 15 5Q22 4 21 11Z",white],bowl,line("M6 13H18",white)],
  "🟩": [["M4 5L18 2L21 18L7 22Z","#39634c"],line("M8 9L16 7M10 13L16 11","#95bc77")],
  "🥒": [["M4 21C-1 17 13 5 16 3Q24 2 20 10L10 21Q6 23 4 21Z",leaf],[circle(7,17,4),"#cef3a0"],dot(7,17)],
  "🫓": [[circle(12,12,10),"#ebc98e"],dot(8,8,2,"#bb7943"),dot(16,11,1.4,"#bb7943"),dot(10,16,1.6,"#bb7943")],
  "🍳": [["M12 12L21 3",ink,"#683b2f"],[circle(10,14,8),"#62534e"],[circle(10,14,6),white],dot(11,13,3,gold)],
  "🍔": [bun,["M3 15H21Q21 21 18 21H6Q3 21 3 15Z",gold],["M2 11H22V16H2Z","#8d4833"],line("M3 11L9 13L13 11L18 13L21 11","#a7da63"),dot(8,7,1,white),dot(15,6,1,white)],
  "🥪": [["M2 12L12 3L22 12V19H2Z","#eabd74"],line("M3 13H21",leaf),line("M4 16H20",red)],
  "🥘": [line("M2 11H22"),["M4 10Q7 4 20 10V15Q12 23 4 15Z",gold],dot(9,10,2,red),dot(15,10,2,leaf),line("M4 13H20")],
  "🍜": [line("M9 8L19 2M12 9L22 4"),[circle(8,10,4),white],bowl,line("M12 9Q14 12 13 16M16 9V14",gold)],
  "🍱": [["M2 5H22V19H2Z",red],["M4 7H12V17H4Z",white],dot(8,12,2,red),dot(17,10,2,leaf),dot(17,15,2,gold)],
  "🍮": [["M2 17Q12 13 22 17Q12 24 2 17Z",white],["M5 16L8 6H16L19 16Q12 19 5 16Z",gold],["M7 8Q12 1 17 8V11L14 9L10 11Z","#ad532a"]],
  "🧁": [["M4 12H20L17 21H7Z",gold],line("M10 15V18M14 15V18"),["M4 13Q1 9 6 8Q4 5 10 5L13 2Q19 4 18 8Q23 10 20 13Z","#eda4a0"],dot(10,8,1,white)],
  "🍲": [bowl,line("M8 7Q5 4 8 2M15 7Q12 4 15 2"),line("M6 14H18",white)],
  "🍣": [["M4 10H20V18Q12 21 4 18Z",white],["M2 13Q1 3 12 5Q23 3 22 13Z","#ef785e"],line("M7 8l3 3M13 7l4 4",white)],
  "🍙": [["M3 15L9 4Q12 1 15 4L21 15Q24 20 19 21H5Q0 20 3 15Z",white],["M9 13H15V21H9Z","#345541"]],
  "🍕": [["M3 6Q11 0 21 6L13 22Z",gold],line("M4 7Q11 3 20 7","#bb612e"),dot(10,9,2,red),dot(14,14,2,red)],
  "🥧": [bun,bowl,line("M7 9L12 4M13 9L17 5")],
  "🍰": [["M3 11L16 5L21 10V20H3Z",white],line("M4 15H20",red),[circle(14,5,3),red]],
  "🍨": [[circle(9,10,6),"#ed958e"],[circle(16,9,5),white],bowl],
  "🧇": [[circle(12,12,10),gold],line("M8 5V19M15 5V19M5 8H19M5 15H19","#a45528")],
  "🔥": [["M12 2Q21 9 20 15C18 25 2 23 4 13L8 7L9 12Q14 8 12 2Z",red],["M12 12Q20 22 12 21Q6 21 12 12Z",gold,"none"]],
  "🔪": [["M2 19Q9 19 16 12L12 8Z","#c4d6dd"],["M12 8L18 2L22 6L16 12Z","#975236"]],
  "🫧": [[circle(9,14,7),blue],[circle(16,7,5),"#b7e8ee"],dot(7,12,2,white),dot(15,6,1.2,white)],
  "🏃": [[circle(15,4,2.5),gold],["M12 8L16 9L13 15L9 13Z","#70bb91"],line("M12 8L7 9L5 12M16 10L18 13L21 10M9 13L7 17H2M12 15L16 17V22","#ba723b")],
  "🍽": [plate,[circle(12,12,6),"#d3e4e7"]],
  "🧯": [["M7 9Q12 6 17 9V21H7Z",red],line("M12 8V4L18 2M10 4Q4 3 3 10M9 4H16"),line("M9 14H15",white)],
  "🎯": [[circle(12,12,10),red],[circle(12,12,7),white],dot(12,12,4,red)],
  "🔔": [["M3 18Q6 14 6 10Q12-2 18 10Q18 14 21 18Z",gold],line("M10 21H14M12 3V5")],
  "💨": [line("M2 10H14Q21 10 18 6Q15 3 13 6M3 14H18Q23 14 21 18Q18 21 16 18",blue)],
  "⚠": [["M2 20L12 2L22 20Z",gold],line("M12 8V13"),dot(12,16)],
  "➡": [["M2 9H13V4L22 12L13 20V15H2Z",gold]],
  "🗑": [["M5 7H19L17 21H7Z","#a2afb5"],line("M3 5H21M9 3H15M10 10V17M14 10V17")],
  "🎙": [["M9 5Q12 0 15 5V12Q12 17 9 12Z","#78d795"],line("M5 11Q12 24 19 11M12 17V22","#579b82")],
  "🧹": [line("M11 13L20 3"),["M2 18L9 10L14 14L10 22Z",gold],line("M7 12L13 17M8 17L6 20",ink)],
  "✨": [["M10 4Q11 12 18 13Q11 14 10 22Q8 14 2 13Q9 12 10 4Z",gold],["M18 1L19 5L23 6L19 7L18 11L17 7L13 6L17 5Z",gold]],
  "💀": [plate,dot(8,11,2.2),dot(16,11,2.2),line("M10 16L14 16")],
};
function layers(symbol: string) {
  const key = symbol.replace(/\uFE0F/g, "");
  return marks[key];
}

export function KitchenMark({ symbol, label }: { symbol: string; label?: string }) {
  const paths = layers(symbol);
  if (!paths) return <span>{symbol}</span>;
  return (
    <svg viewBox="0 0 24 24" className="kitchen-mark" aria-hidden={!label} aria-label={label} role={label ? "img" : undefined}
      strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round">
      {paths.map(([d,fill,stroke],i) => <path key={i} d={d} fill={fill} stroke={stroke ?? ink} />)}
    </svg>
  );
}

// Only substitute known symbols in server-generated notices. Player chat stays verbatim.
export function KitchenMessage({ text }: { text: string }) {
  return <>{text.split(/(\p{Extended_Pictographic}\uFE0F?)/u).map((part, index) =>
    index % 2 && layers(part) ? <KitchenMark key={index} symbol={part} /> : part
  )}</>;
}

const cachedPaths = new Map<string, Path2D>();
export function paintKitchenMark(ctx: CanvasRenderingContext2D, symbol: string, x: number, y: number, size: number) {
  const paths = layers(symbol);
  if (!paths) return ctx.fillText(symbol,x,y);
  ctx.save();
  ctx.translate(x - size / 2, y - size / 2);
  ctx.scale(size/24, size/24);
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.lineWidth = 1.55;
  for (const [d,fill,stroke] of paths) {
    let path = cachedPaths.get(d);
    if (!path) cachedPaths.set(d, path = new Path2D(d));
    if (fill !== "none") { ctx.fillStyle = fill; ctx.fill(path); }
    if (stroke !== "none") { ctx.strokeStyle = stroke ?? ink; ctx.stroke(path); }
  }
  ctx.restore();
}
