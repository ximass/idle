import Phaser from "phaser";
import type { Point, Strike } from "./choreography";

const rim = [[-7, -10], [0, -15], [10, -10], [9, 2], [5, 10], [0, 15], [-6, 7]]
  .map(([x, y]) => new Phaser.Math.Vector2(x, y));

type Ink = Phaser.GameObjects.Graphics;

/** O cristal cresce na ponta do cajado e percorre o eixo até o ponto de contato. */
export function iceLance(ink: Ink, from: Point, to: Point, flight: number, charge: number): void {
  const x = from.x + (to.x - from.x) * flight;
  const y = from.y + (to.y - from.y) * flight;
  const size = Math.min(1, 0.2 + charge * 3);
  ink.save().translateCanvas(x, y).rotateCanvas(Math.atan2(to.y - from.y, to.x - from.x)).scaleCanvas(size, size);
  ink.fillStyle(0x365481).fillTriangle(-29, -2, -18, -6, 2, 0).fillTriangle(-29, -2, 2, 0, -19, 6);
  ink.fillStyle(0x80daff).fillTriangle(-26, -2, -18, -4, 0, 0);
  ink.fillStyle(0x4597ce).fillTriangle(-26, -2, 0, 0, -19, 4);
  ink.lineStyle(2, 0xedffff).lineBetween(-23, -2, 0, 0);
  if (flight > 0) ink.lineStyle(2, 0xa1e9ff, 0.7).lineBetween(-36, 1, -30, 1);
  ink.restore();
}

export function iceFragments(ink: Ink, target: Point, facing: number, progress: number): void {
  ink.save().translateCanvas(target.x, target.y - 26).scaleCanvas(facing, 1);
  for (const [dx, dy] of [[19, -20], [30, -5], [24, 12], [-9, -14]] as const) {
    const x = dx * progress;
    const y = dy * progress + 6 * progress * progress;
    ink.fillStyle(0x417cb2, 1 - progress).fillTriangle(x - 5, y + 2, x + 5, y - 3, x + 1, y + 3);
    ink.fillStyle(0xd6faff, 1 - progress).fillTriangle(x - 4, y + 1, x + 5, y - 3, x, y + 1);
  }
  ink.restore();
}

/** Escudo heráldico facetado, visto de três quartos à frente do beneficiário. */
export function sacredShield(ink: Ink, target: Point, facing: number, age: number): void {
  const open = Math.min(1, 0.35 + age / 200);
  const bright = Math.max(0, 1 - age / 600);
  ink.save().translateCanvas(Math.round(target.x + facing * 17), Math.round(target.y - 29))
    .scaleCanvas(facing * open, open);
  ink.fillStyle(0x503924, 0.8).fillPoints(rim, true);
  ink.fillStyle(0xc88d43, 0.82).fillTriangle(0, -13, 9, -9, 0, 13);
  ink.lineStyle(2, 0xffdf91, 0.8 + bright * 0.2).strokePoints(rim, true);
  ink.lineStyle(2, 0xffedbd).lineBetween(0, -7, 0, 6).lineBetween(-4, -3, 5, -3);
  ink.restore();
}

export function sacredEmission(ink: Ink, source: Point, facing: number, age: number, collective: boolean): void {
  const progress = age / 420;
  if (progress >= 1) return;
  const x = source.x + facing * 12;
  const y = source.y - 38;
  const span = (collective ? 20 : 11) * Math.sin(Math.PI * progress);
  ink.lineStyle(2, 0xffebb0, 1 - progress).lineBetween(x - span, y, x + span, y)
    .lineBetween(x, y - span, x, y + span);
  if (collective) ink.lineStyle(2, 0xe4b668, 1 - progress)
    .strokeEllipse(source.x, source.y - 3, 12 + progress * 76, 4 + progress * 22);
}

