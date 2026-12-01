import Phaser from "phaser";
import type { Point } from "./choreography";

const rim = [[-7, -10], [0, -15], [10, -10], [9, 2], [5, 10], [0, 15], [-6, 7]]
  .map(([x, y]) => new Phaser.Math.Vector2(x, y));

type Ink = Phaser.GameObjects.Graphics;

/** O cristal cresce na ponta do cajado e percorre o eixo até o ponto de contato. */
export function iceLance(ink: Ink, from: Point, to: Point, progress: number): void {
  const flight = Math.max(0, (progress - 0.28) / 0.72);
  const x = from.x + (to.x - from.x) * flight;
  const y = from.y + (to.y - from.y) * flight;
  const size = Math.min(1, 0.2 + progress * 3);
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
