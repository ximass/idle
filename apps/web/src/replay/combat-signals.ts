import type { ClassId, ReplayAffliction } from "@medieval-rpg/contracts";
import type Phaser from "phaser";
import type { Point } from "./choreography";

type Ink = Phaser.GameObjects.Graphics;
const tau = Math.PI * 2;
const px = Math.round;

function glint(ink: Ink, x: number, y: number, r: number, color: number, alpha: number) {
  ink.fillStyle(color, alpha).fillRect(x-r, y-1, 2*r+1, 3).fillRect(x-1, y-r, 3, 2*r+1);
  ink.fillStyle(0xfffee3, alpha).fillRect(x-1, y-1, 3, 3);
}

/** Sinais no conjurador. A cura efetiva continua exclusiva do evento de cura. */
export function spellFocus(ink: Ink, origin: Point, feet: Point, cleric: boolean, color: number, age: number, release: boolean) {
  const t = release ? age / 230 : Math.min(1, age / 280);
  const alpha = release ? 1 - t : 0.35 + 0.65 * t;
  if (alpha <= 0) return;
  const { x, y } = origin;
  if (cleric) {
    const radius = release ? 18 + 12 * t : 12 + 6 * t;
    ink.lineStyle(2, 0xffd775, alpha * 0.8).strokeEllipse(feet.x, feet.y - 3, radius * 2, radius * 0.6);
    for (let i = 0; i < 5; i++) {
      const p = (i / 5 + age / 850) % 1;
      const dx = px(Math.cos(i * 2.5) * radius);
      const h = px(5 + p * 31);
      ink.fillStyle(i % 2 ? color : 0xffedac, alpha * (1 - p)).fillRect(feet.x + dx, feet.y - h, 2, 5);
    }
    glint(ink, x, y, px(4 + 4 * t), 0xffda70, alpha);
    ink.fillStyle(0xfffbe4, alpha).fillRect(x, y - 6, 1, 16);
  } else {
    // Os fragmentos convergem para o cristal. A emissão se abre só na soltura.
    const radius = release ? 5 + 15 * t : 17 - 8 * t;
    for (let i = 0; i < 6; i++) {
      const a = age / 180 + i * tau / 6;
      const dx = px(radius * Math.cos(a)), dy = px(radius * Math.sin(a) * 0.75);
      ink.fillStyle(color, alpha * 0.6).fillRect(x + dx - 2, y + dy - 2, 4, 4);
      ink.fillStyle(0xfff6db, alpha).fillRect(x + dx - 1, y + dy - 1, 2, 2);
    }
    ink.fillStyle(color, alpha * 0.4).fillCircle(x, y, 6);
    glint(ink, x, y, px(3 + t * 3), color, alpha);
  }
}

export function criticalBurst(ink: Ink, target: Point, age: number) {
  const t = age / 290;
  const x = target.x, y = target.y - 24;
  for (let i = 0; i < 8; i++) {
    const angle = tau * (i + 0.5) / 8;
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const near = 7 + 19*t;
    const far = near + (i % 2 ? 12 : 22) * (1-t);
    const a = x + near*dx, b = y + near*dy;
    ink.fillStyle(0xff9b28, 1-t).fillTriangle(a-dy*3,b+dx*3, a+dy*3,b-dx*3, x+far*dx,y+far*dy);
    ink.lineStyle(2, 0xffef89, 1-t*t).lineBetween(a,b,x+far*dx,y+far*dy);
  }
}

export function healingLight(ink: Ink, target: Point, age: number) {
  const t = age / 600;
  const { x,y } = target;
  ink.lineStyle(2, 0x84ffb6, 1-t).strokeEllipse(x,y-3, 25+32*t, 8+9*t);
  for (const [i,offset] of [-16,14,-6,21].entries()) {
    const u = (t - i*0.09) / 0.73;
    if (u < 0 || u >= 1) continue;
    const a = x+offset, b = y-7-px(41*u);
    const alpha = Math.min(1, 5*u, 4*(1-u));
    ink.fillStyle(0x125846, alpha).fillRect(a-2,b-6,5,13).fillRect(a-6,b-2,13,5);
    glint(ink,a,b,5,0x69ffa6,alpha);
  }
}

