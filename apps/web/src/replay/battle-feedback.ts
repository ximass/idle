import type { ClassId, ReplayEvent } from "@medieval-rpg/contracts";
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

type Attack = Extract<ReplayEvent, { kind: "attack" }>;

// Valores visuais experimentais em pixels, graus e milissegundos do replay.
const reactions = {
  normal: { distance: 7, tilt: 0, peak: 42, duration: 240, color: 0xffac4a },
  heavy:  { distance: 12, tilt: 8, peak: 62, duration: 310, color: 0xff9f3e },
  dagger: { distance: 4, tilt: 0, peak: 24, duration: 132, color: 0xd9caff },
  arrow:  { distance: 8, tilt: 0, peak: 26, duration: 184, color: 0xffce86 },
  block:  { distance: 2, tilt: 0, peak: 32, duration: 168, color: 0xb3deff },
  fire:   { distance: 9, tilt: 5, peak: 52, duration: 272, color: 0xff792e },
  frost:  { distance: 4, tilt: 0, peak: 36, duration: 254, color: 0x83e5ff },
  holy:   { distance: 6, tilt: 3, peak: 46, duration: 248, color: 0xffdc67 },
  arcane: { distance: 6, tilt: 0, peak: 40, duration: 226, color: 0xc5a9ff },
};
type ReactionKind = keyof typeof reactions;

function reactionKind(event: Attack, source: ClassId | null): ReactionKind {
  if (event.blocked) return "block";
  switch (event.skillId) {
    case "meteor": case "fireball": return "fire";
    case "ice-lance": case "blizzard": case "ice-prison": return "frost";
    case "holy-judgment": case "celestial-wrath": case "divine-flame": case "divine-hammer": return "holy";
  }
  if (source === "warrior" || heavySkills.has(event.skillId ?? "")) return "heavy";
  if (source === "rogue") return "dagger";
  if (source === "archer") return "arrow";
  if (source === "mage") return "arcane";
  return "normal";
}

export type Reaction = { event: Attack; kind: ReactionKind; age: number; critical: boolean };

// Só o contato direto produz impulso. Um bloqueio parcial ainda mostra o dano.
export function reactionFor(event: ReplayEvent, source: ClassId | null, direct: boolean, age: number): Reaction | undefined {
  if (!direct || event.kind !== "attack" || !event.hit || age < 0 ||
    (!event.damage && (!event.blocked || event.absorbedDamage))) return undefined;
  const kind = reactionKind(event, source);
  return { event, kind, age, critical: event.critical && event.damage > 0 };
}

// O contato mais recente vence. Em simultâneo, um crítico ou golpe mais forte
// prevalece sem somar os recuos de vários atacantes.
export function dominantReaction(current: Reaction | undefined, next: Reaction): Reaction {
  if (!current || next.age < current.age) return next;
  if (next.age > current.age) return current;
  if (next.critical !== current.critical) return next.critical ? next : current;
  return reactions[next.kind].distance > reactions[current.kind].distance ? next : current;
}

// Verificar a duração depois de escolher o contato para que um golpe longo
// não reapareça quando a reação mais recente, porém curta, acabar.
export function activeReaction(reaction: Reaction | undefined) {
  return reaction && reaction.age < reactions[reaction.kind].duration ? reaction : undefined;
}

export function reactionPose(reaction: Reaction, direction: number, outgoingAtMs?: number) {
  const { kind, age, critical } = reaction;
  const { peak, duration, distance, tilt } = reactions[kind];
  // Segurar o alvo no pico do crítico sem atrasar o cursor ou a próxima ação.
  const hold = critical ? 48 : 0;
  const elapsed = age < peak ? age : Math.max(peak, age - hold);
  const recovery = (elapsed - peak) / (duration - hold - peak);
  const force = elapsed < peak ? 1 - (1 - elapsed / peak) ** 2 : (1 - recovery) ** 2;
  // Numa troca simultânea as duas armas ainda precisam alcançar seus alvos.
  // Manter o apoio da investida, inclusive quando o Ladino golpeia por trás.
  const trading = outgoingAtMs === reaction.event.atMs;
  return {
    dx: direction * (trading ? Math.min(distance, 2) : distance) * force,
    angle: trading ? 0 : direction * tilt * force,
    hitAge: kind === "block" ? Infinity : 210 * elapsed / (duration - hold),
  };
}

export function sparks(ink: Ink, target: Point, direction: number, reaction: Reaction) {
  const { kind, age } = reaction;
  const { duration, color } = reactions[kind];
  const t = age / duration;
  const block = kind === "block";
  const origin = target.x - direction * (block ? 16 : kind === "arrow" ? 9 : 0);
  const y = target.y - 26;
  if (kind === "arrow") {
    // Clarão na ponta e penas da flecha ainda visíveis durante o recuo.
    const alpha = 1 - t * t;
    const tail = origin - direction * 19;
    ink.lineStyle(3, 0x382733, alpha).lineBetween(tail, y - 4, origin, y)
      .lineStyle(1, color, alpha).lineBetween(tail, y - 4, origin, y);
    ink.fillStyle(0xd7f5fd, alpha).fillRect(tail - 2, y - 6, 5, 4);
    ink.fillStyle(0xfff9e2, 1 - t).fillRect(origin - 1, y - 5, 3, 11);
  }
  if (block) {
    // Reflexo curto na guarda, inclusive nos bloqueios sem perda de vida.
    const r = Math.round(9 * (1 - t));
    ink.fillStyle(0xf4fbff, 1 - t).fillRect(origin - 1, y - r, 3, 2 * r + 1)
      .fillRect(origin - r, y - 1, 2 * r + 1, 3);
  }
  for (let i = 0; i < 6; i++) {
    const side = block || i % 3 === 0 ? -1 : 1;
    const dx = direction * side * (5 + t * (12 + i * 4));
    const dy = block ? (i - 2.5) * (2 + 9 * t) : -(10 + (i * 17 % 48)) * t + 36 * t * t;
    const x = Math.round(origin + dx), top = Math.round(y + dy);
    ink.fillStyle(i % 2 ? color : 0xfff9e2, Math.min(1, 2 - 2 * t));
    if (block) ink.fillRect(x - 2, top, 5, 2);
    else if (kind === "fire" || kind === "holy") ink.fillRect(x, top, 2, 5);
    else ink.fillRect(x, top, t < 0.4 ? 4 : 2, 2);
  }
}

export function victoryBanner(ink: Ink, title: Phaser.GameObjects.Text, age: number, motion: boolean,
  place: { readonly x: number; readonly y: number } = { x: battleWidth / 2, y: 42 }) {
  ink.clear();
  title.setVisible(age >= 0);
  if (age < 0) return;
  const x = Math.round(place.x);
  const t = motion ? Math.min(1, age / 220) : 1;
  const y = Math.round(place.y) - Math.round(12 * (1 - t) ** 2);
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
