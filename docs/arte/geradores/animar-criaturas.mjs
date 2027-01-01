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
// Os quadros de passo usam a caminhada de corpo inteiro, mais abaixo.
function pose(i) {
  return {
    A: [0.45,1,0.58][i-9] ?? 0, B: [1,0.88,0.44,0.16][i-12] ?? 0,
    R: [1,0.6,0.25][i-16] ?? 0, F: [0.12,0.42,0.78,1][i-19] ?? 0,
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

function beast(draw, id, w, h, { A,B,R,F }) {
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
    const swipe=bear && front ? -22*A+34*B : 0;
    const hoof=front ? (bear?14:wolf?17:10) : (bear?69:wolf?65:61);
    draw((x,y)=>y>=waist-2 && (x<w*0.56)===front && (front?x>=hoof:x<=hoof), pivot,waist-3,
      swipe+side*F*38, 0,F*10);
  }
  draw((x,y)=>x>=neck-6 && y<waist+3, w/2,waist, tilt+R*6, 0, sink+lift*0.35);
  draw((x,y)=>x<neck+4 && y<waist+6, neck,waist-10,
    bear ? 9*A-9*B+R*12 : -bow, -B*3+R*2, sink+lift);
}

function spider(draw,id,w,h,{A,B,R,F}) {
  const hinge=Math.round(h*0.47);
  const leap=(id==="veiled-weaver"?10:7)*B;
  const drop=F*4+A-leap;
  for(const side of [-1,1]) {
    const left=side<0;
    const joint=w*(left?0.34:0.69);
    draw((x,y)=>y<hinge-3 && (x<w/2)===left,joint,hinge,
      side*(18*A-17*B+9*R-33*F),0,drop);
    draw((x,y)=>y>h*0.74 && (x<w/2)===left && x>19 && x<w-3,joint,h*0.73,
      side*(A*16-B*20+F*60),0,-leap);
  }
  draw((x,y)=>y>=hinge-7 && (y<h*0.88 || x<19),w/2,h*0.6,7*B-6*A+9*R,0,drop);
}

function humanoid(draw,id,w,h,{A,B,R,F}) {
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
      -side*F*37,0,14*F);
  }
  draw((x,y)=>y<hip+3 && !arm(x,y),w/2,hip,lean-78*F,0,sink);
  const angle=skeleton ? 20*A+67*B : (captain?54:32)*A-32*B;
  draw(arm,px,py,angle-14*R+(skeleton?93:-11)*F,(hip-py)*Math.sin(lean*rad)-F*17,sink+F*12);
}

function spirit(draw,id,w,h,{A,B,R,F}) {
  const wisp=id==="wandering-wisp";
  const drift=-A*6+B*3-R*4+F*9;
  const visible=(x,y)=>!F || ((x*1237+y*4919+(x^y)*193+x*y*37)%313)/313>F*0.86;
  if(wisp) {
    for(const side of [-1,1]) draw((x,y)=>visible(x,y) && (x<w/2)===(side<0),w/2,h*0.72,
      side*(17*A-18*B+13*R),side*F*6,drift);
  } else {
    draw((x,y)=>visible(x,y) && (x>19 || y<21 || y>33),w/2,h/2,8*A-9*B+10*R,0,drift);
    draw((x,y)=>visible(x,y) && x<=22 && y>=21 && y<=33,21,28,38*A-20*B-26*R,-3*B,drift);
  }
}

function oak(draw,id,w,h,{A,B,R,F}) {
  const rise=-5*A+7*B+23*F;
  draw((x,y)=>y>=81,63,87,0,0,0);
  draw((x,y)=>x>=31 && x<105 && y<92 && y>=12,64,84,5*A-6*B+4*R,0,rise);
  draw((x,y)=>y<25,63,25,9*A-8*B+12*R,-F*4,rise);
  draw((x,y)=>x<37 && y>=21 && y<61 && (x<31 || y<=39),34,32,50*A-43*B+20*R-44*F,0,rise);
  draw((x,y)=>x>=99 && y>=32 && y<82,101,38,-27*A+18*B-31*R+39*F,0,rise);
}

