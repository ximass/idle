/** Monta os quadros de combate a partir dos sprites v2. Coordenadas da arte original, olhando à esquerda. */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const source = fileURLToPath(new URL("../../../apps/web/src/assets/combat/creatures-v2/", import.meta.url));
const output = join(source, "motion");
mkdirSync(output, { recursive: true });
const sizes = {};
const magick = (...args) => execFileSync("magick", args);
const rad = Math.PI / 180;

// 0 repouso, 1–8 passo, 9–15 ataque, 16–18 reação e 19–22 queda.
// A = preparação, B = extensão, R = recuo, F = queda. Os apoios alternam
// pela distância no Phaser; o gerador não consulta o relógio do combate.
function pose(i) {
  return {
    A: [0.45,1,0.58][i-9] ?? 0, B: [1,0.88,0.44,0.16][i-12] ?? 0,
    R: [1,0.6,0.25][i-16] ?? 0, F: [0.12,0.42,0.78,1][i-19] ?? 0,
    step: i >= 1 && i <= 8 ? Math.sin((i-0.5)*Math.PI/4) : 0,
  };
}

function polygon(points) {
  return (x,y) => {
    let inside = false;
    for (let i=0,j=points.length-1; i<points.length; j=i++) {
      const [a,b]=points[i], [c,d]=points[j];
      if ((b>y)!==(d>y) && x<(c-a)*(y-b)/(d-b)+a) inside=!inside;
    }
    return inside;
  };
}

// Cada peça roda sobre uma articulação. A amostragem inversa mantém o
// contorno de um pixel e a paleta, inclusive nas diagonais.
function painter(pixels, w, h, stride, sheet, frame, width, height) {
  return (mask, px=0, py=0, angle=0, dx=0, dy=0) => {
    const cos=Math.cos(angle*rad), sin=Math.sin(angle*rad);
    for (let y=0; y<height; y++) for (let x=0; x<width; x++) {
      const u=x-20-px-dx, v=y-20-py-dy;
      const sx=Math.round(px+u*cos+v*sin), sy=Math.round(py-u*sin+v*cos);
      if (sx<0 || sx>=w || sy<0 || sy>=h || !mask(sx,sy)) continue;
      const at=(sy*stride+sx)*4;
      if (pixels[at+3]) sheet.writeUInt32BE(pixels.readUInt32BE(at), (y*width*23+frame*width+x)*4);
    }
  };
}

function beast(draw, id, w, h, { A,B,R,F,step }) {
  const bear=id==="forest-bear", wolf=id==="wild-wolf";
  const force=id==="ancient-tusk" ? 1.22 : id==="bristleback-boar" ? 1.1 : 1;
  const waist=bear ? 36 : wolf ? 29 : 31;
  const neck=bear ? 26 : wolf ? 29 : 25;
  const bow=force*(A*12-B*13)+R*15-F*6;
  const sink=F*(h-waist-6);
  const lift=bear ? -6*A : 3*A;
  const tilt=bear ? 10*A-7*B : -4*A+4*B;
  for (const side of [-1,1]) {
    const front=side===-1;
    const pivot=front ? neck+4 : w-17;
    const swing=side*step*18;
    const swipe=bear && front ? -22*A+34*B : 0;
    const hoof=front ? (bear?14:wolf?17:10) : (bear?69:wolf?65:61);
    draw((x,y)=>y>=waist-2 && (x<w*0.56)===front && (front?x>=hoof:x<=hoof), pivot,waist-3,
      swing+swipe+side*F*38, 0,-Math.max(0,side*step)*3+F*10);
  }
  draw((x,y)=>x>=neck-6 && y<waist+3, w/2,waist, tilt+R*6, 0, sink+lift*0.35);
  draw((x,y)=>x<neck+4 && y<waist+6, neck,waist-10,
    bear ? 9*A-9*B+R*12 : -bow, -B*3+R*2, sink+lift);
}

function spider(draw,id,w,h,{A,B,R,F,step}) {
  const hinge=Math.round(h*0.47);
  const leap=(id==="veiled-weaver"?10:7)*B;
  const drop=F*4+A-leap;
  for(const side of [-1,1]) {
    const left=side<0;
    const joint=w*(left?0.34:0.69);
    draw((x,y)=>y<hinge-3 && (x<w/2)===left,joint,hinge,
      side*(18*A-17*B+9*R+step*9-33*F),0,drop);
    draw((x,y)=>y>h*0.74 && (x<w/2)===left && x>19 && x<w-3,joint,h*0.73,
      side*(A*16-B*20+F*60)+step*17,0,-leap-2*Math.max(0,step*side));
  }
  draw((x,y)=>y>=hinge-7 && (y<h*0.88 || x<19),w/2,h*0.6,7*B-6*A+9*R,0,drop);
}

