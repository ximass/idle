/** Produz corpos equipáveis diretamente dos quadros aprovados, sem pintar armas nos corpos. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../../../apps/web/src/', import.meta.url));
const assets = join(web, 'assets');
const base = join(assets, 'characters');
const layout = JSON.parse(readFileSync(join(web, 'content/hero-art-layout.json'), 'utf8'));

function read(path) {
  const [w,h] = execFileSync('magick', ['identify','-format','%w %h',path]).toString().split(' ').map(Number);
  return { w, h, rgba: execFileSync('magick',[path,'-alpha','on','-depth','8','rgba:-']) };
}
function write(path, { w,h,rgba }) {
  mkdirSync(dirname(path), { recursive:true });
  execFileSync('magick',['-size',`${w}x${h}`,'-depth','8','rgba:-','-strip',`PNG32:${path}`],{input:rgba});
}
const blank = (w=64,h=64) => ({ w,h,rgba:Buffer.alloc(w*h*4) });
const at = ({ w }, x,y) => (y*w+x)*4;
const ink = 0x211820ff;
function plot(image, x,y,color) {
  if (x>=0 && y>=0 && x<image.w && y<image.h) image.rgba.writeUInt32BE(color, at(image,x,y));
}
function poly(image, points, color) {
  for(let y=0;y<image.h;y++) for(let x=0;x<image.w;x++) {
    let inside=false;
    for(let i=0,j=points.length-1;i<points.length;j=i++) {
      const [ax,ay]=points[i], [bx,by]=points[j];
      if (((ay>y+.5)!==(by>y+.5)) && x+.5<(bx-ax)*(y+.5-ay)/(by-ay)+ax) inside=!inside;
    }
    if(inside) plot(image,x,y,color);
  }
}
const erase = (image, points) => poly(image,points,0);
function glove(image,[x,y],dark,light) {
  poly(image,[[x-2,y-3],[x+2,y-3],[x+4,y-1],[x+3,y+3],[x-2,y+3],[x-4,y]],ink);
  poly(image,[[x-2,y-2],[x+2,y-2],[x+3,y-1],[x+2,y+2],[x-2,y+2],[x-3,y]],dark);
  plot(image,x,y-1,light); plot(image,x+1,y-1,light); plot(image,x+2,y,light);
}
// Máscaras em coordenadas do primeiro quadro aprovado. Apenas as ferramentas,
// armas e o escudo que vieram ilustrados são apagados; mãos são reconstruídas.
const remove = {
  paladin: [
    [[39,28],[49,26],[55,33],[56,49],[48,54],[40,48]],
    [[16,47],[21,46],[29,51],[30,56],[21,60],[15,56]]
  ],
  mage: [[[45,15],[58,14],[56,61],[42,61],[42,39],[46,34],[43,34]]],
  rogue: [[[17,43],[22,44],[20,48],[17,54],[12,54],[12,47]],[[44,40],[53,42],[58,51],[57,55],[52,54],[45,46]]],
  warrior: [[[46,22],[62,21],[63,43],[54,47],[43,44],[41,42],[43,37],[39,37],[32,42],[27,44],[25,41],[31,36],[44,29]]],
  archer: [[[43,17],[58,18],[58,57],[41,57],[42,45],[44,36]],[[14,19],[25,19],[26,28],[22,33],[15,30]]],
  cleric: [[[41,9],[56,8],[56,63],[42,63],[42,39],[43,36],[40,27]]],
};
const colors = {
  paladin:[0x433850ff,0x8a735aff], mage:[0xa0694eff,0xf3bc81ff], rogue:[0x5a3b30ff,0xad7a53ff],
  warrior:[0x503837ff,0xa67a64ff], archer:[0x79533bff,0xd7a072ff], cleric:[0xa27547ff,0xe6bc82ff],
};
const swingMask = {
  paladin:[[20,31],[25,33],[24,42],[24,48],[20,50],[14,47],[15,41]],
  mage:[[37,30],[42,31],[47,32],[49,36],[47,40],[42,41],[38,38]],
  rogue:[[36,30],[44,34],[49,39],[50,43],[46,46],[41,43],[38,39]],
  warrior:[[37,26],[49,25],[54,29],[52,34],[43,37],[38,36]],
  archer:[[36,30],[42,33],[48,37],[49,42],[45,46],[40,44],[37,40]],
  cleric:[[36,29],[42,29],[48,31],[49,35],[45,39],[40,39],[36,35]],
};
const woolBlue=[0x21182aff,0x32283fff,0x4c4a74ff,0x777c9aff,0xb3a7a0ff];
const woolRed=[0x211820ff,0x372830ff,0x60434aff,0x885b5aff,0xbb8070ff];
function softenPlate(image,id) {
  if(id!=='paladin' && id!=='warrior') return;
  for(let y=13;y<59;y++) for(let x=7;x<52;x++) {
    const i=at(image,x,y), [r,g,b,a]=image.rgba.subarray(i,i+4);
    if(!a || (id==='paladin' && (b>r*1.2 || (r>g*1.22 && g>b*1.17)))) continue;
    if(Math.max(r,g,b)-Math.min(r,g,b)>54 || r<52) continue;
    const level=Math.min(4,Math.round((r+g+b)/160));
    image.rgba.writeUInt32BE((id==='paladin'?woolBlue:woolRed)[level],i);
  }
}
function tile(atlas) {
  const image=blank();
  for(let y=0;y<64;y++) atlas.rgba.copy(image.rgba,at(image,0,y),at(atlas,0,y),at(atlas,64,y));
  return image;
}

function silhouette(id, anchors) {
  const body=tile(read(join(base,`${id}-v2.png`)));
  for(const points of remove[id]) erase(body,points);
  // Pontos antes escondidos pelo escudo/cabo, reconstruídos em tecido e couro.
  if(id==='paladin') {
    poly(body,[[35,31],[40,30],[45,34],[45,40],[40,43],[35,39]],ink);
    poly(body,[[36,32],[40,32],[43,34],[43,39],[40,41],[36,38]],0x53567aff);
    poly(body,[[23,48],[29,48],[30,52],[26,57],[21,58],[19,55]],ink);
    poly(body,[[23,49],[27,49],[28,52],[25,56],[21,57],[21,54]],0x595575ff);
  }
  if(id==='warrior') {
    poly(body,[[36,30],[42,28],[49,27],[51,31],[48,34],[44,35],[39,39],[36,37]],ink);
    poly(body,[[37,31],[42,30],[48,29],[48,32],[43,34],[39,37],[37,35]],0x775251ff);
    poly(body,[[25,39],[31,38],[36,40],[36,43],[29,44],[25,43]],0x74474bff);
    poly(body,[[30,35],[36,34],[40,37],[37,41],[32,41],[29,39]],0x53333dff);
  }
  if(id==='archer') {
    poly(body,[[20,30],[24,24],[26,26],[26,34],[21,37],[19,34]],ink);
    poly(body,[[21,30],[24,27],[25,29],[25,33],[21,35]],0x566037ff);
  }
  softenPlate(body,id);
  for(const point of [anchors.hand,anchors.offHand]) glove(body,point,...colors[id]);
  // A borracha dos acessórios pode deixar poucos pixels órfãos no contorno.
  // Mantém o componente conectado ao tronco; contato diagonal conta como conexão.
  const visited=new Set();
  const queue=[[anchors.center,40]];
  for(let i=0;i<queue.length;i++) {
    const [x,y]=queue[i];
    if(x<0 || x>=64 || y<0 || y>=64) continue;
    const p=at(body,x,y);
    if(visited.has(p) || !body.rgba[p+3]) continue;
    visited.add(p);
    for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++) if(dx||dy) queue.push([x+dx,y+dy]);
  }
  if(visited.size<300) throw Error(`Região central não encontrada: ${id}`);
  for(let i=0;i<body.rgba.length;i+=4) if(!visited.has(i)) body.rgba.fill(0,i,i+4);
  return body;
}
const face = {
  paladin: [33,22,9,10], mage: [29,21,10,11], rogue: [32,20,9,7],
  warrior: [30,19,10,12], archer: [30,18,10,12], cleric: [30,21,10,11],
};
const headFit = {
  paladin: [15,12,29,20], mage: [16,9,28,24], rogue: [24,13,20,18],
  warrior: [24,13,21,18], archer: [22,12,21,19], cleric: [21,14,22,18],
};
const handsClear = ({ hand, offHand }, x,y) => [hand,offHand].some(([hx,hy]) => Math.abs(x-hx)<=4 && Math.abs(y-hy)<=3);
const legsStart = 45;
function locomotionLower(id, x,y) {
  const kind=layout[id];
  return y>=legsStart && !handsClear(kind,x,y);
}
const bodyImages = new Map();
function material(source) {
  const colors = new Set();
  for(let i=0;i<source.rgba.length;i+=4) if(source.rgba[i+3]===255) {
    colors.add(source.rgba.readUInt32BE(i));
  }
  const luma = (rgba) => (rgba>>>24) * .27 + ((rgba>>>16)&255) * .62 + ((rgba>>>8)&255) * .11;
  const sorted=[...colors].sort((a,b)=>luma(a)-luma(b));
  return [.04,.27,.51,.74,.94].map((fraction)=>sorted[Math.round((sorted.length-1)*fraction)]??ink);
}
function fittedArmor(source, id, cls, slot, far = false) {
  const canvas=blank(), hero=bodyImages.get(cls), art=layout[cls];
  const ramps=material(source);
  const wearer=slot==='head'?headFit[cls]:art[slot];
  const intersects=([x0,y0,w,h],x,y)=>x>=x0&&x<x0+w&&y>=y0&&y<y0+h;
  const foot=art.feet[far?0:1];
  const textile=/linen|robe|vestments|devout|arcane/.test(id);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++) {
    const offset=at(hero,x,y);
    const [r,g,b,a]=hero.rgba.subarray(offset,offset+4);
    if(!a||handsClear(art,x,y)) continue;
    let inside=false;
    if(slot==='feet') inside=Math.abs(x-foot[0])<=7 && y>=foot[1]-7 && y<=foot[1]+2;
    else if(slot==='head') inside=intersects(wearer,x,y)&&!intersects(face[cls],x,y);
    else if(slot==='legs') inside=locomotionLower(cls,x,y)&&intersects(art.legs,x,y);
    else {
      const [x0,y0,w,h]=art.chest;
      const extent=textile?18:h;
      const indent=y<y0+2||y>=y0+extent-1?2:0;
      inside=intersects([x0+indent,y0,w-2*indent,extent],x,y);
    }
    if(!inside) continue;
    const lum=(r*.27+g*.62+b*.11);
    let tier=lum<38?0:lum<69?1:lum<112?2:lum<167?3:4;
    if(slot==='chest' && tier>1 && y===art.chest[1]+4 && Math.abs(x-art.center)<=3) tier=4;
    if(slot==='chest' && !textile && tier>0 && y===art.chest[1]+2 && x<art.center-3) tier=Math.min(4,tier+1);
    if(slot==='feet' && tier>1 && y===foot[1]-4) tier=Math.min(4,tier+1);
    if(slot==='head' && id.includes('arcane') && tier>1 && y===face[cls][1]-2) tier=4;
    plot(canvas,x,y,ramps[tier]);
  }
  return canvas;
}
function gaitSplit(body, cls) {
  const upper=blank(), lower=blank();
  for(let y=0;y<64;y++) for(let x=0;x<64;x++) {
    const i=at(body,x,y), part=locomotionLower(cls,x,y)?lower:upper;
    body.rgba.copy(part.rgba,i,i,i+4);
  }
  return {upper,lower};
}
for(const [id,anchors] of Object.entries(layout)) {
  const body=silhouette(id,anchors);
  bodyImages.set(id,body);
  write(join(base,'hero-game',`${id}.png`),body);
  const fingers=blank(5,5);
  const [hx,hy]=anchors.hand;
  for(let y=0;y<5;y++) for(let x=0;x<5;x++) {
    if((x===0||x===4)&&(y===0||y===4)) continue;
    plot(fingers,x,y,body.rgba.readUInt32BE(at(body,hx+x-2,hy+y-2)));
  }
  write(join(base,'hero-game','grip',`${id}.png`),fingers);
  for(const [part,image] of Object.entries(gaitSplit(body,id))) write(join(base,'hero-game','gait',`${id}-${part}.png`),image);
  const arm=blank(), torso={...body,rgba:Buffer.from(body.rgba)}, mask=blank();
  poly(mask,swingMask[id],0xffffffff);
  for(let i=0;i<mask.rgba.length;i+=4) if(mask.rgba[i+3]) {
    body.rgba.copy(arm.rgba,i,i,i+4);
    torso.rgba.fill(0,i,i+4);
  }
  if(id==='paladin') {
    // A capa continua por trás do braço articulado até a dobra sobre as botas.
    poly(torso,[[21,33],[25,34],[25,43],[20,48],[13,49],[15,43]],ink);
    poly(torso,[[21,35],[24,35],[24,42],[19,47],[14,48],[17,42]],0x192855ff);
    poly(torso,[[21,36],[22,37],[18,46],[15,47]],0x3355a6ff);
    poly(torso,[[21,36],[18,44],[15,47]],0x5181caff);
  }
  const [x,y]=anchors.shoulder;
  poly(torso,[[x-3,y-2],[x+2,y-2],[x+4,y+1],[x+2,y+4],[x-3,y+4]],ink);
  poly(torso,[[x-2,y-1],[x+2,y-1],[x+3,y+1],[x+1,y+3],[x-2,y+3]],colors[id][0]);
  write(join(base,'hero-game','swing',`${id}-body.png`),torso);
  write(join(base,'hero-game','swing',`${id}-arm.png`),arm);
}
for(const file of readdirSync(join(base,'armor-v2'))) {
  const match=/^(.+)--(\w+)\.png$/.exec(file);
  if(!match) {
    const name=file.slice(0,-4);
    for(const cls of Object.keys(layout)) write(join(base,'gear-game',`${name}--${cls}.png`),fittedArmor(read(join(base,'armor-v2',file)),name,cls,'feet',name.endsWith('-far')));
    continue;
  }
  const [, id, cls]=match;
  const slot=/helm|hood|hat|mitre|cap$|mask/.test(id)?'head':/leggings|trousers/.test(id)?'legs':'chest';
  const fitted=fittedArmor(read(join(base,'armor-v2',file)),id,cls,slot);
  write(join(base,'gear-game',file),fitted);
  if(slot==='chest') for(const [part,image] of Object.entries(gaitSplit(fitted,cls))) {
    write(join(base,'gear-game','gait',`${id}--${cls}-${part}.png`),image);
  }
}
// NPCs mantêm o papel e o clique, agora com a mesma silhueta jogável.
for(const [id,cls] of [['smith','warrior'],['merchant','archer'],['recipe-vendor','cleric']]) {
  const npc=silhouette(cls,layout[cls]);
  if(id==='smith') {
    poly(npc,[[25,32],[32,33],[34,50],[25,53],[23,49]],0x8f6744ff);
    poly(npc,[[46,28],[47,17],[49,17],[49,30]],0x8b6239ff);
    poly(npc,[[43,17],[48,14],[54,16],[54,20],[45,21]],0xb7a38bff);
  }
  if(id==='merchant') poly(npc,[[26,31],[34,33],[37,46],[30,47],[25,39]],0x926a43ff);
  if(id==='recipe-vendor') {
    poly(npc,[[36,29],[42,30],[49,28],[49,36],[42,38],[36,36]],0x46322bff);
    poly(npc,[[37,30],[42,31],[48,29],[48,35],[42,37],[37,35]],0xdfc59bff);
  }
  write(join(assets,'capital-v2',`${id}.png`),npc);
}