// Caminhada (quadros 1–8). Em vez de girar peças soltas, cada pixel é
// amostrado por um campo contínuo de deslocamento inteiro: cabeça, tronco,
// braços e pernas se movem sem abrir buracos nem duplicar contorno nas juntas.
const clamp = (v) => Math.max(0, Math.min(1, v));
// 0 em `from`, 1 em `to`; `from` pode ser maior que `to`.
const ramp = (v, from, to) => clamp((v-from)/(to-from));
const at = (table, k) => table[((k % table.length) + table.length) % table.length];
const wave = (k) => Math.sin(k*Math.PI/4);
const mix = (a, b, t) => [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t];
// Pé: cinco quadros apoiado, indo para trás, e três no ar, voltando à frente
// (negativo em x, pois a arte olha à esquerda). Apoiado, nunca sai do chão.
const STRIDE=[-1,-0.5,0,0.5,1,0.6,0,-0.6], LIFT=[0,0,0,0,0,0.5,1,0.5];
const foot = (k, reach, lift) => [at(STRIDE,k)*reach, -at(LIFT,k)*lift];
// Dois mergulhos por ciclo, um em cada contato.
const BOB=[0,0,-1,-1], HEAVY_BOB=[1,0,-1,-1];

function warper(pixels, w, h, stride, sheet, frame, width, height) {
  return (mask, offset) => {
    for (let y=0; y<height; y++) for (let x=0; x<width; x++) {
      const u=x-20, v=y-20;
      const [dx,dy]=offset(u,v);
      const sx=u-Math.round(dx), sy=v-Math.round(dy);
      if (sx<0 || sx>=w || sy<0 || sy>=h || !mask(sx,sy)) continue;
      const from=(sy*stride+sx)*4;
      if (pixels[from+3]) sheet.writeUInt32BE(pixels.readUInt32BE(from), (y*width*23+frame*width+x)*4);
    }
  };
}
const whole = () => true;
// Faixa de colunas da arte original, usada para separar pernas em camadas.
const columns = (from, to) => (x) => x>=from && x<to;

// Marcha lateral: posterior, dianteira do mesmo lado um quarto de ciclo
// depois, e então o outro lado. As pernas são dadas da esquerda para a direita.
function beastWalk(warp,id,w,h,k) {
  const bear=id==="forest-bear";
  const rig=bear
    ? { neck:27, centre:44, tail:66, tailBelow:44, rock:1.5, bob:HEAVY_BOB, head:[0,2,1,-1], nod:[0,2,3,1], reach:3, lift:3, order:[1,0],
        legs:[{ to:42, joint:39, full:49, phase:2 }, { to:w, joint:36, full:49, phase:0 }] }
    : { neck:24, centre:36, tail:52, tailBelow:34, rock:id==="wild-boar"?2:2.2, bob:BOB, head:[0,1,0,-1], nod:[0,2,4,2], reach:3, lift:2, order:[0,2,1,3],
        legs:[{ to:23, joint:36, full:41, phase:2 }, { to:38.5, joint:33, full:41, phase:6 },
          { to:50.5, joint:33, full:41, phase:0 }, { to:w, joint:33, full:41, phase:4 }] };
  const bob=at(rig.bob,k), slope=Math.tan(rig.rock*rad)*wave(k);
  const nod=at(rig.head,k)-bob, angle=Math.tan(at(rig.nod,k-1)*rad);
  const body=(x,y)=>{
    const head=ramp(x,rig.neck+8,rig.neck-4);
    const tail=ramp(x,rig.tail,rig.tail+6)*ramp(y,rig.tailBelow+3,rig.tailBelow-3);
    return [0, bob+slope*(x-rig.centre)+head*(nod+angle*Math.max(0,Math.min(rig.neck-x,rig.neck-6)))-tail*nod*(bear?1:2)];
  };
  // Acima da articulação todas as camadas concordam; abaixo, cada perna anda
  // sozinha sem ser cortada pela vizinha.
  for (const i of rig.order) {
    const leg=rig.legs[i];
    warp(columns(rig.legs[i-1]?.to ?? 0, leg.to),
      (x,y)=>mix(body(x,y), foot(k+leg.phase,rig.reach,rig.lift), ramp(y,leg.joint,leg.full)));
  }
}

