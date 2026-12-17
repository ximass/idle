import type { ReplayEvent } from "@medieval-rpg/contracts";
import type Phaser from "phaser";
import { battleWidth } from "./ambience";

type Ink = Phaser.GameObjects.Graphics;
type Point = { x: number; y: number };
const heavySkills = new Set(["meteor", "brutal-strike", "divine-hammer", "bristleback-gore", "guardian-root-lash", "devastating-charge"]);
export const celebrationMs = 1_600;

export function heavyHit(event: Extract<ReplayEvent, { kind: "attack" }>) {
  return event.critical || heavySkills.has(event.skillId ?? "");
}

// Um único deslocamento por quadro, mesmo quando uma suprema atinge a formação inteira.
export function impactOffset(event: ReplayEvent, direct: boolean, age: number) {
  if (!direct || age < 0 || age >= 128 || event.kind !== "attack" || !event.hit || event.damage <= 0 ||
    !heavyHit(event)) return 0;
  return age < 32 ? 2 : age < 64 ? -1 : age < 96 ? 1 : -1;
}

export function sparks(ink: Ink, target: Point, direction: number, age: number) {
  const t = age / 260;
  for (let i = 0; i < 6; i++) {
    const x = target.x + direction * (i % 3 === 0 ? -1 : 1) * (5 + t * (12 + i * 4));
    const y = target.y - 26 - (10 + (i * 17 % 48)) * t + 36 * t * t;
    ink.fillStyle(i % 2 ? 0xffac4a : 0xfff3aa, Math.min(1, 2 - 2 * t))
      .fillRect(Math.round(x), Math.round(y), t < 0.4 ? 4 : 2, 2);
  }
}

export function fallDust(ink: Ink, feet: Point, monster: boolean, age: number) {
  const t = (age - 120) / 400;
  if (t < 0 || t >= 1) return;
  for (let i = 0; i < 12; i++) {
    const x = feet.x + (i % 2 ? -1 : 1) * (4 + (i * 3 + 12) * t);
    const rise = (12 + (i * 7 % 21)) * (monster ? 2 * t * (1 - t) : t);
    const size = Math.ceil((monster ? 5 : 3) * (1 - t));
    ink.fillStyle(monster ? (i % 3 ? 0xd7b280 : 0x986949) : 0xaedfff, 0.9 * (1 - t))
      .fillRect(Math.round(x), Math.round(feet.y - 3 - rise), size, size);
  }
}

export function victoryBanner(ink: Ink, title: Phaser.GameObjects.Text, age: number, motion: boolean) {
  ink.clear();
  title.setVisible(age >= 0);
  if (age < 0) return;
  const x = battleWidth / 2;
  const t = motion ? Math.min(1, age / 220) : 1;
  const y = 42 - Math.round(12 * (1 - t) ** 2);
  title.setPosition(x, y).setAlpha(t);
  ink.setAlpha(t);
  ink.fillStyle(0x100f1d, 0.95).fillRect(x - 121, y - 18, 242, 37);
  ink.fillStyle(0x253046).fillRect(x - 118, y - 15, 236, 30);
  ink.fillStyle(0xecc070).fillRect(x - 117, y - 17, 234, 2).fillRect(x - 117, y + 15, 234, 2);
  for (const side of [-1, 1]) {
    const edge = x + side * 120;
    ink.fillStyle(0xffdf88).fillRect(edge - 1, y - 14, 2, 28).fillRect(edge - 5, y - 5, 10, 10);
    ink.fillStyle(0x217e84).fillRect(edge - 3, y - 3, 6, 6);
    const star = x + side * 103;
    ink.fillStyle(0xffde84).fillRect(star - 1, y - 7, 2, 14)
      .fillRect(star - 5, y - 1, 10, 2).fillRect(star - 2, y - 3, 4, 6);
    if (!motion || age >= 1200) continue;
    for (let i = 0; i < 16; i++) {
      const p = (age - i * 18) / 920;
      if (p < 0 || p >= 1) continue;
      const px = Math.round(edge + side * (i * 13 % 150 - 46) * p);
      const py = Math.round(y - (30 + i * 29 % 120) * p + 220 * p * p);
      ink.fillStyle(i % 3 ? 0xffcf62 : 0xfffaac, 1 - p * p).fillRect(px, py, 2 + i % 3, 3);
    }
  }
}