// Os três sinais ocupam regiões diferentes e podem coexistir no mesmo alvo.
export function affliction(ink: Ink, actor: Point, effect: ReplayAffliction["effect"], age: number) {
  const { x,y } = actor;
  if (effect === "freeze") {
    const open = Math.min(1, 0.25 + age/170);
    ink.fillStyle(0x82e9ff, 0.38).fillEllipse(x,y-3,46,12);
    for (const [dx,h,lean] of [[-16,30,-6],[16,25,5],[-8,17,2],[7,14,-2]] as const) {
      const base = x+dx, tip = base+lean, top = y-px(h*open);
      ink.fillStyle(0x25559b,0.9).fillTriangle(base-6,y-1,base+6,y-1,tip,top);
      ink.fillStyle(0x66d9ff,0.95).fillTriangle(base-5,y-3,base+1,y-1,tip,top);
      ink.lineStyle(2,0xd6fbff).lineBetween(base-5,y-4,tip,top);
    }
    return;
  }
  if (effect === "poison") {
    for (let i=0; i<5; i++) {
      const t = (age/980+i/5)%1;
      const a = x+px(16*Math.sin(i*2.4+t*2)), b = y-13-px(t*35);
      const r = i%2 ? 3 : 4;
      const alpha = Math.min(1, 6*t, 5*(1-t));
      ink.fillStyle(0x263c31,alpha).fillCircle(a,b,r+1);
      ink.fillStyle(0x9dde39,alpha).fillCircle(a,b,r);
      ink.fillStyle(0xeeff95,alpha).fillRect(a-2,b-2,2,2);
    }
    return;
  }
  for (let i=0; i<5; i++) {
    const t = (age/540+i*0.37)%1;
    const a = x-14+7*i, b = y-3-(i%2)*2;
    const length = 4+px(5*Math.sin(t*Math.PI));
    for (let j=0; j<length; j++) {
      const r = Math.ceil((1-j/length)*4);
      const sway = px(Math.sin(t*tau+j*0.75)*j*0.44);
      ink.fillStyle(j < 2 ? 0xff841a : 0xec491e).fillRect(a+sway-r, b-2*j, r*2, 2);
      if (r > 1) ink.fillStyle(j < 2 ? 0xffed7d : 0xffb627).fillRect(a+sway-r+1, b-2*j, r, 2);
    }
    ink.fillStyle(0xffbc37,1-t).fillRect(a+px(3*Math.sin(t*tau)),b-2*length-px(13*t),2,3);
  }
}

const seals: Record<ClassId, [color: number, points: number]> = {
  warrior: [0xff8854,4], rogue: [0xd498ff,3], archer: [0xb0e768,4],
  mage: [0x86ceff,6], cleric: [0x7effce,5], paladin: [0xffcc54,6],
};

export function ultimateSeal(ink: Ink, actor: Point, id: ClassId, age: number) {
  const [color,n] = seals[id];
  const t = age / 640;
  const alpha = Math.min(1, (1-t)*3);
  const radius = 17+21*Math.min(1,t*4);
  const {x,y} = actor;
  ink.fillStyle(color,0.22*alpha).fillEllipse(x,y-2,2*radius,radius*0.7);
  ink.lineStyle(2,color,alpha).strokeEllipse(x,y-2,2*radius,radius*0.7);
  ink.lineStyle(1,0xffedaa,alpha).strokeEllipse(x,y-2,2*radius-8,radius*0.7-4);
  for (let i=0; i<n; i++) {
    const angle = i*tau/n+t*0.85;
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const a = x+px(dx*radius), b = y-2+px(dy*radius*0.35);
    const end = angle+tau/n;
    ink.lineStyle(1,color,alpha).lineBetween(a,b,x+px(radius*Math.cos(end)),y-2+px(radius*0.35*Math.sin(end)));
    const height = px(Math.sin(t*Math.PI)*(i%2?26:46));
    ink.lineStyle(2,color,alpha*0.6).lineBetween(a,b,a,b-height);
    glint(ink,a,b-height,3,0xffdf77,alpha);
  }
}

// Rocha incandescente em pixels de 2 × 2, com veios de lava entre as placas.
const meteorRock = [
  "...rrroo...", "..rogggor..", ".rgahhagoo.", "roahssagago", "rghsdaghago",
  "ogddaghsaar", "rogaghsddgo", ".roghddago.", ".roaggggo..", "..roooor...", "....rrr....",
];
const rockColors = new Map([
  ["r",0xd34117], ["o",0xff8f20], ["g",0xffed82], ["a",0x9f4835],
  ["h",0x713948], ["s",0x452739], ["d",0x271c2b],
]);

export function meteorPosition(target: Point, direction: number, progress: number) {
  const remaining = 1-progress*progress;
  return { x: px(target.x-direction*60*remaining), y: px(target.y-23-130*remaining) };
}

export function fallingMeteor(ink: Ink, target: Point, direction: number, progress: number) {
  const { x, y } = meteorPosition(target, direction, progress);
  const phase = progress*20 + target.x;
  for (let i=0; i<5; i++) {
    const dx = (i-2)*4;
    const trail = 10 + (2-Math.abs(i-2))*10 + px(6*Math.sin(phase+i*3));
    for (let j=0; j<trail; j+=3) {
      const a = x+dx-direction*px(j*0.46)+px(1.5*Math.sin(phase+j*0.4));
      const radius = j < trail*0.7 ? 4 : 2;
      ink.fillStyle(j < 14 ? 0xff931b : 0xe54618, 1-j/trail).fillRect(a-radius,y-j-4,radius*2,5);
      if (j < trail/2) ink.fillStyle(0xffdf65).fillRect(a-1,y-j-3,3,4);
    }
    ink.fillStyle(0xffc639).fillRect(x+2*dx-direction*px(trail*0.5),y-trail-9,2,3);
  }
  for (const [row, line] of meteorRock.entries()) {
    for (let col=0; col<line.length; col++) {
      const color = rockColors.get(line.charAt(col));
      if (color) ink.fillStyle(color).fillRect(x-11+2*col,y-11+2*row,2,2);
    }
  }
}