// Patas de cima e de baixo alternam em dois grupos; o abdômen atrasa um quadro.
function spiderWalk(warp,id,w,h,k) {
  const veiled=id==="veiled-weaver";
  const rig=veiled
    ? { waist:38, hinge:18, knee:8, arches:[0,23,39,56,w], ground:[37,45], tips:[0,28,w,w] }
    : { waist:34, hinge:16, knee:7, arches:[0,22,37,53,w], ground:[38,46], tips:[0,24,58,w] };
  const trunk=(j)=>[at([0,0,1,1],j-1), at(HEAVY_BOB,j)];
  const body=(x)=>mix(trunk(k), trunk(k-1), ramp(x,rig.waist-4,rig.waist+4));
  const middle=28;
  // Joelhos: as quatro patas arqueadas, em fases alternadas. A passagem entre
  // vizinhas é gradual, pois elas se tocam na base.
  const knees=[0,4].map((phase)=>foot(k+phase,2,3));
  warp((x,y)=>y<middle,(x,y)=>{
    const share=rig.arches.slice(1,-1).reduce((sum,edge,i)=>sum+(i%2 ? -1 : 1)*ramp(x,edge-3,edge+3),0);
    const knee=mix(knees[0],knees[1],share);
    const top=ramp(y,rig.hinge,rig.knee), [dx,dy]=body(x);
    return [dx+knee[0]*top, dy+knee[1]*top];
  });
  // Pontas no chão: dianteira (junto às presas) e duas traseiras.
  [0,4,2].forEach((phase,i)=>{
    warp((x,y)=>y>=middle && columns(rig.tips[i],rig.tips[i+1])(x),
      (x,y)=>mix(body(x), foot(k+phase,2,2), ramp(y,rig.ground[0],rig.ground[1])));
  });
}

// Tronco balança e inclina para a frente, a cabeça segue um quadro depois e o
// braço armado gira no ombro, contrário à perna que avança.
function humanoidWalk(warp,id,w,h,k) {
  const rig={
    "bandit-lurker": { hip:37, sole:52, split:33, neck:19, head:[13,48], shoulder:[25,24], reach:3, lift:3,
      bob:BOB, swing:11, lean:2.5, lag:1 },
    "outlaw-captain": { hip:41, sole:58, split:38, neck:23, head:[20,52], shoulder:[32,24], reach:3, lift:2,
      bob:HEAVY_BOB, swing:8, lean:2, lag:1 },
    "bone-warden": { hip:39, sole:55, split:29, under:3, neck:18, head:[14,32], shoulder:[27,23], reach:3, lift:3,
      bob:BOB, swing:8, lean:3, lag:2 },
  }[id];
  const skeleton=id==="bone-warden";
  const [px,py]=rig.shoulder;
  const lean=(j)=>Math.tan(rig.lean*(0.5+0.5*Math.cos((j-1)*Math.PI/2))*rad);
  const torso=(y,j)=>[-lean(j)*Math.max(0,rig.hip-y), at(rig.bob,j)];
  const angle=rig.swing*Math.cos((k-1)*Math.PI/4)*rad;
  const turn=(x,y)=>[(x-px)*(Math.cos(angle)-1)-(y-py)*Math.sin(angle),
    (x-px)*Math.sin(angle)+(y-py)*(Math.cos(angle)-1)];
  const body=(x,y,phase)=>{
    const head=ramp(y,rig.neck+3,rig.neck-2)*(x>=rig.head[0] && x<rig.head[1] ? 1 : 0);
    const offset=mix(torso(y,k), torso(y,k-rig.lag), head);
    // Ossos soltos: o crânio chacoalha de um lado para o outro.
    if (skeleton) offset[0]+=head*at([0,1,0,-1],k);
    return mix(offset, foot(k+phase,rig.reach,rig.lift), ramp(y,rig.hip,rig.sole));
  };
  // Perna de trás primeiro. `under` a estende por baixo da dianteira onde há
  // pano na virilha; sem pano, a sobreposição repetiria pixels soltos.
  const legs=[[4,columns(rig.split-(rig.under ?? 0),w)],[0,columns(0,rig.split)]];
  if (!skeleton) {
    for (const [phase,mask] of legs) warp(mask,(x,y)=>{
      const [dx,dy]=body(x,y,phase), [tx,ty]=turn(x,y);
      const arm=ramp(x,px-1,px-11)*ramp(y,rig.hip,rig.hip-5);
      return [dx+tx*arm, dy+ty*arm];
    });
    return;
  }
  // A espada é apoiada no chão em repouso; na marcha é erguida e balança
  // inteira, e o antebraço acompanha até o ombro.
  // Última coluna da espada por faixa de linhas: [até a linha, coluna].
  const blade=[[17,12],[23,14],[30,11],[33,12],[54,13],[55,12],[56,11],[59,10],[h,11]];
  const sword=(x,y)=>x<=blade.find(([row])=>y<=row)[1];
  const carried=(x,y)=>{
    const [tx,ty]=turn(x,y), [dx,dy]=torso(Math.min(y,30),k);
    return [dx+tx, dy+ty-4];
  };
  for (const [phase,mask] of legs) warp((x,y)=>mask(x) && !sword(x,y),(x,y)=>{
    const hand=ramp(x,px-2,16)*ramp(y,15,19)*ramp(y,34,30);
    return mix(body(x,y,phase), carried(x,y), hand);
  });
  // A rotação é avaliada no destino; com ângulo pequeno basta para a lâmina.
  warp(sword,carried);
}