function humanoid(draw,id,w,h,{A,B,R,F,step}) {
  const skeleton=id==="bone-warden", captain=id==="outlaw-captain";
  const hip=h-21;
  const [px,py,arm]=skeleton
    ? [25,23,polygon([[0,0],[15,0],[15,20],[26,18],[28,26],[16,32],[18,61],[0,62]])]
    : captain ? [31,23,polygon([[0,0],[22,0],[22,21],[33,19],[34,26],[21,34],[0,35]])]
    : [23,22,polygon([[0,0],[12,0],[12,22],[25,20],[25,25],[19,31],[0,34]])];
  const lean=A*9-B*11+R*12;
  const sink=F*14;
  for(const side of [-1,1]) {
    draw((x,y)=>y>=hip-2 && (x<w/2)===(side<0) && !arm(x,y),w/2,hip,
      side*(15*step-F*37),0,-Math.max(0,step*side)*3+14*F);
  }
  draw((x,y)=>y<hip+3 && !arm(x,y),w/2,hip,lean-78*F,0,sink);
  const angle=skeleton ? 20*A+67*B : (captain?54:32)*A-32*B;
  draw(arm,px,py,angle-14*R+(skeleton?93:-11)*F,(hip-py)*Math.sin(lean*rad)-F*17,sink+F*12);
}

function spirit(draw,id,w,h,{A,B,R,F,step}) {
  const wisp=id==="wandering-wisp";
  const drift=step*3-A*6+B*3-R*4+F*9;
  const visible=(x,y)=>!F || ((x*1237+y*4919+(x^y)*193+x*y*37)%313)/313>F*0.86;
  if(wisp) {
    for(const side of [-1,1]) draw((x,y)=>visible(x,y) && (x<w/2)===(side<0),w/2,h*0.72,
      side*(17*A-18*B+13*R+step*6),side*F*6,drift);
  } else {
    draw((x,y)=>visible(x,y) && (x>19 || y<21 || y>33),w/2,h/2,8*A-9*B+10*R,0,drift);
    draw((x,y)=>visible(x,y) && x<=22 && y>=21 && y<=33,21,28,38*A-20*B-26*R,-3*B,drift);
  }
}

function oak(draw,id,w,h,{A,B,R,F,step}) {
  const rise=step*2-5*A+7*B+23*F;
  draw((x,y)=>y>=81,63,87,0,0,0);
  draw((x,y)=>x>=31 && x<105 && y<92 && y>=12,64,84,5*A-6*B+4*R,0,rise);
  draw((x,y)=>y<25,63,25,4*step+9*A-8*B+12*R,-F*4,rise);
  draw((x,y)=>x<37 && y>=21 && y<61 && (x<31 || y<=39),34,32,50*A-43*B+20*R-44*F,0,rise);
  draw((x,y)=>x>=99 && y>=32 && y<82,101,38,-27*A+18*B-31*R+39*F,0,rise);
}

const rigs={
  "wild-wolf":beast,"wild-boar":beast,"bristleback-boar":beast,"ancient-tusk":beast,"forest-bear":beast,
  "giant-spider":spider,"veiled-weaver":spider,"bandit-lurker":humanoid,"outlaw-captain":humanoid,
  "bone-warden":humanoid,"wandering-wisp":spirit,"grieving-banshee":spirit,"hollow-oak-guardian":oak,
};
for (const [id,rig] of Object.entries(rigs)) {
  const wolf=id==="wild-wolf";
  const path=join(source,(wolf?"wolf-motion":id)+".png");
  const [stride,h]=magick("identify","-format","%w %h",path).toString().split(" ").map(Number);
  const w=wolf?stride/16:stride;
  const pixels=magick(path,"-alpha","on","-depth","8","rgba:-");
  const width=w+40, height=h+20;
  sizes[id]={frameWidth:width,frameHeight:height};
  const sheet=Buffer.alloc(width*23*height*4);
  for (let i=0;i<23;i++) {
    if (i===0 || (wolf && i<16)) {
      for(let y=0;y<h;y++) {
        const at=(y*stride+i*w)*4;
        pixels.copy(sheet,((y+20)*width*23+i*width+20)*4,at,at+w*4);
      }
    } else rig(painter(pixels,w,h,stride,sheet,i,width,height),id,w,h,pose(i));
  }
  execFileSync("magick",["-size",width*23+"x"+height,"-depth","8","rgba:-","-strip","PNG32:"+join(output,id+".png")],{input:sheet});
}
writeFileSync(join(output,"frames.json"),JSON.stringify(sizes,null,2)+"\n");