/** O arco alcança o alvo no instante confirmado e se desfaz pela cauda. */
export function meleeTrail(ink: Ink, from: Point, to: Point, age: number, monster: boolean, style?: Strike): void {
  const direction = Math.sign(to.x - from.x);
  if (style === "shield") {
    // Traços curtos junto ao aro. A barreira mágica tem seu próprio efeito.
    const t = (age + 90) / 185;
    if (t >= 1) return;
    const x = from.x + direction * 22;
    for (const dy of [-5, 0, 5]) {
      const length = (dy ? 7 : 12) * Math.sin(Math.PI * t);
      const y = from.y - 25 + dy;
      ink.lineStyle(2, 0xffdf91, 0.8 * Math.sin(Math.PI * t)).lineBetween(x - direction * length, y, x, y);
    }
    return;
  }
  if (style === "heavy") {
    // O gume descreve um arco descendente em torno do ombro.
    const end = Math.min(1, (age + 80) / 135);
    const start = Math.max(0, (age + 10) / 145);
    if (end <= start) return;
    const point = (t: number) => ({
      x: Math.round(from.x + direction * (9 + 32 * Math.sin(0.35 + t * 1.65))),
      y: Math.round(from.y - 31 - 30 * Math.cos(0.35 + t * 1.65)),
    });
    let previous = point(start);
    for (let i = 1; i <= 12; i++) {
      const next = point(start + (end - start) * i / 12);
      const alpha = (1 - start) * i / 12;
      ink.lineStyle(6, 0xd4813f, alpha * 0.6).lineBetween(previous.x, previous.y, next.x, next.y);
      ink.lineStyle(2, 0xffefbd, alpha).lineBetween(previous.x, previous.y, next.x, next.y);
      previous = next;
    }
    return;
  }
  if (style === "thrust") {
    // O brilho acompanha a ponta da adaga, mesmo no recuo ou em golpes em área.
    if (age < -32 || age >= 82) return;
    const t = Math.min(1, 1 + age / 32);
    const alpha = Math.min(t, 1 - age / 82);
    const x = from.x + direction * (22 + 16 * t);
    ink.lineStyle(3, 0x83cdff, alpha * 0.55).lineBetween(x - direction * 15, from.y - 24, x, from.y - 16);
    ink.lineStyle(1, 0xfff2cf, alpha).lineBetween(x - direction * 15, from.y - 24, x, from.y - 16);
    return;
  }
  const startX = from.x + direction * 14;
  const endX = to.x - direction * 8;
  const progress = Math.min(1, 1 + age / 90);
  const fade = Math.max(0, age / 135);
  const point = (t: number) => ({
    x: Math.round(startX + (endX - startX) * t),
    y: Math.round(from.y - 25 + (to.y - from.y) * t - Math.sin(t * Math.PI) * (monster ? 7 : 13)),
  });
  let previous = point(fade);
  for (let i = 1; i <= 8; i++) {
    const next = point(fade + (progress - fade) * i / 8);
    const alpha = (1 - fade) * i / 8;
    ink.lineStyle(4, monster ? 0xf69a50 : 0x83cdff, alpha * 0.55).lineBetween(previous.x, previous.y, next.x, next.y);
    ink.lineStyle(2, 0xfff2cf, alpha).lineBetween(previous.x, previous.y, next.x, next.y);
    previous = next;
  }
}

/** Terra levantada pelo apoio das patas ou raízes, sem deslocar câmera ou alvo. */
export function groundImpact(ink: Ink, feet: Point, direction: number, age: number, oak: boolean): void {
  const t = age / 260;
  const x = feet.x + direction * (oak ? 44 : 16);
  const y = feet.y - 3;
  const spread = oak ? 43 : 23;
  ink.lineStyle(1, 0xe5b974, (1 - t) * 0.75).strokeEllipse(x, y, spread * (0.4 + 1.6*t), 3 + t*9);
  for (const i of [-3,-2,-1,1,2,3]) {
    const dx = Math.round(spread * (i / 3) * (0.3 + 0.8*t));
    const dy = Math.round(4*t*(1-t) * (5 + (Math.abs(i) % 3)*4) * (oak ? 1.6 : 1));
    ink.fillStyle(i % 2 ? 0xffda92 : 0xa77543, 1-t).fillRect(x+dx, y-dy, 3, 2);
  }
}