// Flutuam: onda vertical, com pontas, cabelo, braço e trapos atrasados.
function spiritWalk(warp,id,w,h,k) {
  const FLOAT=[0,-1,-2,-1,0,1,2,1];
  const float=at(FLOAT,k), late=(j)=>at(FLOAT,k-j)-float;
  if (id==="wandering-wisp") {
    warp(whole,(x,y)=>{
      if (x>=37 || (x>=34 && y<20)) return [0, at(FLOAT,k-3)];
      const tip=ramp(y,32,8);
      return [2.4*wave(k-2-x/9)*tip, float+late(2)*0.7*tip];
    });
    return;
  }
  warp(whole,(x,y)=>{
    const hair=ramp(x,35,43), arm=ramp(x,24,12)*ramp(y,18,23)*ramp(y,44,38), cloth=ramp(y,34,60);
    return [wave(k-2)*(2.4*cloth+1.4*hair*(1-cloth)), float+late(2)*(hair+arm)+2*wave(k-3)*arm];
  });
}

// Lento e maciço: tronco inclina, a copa chega atrasada, os braços se opõem e
// as raízes laterais se erguem em turnos; as do meio sustentam o chão.
function oakWalk(warp,id,w,h,k) {
  const lean=(j)=>2.4*wave(j-1);
  const bob=at(HEAVY_BOB,k);
  warp(whole,(x,y)=>{
    const crown=ramp(y,32,22);
    const height=ramp(y,100,30);
    let dx=lean(k)*height, dy=bob;
    dx+=crown*(lean(k-2)-lean(k)+2*wave(k-3));
    dy+=crown*(at(HEAVY_BOB,k-2)-bob);
    const left=ramp(x,50,24)*ramp(y,18,30)*ramp(y,78,66);
    const right=ramp(x,97,108)*ramp(y,28,42)*ramp(y,92,82);
    dx+=(left+right)*2*wave(k-2);
    dy+=(left-right)*3*wave(k-1);
    const side=x<76 ? { share:ramp(x,62,54), phase:0 } : { share:ramp(x,90,98), phase:4 };
    const root=mix([0,0], foot(k+side.phase,3,3), side.share);
    return mix([dx,dy], root, ramp(y,84,106));
  });
}

const walks=new Map([[beast,beastWalk],[spider,spiderWalk],[humanoid,humanoidWalk],[spirit,spiritWalk],[oak,oakWalk]]);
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
    } else if (i<=8) walks.get(rig)(warper(pixels,w,h,stride,sheet,i,width,height),id,w,h,i-1);
    else rig(painter(pixels,w,h,stride,sheet,i,width,height),id,w,h,pose(i));
  }
  execFileSync("magick",["-size",width*23+"x"+height,"-depth","8","rgba:-","-strip","PNG32:"+join(output,id+".png")],{input:sheet});
}
writeFileSync(join(output,"frames.json"),JSON.stringify(sizes,null,2)+"\n");
