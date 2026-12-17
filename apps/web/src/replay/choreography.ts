import type { ReplayCombatant } from "@medieval-rpg/contracts";
import { entranceMs } from "./timeline";
import { strideLength } from "./walk-pose";

export type Point = { x: number; y: number };
export type Stance = "combat" | "searching" | "recovering" | "waiting";

export interface Formation extends Point {
  readonly direction: 1 | -1;
  readonly lane: number;
  readonly ranged: boolean;
}

export function formationFor(fighter: ReplayCombatant, sideIndex: number): Formation {
  const direction = fighter.side === "player" ? 1 : -1;
  const ranged = fighter.classId === "mage" || fighter.classId === "archer"
    || fighter.monsterId === "wandering-wisp" || fighter.monsterId === "grieving-banshee";
  const lane = fighter.position === undefined ? sideIndex : fighter.position === "front" ? 0 : fighter.position === "middle" ? 1 : 2;
  const distance = fighter.monsterId === "hollow-oak-guardian" ? 86 : fighter.position === undefined ? (ranged ? 74 : 38) : 31 + lane * 49;
  return { x: 256 - direction * distance, y: 178 + (lane === 1 ? 29 : lane === 2 ? -27 : 0), direction, lane, ranged };
}

export interface ActorMotion extends Point {
  facing: number;
  angle: number;
  stride: number;
  walkDistance: number | null;
}

const blend = (from: number, to: number, progress: number) => from + (to - from) * progress;
const ease = (progress: number) => {
  const t = Math.max(0, Math.min(1, progress));
  return t * t * (3 - 2 * t);
};

export function motionAt(home: Formation, stance: Stance, atMs: number, ambientMs: number, entry?: Point, approachMs = entranceMs): ActorMotion {
  const { x, y, direction, lane } = home;
  if (stance !== "combat") {
    const walking = stance === "searching";
    const trail = ambientMs / 1_180;
    const targetX = x + 34 + (walking ? Math.sin(trail) * 56 : 0);
    const targetY = y + (walking ? Math.cos(trail) * 12 : 0);
    const blendIn = ease(ambientMs / 490);
    const trailPhase = trail + Math.PI / 2;
    const travel = 56 * (2 * Math.floor(trailPhase / Math.PI) - Math.cos(trailPhase % Math.PI));
    const entryDistance = entry ? Math.hypot(x + 34 - entry.x, y + (walking ? 12 : 0) - entry.y) : 0;
    const distance = walking ? Math.max(0, travel) + entryDistance * blendIn
      : entryDistance > 2 && blendIn < 1 ? entryDistance * blendIn : null;
    return {
      x: blend(entry?.x ?? targetX, targetX, blendIn),
      y: blend(entry?.y ?? targetY, targetY, blendIn),
      facing: walking && Math.cos(trail) < 0 ? -1 : 1,
      angle: 0,
      stride: strideAt(distance),
      walkDistance: distance,
    };
  }
  const arrival = ease(1 + atMs / approachMs);
  const start = entry ?? { x: Math.min(474, Math.max(38, x - direction * (approachMs < entranceMs ? 48 : 92))),
    y: y + direction * (16 + lane * 3) };
  const length = Math.hypot(x - start.x, y - start.y);
  const distance = arrival < 1 && length > 2 ? arrival * length : null;
  return {
    x: blend(start.x, x, arrival),
    y: blend(start.y, y, arrival),
    facing: distance === null || Math.abs(x - start.x) < 2 ? direction : Math.sign(x - start.x),
    angle: 0,
    stride: strideAt(distance),
    walkDistance: distance,
  };
}

const strideAt = (distance: number | null) => distance === null ? 0 : Math.sin(distance / strideLength * Math.PI * 2);

export const attackLeadMs = 420;
export const attackRecoveryMs = 440;

export function attackMotion(source: ActorMotion, target: Point, age: number, ranged: boolean, reach = 25): ActorMotion {
  if (age <= -attackLeadMs || age >= attackRecoveryMs) return source;
  const facing = target.x >= source.x ? 1 : -1;
  const windup = ease((age + attackLeadMs) / 180);
  const release = ease((age + 240) / 240);
  const recovery = ease((age - 64) / (attackRecoveryMs - 64));
  const contact = release * (1 - recovery);
  const drawBack = windup * (1 - release) * (ranged ? 4 : 7);
  const distance = Math.abs(target.x - source.x);
  const advance = ranged ? 7 : Math.min(134, Math.max(0, distance - reach));
  const dy = ranged ? 0 : target.y - source.y;
  const stepLength = Math.hypot(advance, dy);
  const walk = source.walkDistance ?? (!ranged && stepLength > 14 && contact > 0
    ? stepLength * (age < 0 ? contact : 2 - contact) : null);
  return {
    x: source.x + facing * (advance * contact - drawBack),
    y: source.y + dy * contact,
    facing,
    angle: source.angle + facing * (contact * (ranged ? -5 : 8) - drawBack),
    stride: strideAt(walk),
    walkDistance: walk,
  };
}

// A linha de frente guarda o centro. As laterais passam por fora dela,
// mesmo quando os três atacam o mesmo alvo. O limite espelhado impede
// que dois atacantes troquem de lado durante investidas simultâneas.
export function meleeMotion(source: ActorMotion, home: Formation, target: Point, age: number, minReach = 40): ActorMotion {
  const flank = home.lane === 2 ? -1 : home.lane === 1 ? 1 : 0;
  const limit = 256 - home.direction * (flank ? 32 : 21);
  const reach = Math.max(minReach, (target.x - limit) * home.direction);
  return attackMotion(source, { x: target.x, y: home.y + flank * 44 }, age, false, reach);
}

export interface BattleBounds extends Point {
  width: number;
  height: number;
}

/** Começa sobre o alvo e procura a posição livre mais próxima, dentro do campo. */
export function placeBattleLabel(anchor: Point, width: number, height: number, occupied: readonly BattleBounds[]): BattleBounds | undefined {
  const center = Math.max(0, Math.min(512 - width, Math.round(anchor.x - width / 2)));
  const top = Math.max(0, Math.round(anchor.y - height));
  // Reservar também a meia largura de um combatente (23 px) ao desviar de outra pista.
  const offset = Math.max(width + 4, Math.ceil(width / 2) + 25);
  for (let y = top; y >= 0; y = Math.max(0, y - height - 2)) {
    for (const shift of [0, -offset, offset]) {
      const x = Math.max(0, Math.min(512 - width, center + shift));
      if (occupied.every((box) => x + width + 2 <= box.x || x >= box.x + box.width + 2
        || y + height + 2 <= box.y || y >= box.y + box.height + 2)) return { x, y, width, height };
    }
    if (y === 0) break;
  }
  return undefined;
}
