import type { ReplayCombatant } from "@medieval-rpg/contracts";
import { battleWidth } from "./ambience";
import { attackLeadMs, entranceMs } from "./timeline";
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
  /** De frente ou de costas para a câmera; ausente, de frente. Só o mapa usa as costas. */
  view?: "front" | "back";
}

const blend = (from: number, to: number, progress: number) => from + (to - from) * progress;
const ease = (progress: number) => {
  const t = Math.max(0, Math.min(1, progress));
  return t * t * (3 - 2 * t);
};

export function motionAt(home: Formation, stance: Stance, atMs: number, ambientMs: number, entry?: Point, approachMs = entranceMs, inset = 0): ActorMotion {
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
  const edge = 38 + inset;
  const start = entry ?? { x: Math.min(battleWidth - edge, Math.max(edge, x - direction * (approachMs < entranceMs ? 48 : 92))),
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

export { attackLeadMs };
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

export type Strike = "heavy" | "shield" | "thrust";
export type MeleeApproach = Strike | "standard";

export interface TrioIntent {
  readonly home: Formation;
  readonly targetHome: Formation;
  readonly targetId: string;
  readonly age: number;
}

interface TrioRoute { shared: number; crossing: number }

// A ocupação é recalculada pelo cursor; não há fila, atraso de impacto ou
// reserva persistente que mude ao pausar ou voltar no replay.
export function trioRoute(current: TrioIntent, group: Iterable<TrioIntent>): TrioRoute {
  let shared = 0;
  let ahead = 0;
  let behind = 0;
  for (const other of group) {
    if (other.home.direction !== current.home.direction || other.home.lane === current.home.lane) continue;
    const weight = ease((other.age + attackLeadMs) / 160) * ease((attackRecoveryMs - other.age) / 180);
    if (other.targetId === current.targetId) shared = Math.max(shared, weight);
    else if ((other.home.y - current.home.y) * (other.targetHome.y - current.targetHome.y) < 0) {
      // Não deixar a pista de trás acelerar até alcançar o companheiro
      // da frente justamente onde eles se cruzam em profundidade.
      const midpoint = current.home.x + current.targetHome.x - other.home.x - other.targetHome.x;
      if ((midpoint || current.home.x - other.home.x) * current.home.direction > 0) ahead = Math.max(ahead, weight);
      else behind = Math.max(behind, weight);
    }
  }
  return { shared, crossing: ahead - behind };
}

// Comprimento da curva reservada até o progresso da passada. Usar distância,
// não tempo, evita patinar tanto no contorno quanto na volta à formação.
function routeDistance(dx: number, dy: number, bendX: number, bendY: number, p: number): number {
  if (!bendX && !bendY) return Math.hypot(dx, dy) * p;
  let length = 0;
  for (let i = 0; i < 6; i++) {
    const t = p * (i + 0.5) / 6;
    length += Math.hypot(dx + bendX * 4 * (1 - 2 * t), dy + bendY * 4 * (1 - 2 * t));
  }
  return length * p / 6;
}

export function strikeFor(fighter: ReplayCombatant): Strike | undefined {
  if (fighter.classId === "warrior") return "heavy";
  if (fighter.classId === "rogue") return "thrust";
  if (fighter.classId === "paladin" && fighter.equipmentAppearance?.some(
    item => item.slot === "off-hand" && item.definitionId === "wooden-shield",
  )) return "shield";
  return undefined;
}

// Tempos visuais experimentais. O contato de todos os golpes é em age = 0.
const strikes = {
  standard: { advanceMs: 240, holdMs: 64, pull: 6, reach: 41 },
  heavy:  { advanceMs: 180, holdMs: 118, pull: 12, reach: 54 },
  shield: { advanceMs: 280, holdMs: 96, pull: 5, reach: 47 },
  thrust: { advanceMs: 392, holdMs: 64, pull: 6, reach: 50 },
};

function strikeProgress(style: MeleeApproach, age: number) {
  const { advanceMs, holdMs } = strikes[style];
  return ease(1 + age / advanceMs) * (1 - ease((age - holdMs) / (attackRecoveryMs - holdMs)));
}

export function strikeMotion(style: MeleeApproach, source: ActorMotion, home: Formation, target: Point, age: number,
  opponent: ReplayCombatant, counterAge = Infinity, route?: TrioRoute, counterApproach: MeleeApproach | undefined = strikeFor(opponent), allowFlank = true): ActorMotion {
  if (age <= -attackLeadMs || age >= attackRecoveryMs) return source;
  const progress = strikeProgress(style, age);
  const { advanceMs, pull, reach } = strikes[style];
  const direction = home.direction;
  // Na frente há um aliado entre o Ladino e o alvo. No meio, há a vanguarda
  // inimiga. Na retaguarda a aproximação pelo lado de origem já fica livre.
  const counterStyle = Number.isFinite(counterAge) ? counterApproach : undefined;
  // O corredor pertence ao alvo, não à presença de um evento no frame.
  // Um duelista pode contra-atacar: reserve o lado próximo mesmo antes da
  // antecipação dele. Entrar/sair dessa janela não troca a estocada de lado.
  const openFlank = !opponent.classId || opponent.classId === "archer" || opponent.classId === "mage";
  const flank = allowFlank && style === "thrust" && openFlank && (opponent.position === "middle"
    || (home.lane !== 0 && opponent.position === "front"));
  // Em duelo, os dois dividem a aproximação e usam a mesma distância de contato.
  const counter = counterStyle ? strikeProgress(counterStyle, counterAge) : 0;
  const gap = opponent.monsterId === "hollow-oak-guardian" ? reach + 32 : opponent.monsterId ? reach
    : blend(reach - 6, 44, counter);
  const travel = progress * (1 - counter / 2);
  const side = flank ? -direction : direction;
  const dx = target.x - source.x - side * gap;
  const offset = style === "thrust" ? (flank && opponent.position === "front" ? -13 : -9)
    : home.lane === 0 ? (style === "shield" ? 3 : 0) : home.lane === 1 ? 15 : -15;
  const lane = home.lane === 1 ? 1 : home.lane === 2 ? -1 : 0;
  // Se três aliados convergem, a vanguarda segura o centro; os outros
  // alcançam os quartos superior e inferior, não o mesmo pixel do alvo.
  const shared = (route?.shared ?? 0) * (1 - counter);
  const port = blend(offset, lane * 29, shared);
  const dy = target.y - source.y + port * (1 - counter);
  const windup = age < 0 ? pull * ease((age + attackLeadMs) / (attackLeadMs - advanceMs)) * (1 - progress) * (1 - counter) : 0;
  // Nos cruzamentos, um aliado contorna por dentro e o outro por fora.
  // O desvio desaparece nos dois extremos: não muda o contato nem o retorno.
  const bendX = direction * Math.min(42, Math.abs(dx) * 0.32) * (route?.crossing ?? 0) * (1 - counter);
  const bendY = lane * (flank ? 40 : 20) * (1 - counter) * Math.min(1, Math.hypot(dx, dy) / 60);
  const curve = 4 * progress * (1 - progress);
  const x = source.x + dx * travel + bendX * curve - direction * windup;
  const span = 1 - counter / 2;
  const onRoute = routeDistance(dx * span, dy * span, bendX, bendY, progress);
  const length = routeDistance(dx * span, dy * span, bendX, bendY, 1);
  // Nos flancos longos a passada de exploração daria até seis ciclos em
  // menos de 400 ms: a 60 Hz quase só se veriam posições opostas das botas.
  // Alongue a passada da corrida sem desvinculá-la do percurso efetivo.
  const gaitScale = style === "thrust" ? Math.min(1, 2 * strideLength / Math.max(1, length)) : 1;
  const walk = source.walkDistance ?? (length > 14 && progress > 0
    ? (age < 0 ? onRoute : 2 * length - onRoute) * gaitScale : null);
  return {
    x, y: source.y + dy * travel + bendY * curve,
    facing: flank && (x - target.x) * direction > 0 ? -direction : direction,
    angle: 0, stride: strideAt(walk), walkDistance: walk,
  };
}

/** O desvio não desloca a mira do projétil ou do golpe que errou. */
export function rogueDodge(age: number, attackAge: number, hitAge: number) {
  if (age <= -128 || age >= 248 || hitAge < 210) return 0;
  const evade = ease(1 + age / 128) * (1 - ease((age - 40) / 208));
  // Preservar o contato da própria estocada numa troca de golpes.
  return evade * (1 - strikeProgress("thrust", attackAge));
}

export interface BattleBounds extends Point {
  width: number;
  height: number;
}

/** Começa sobre o alvo e procura a posição livre mais próxima, dentro do campo. */
export function placeBattleLabel(anchor: Point, width: number, height: number, occupied: readonly BattleBounds[], inset = 0,
  field = { left: inset, right: battleWidth - inset, top: 0 }): BattleBounds | undefined {
  const withinField = (x: number) => Math.max(field.left, Math.min(field.right - width, x));
  const center = withinField(Math.round(anchor.x - width / 2));
  const top = Math.max(field.top, Math.round(anchor.y - height));
  // Reservar também a meia largura de um combatente (23 px) ao desviar de outra pista.
  const offset = Math.max(width + 4, Math.ceil(width / 2) + 25);
  for (let y = top; y >= field.top; y = Math.max(field.top, y - height - 2)) {
    for (const shift of [0, -offset, offset]) {
      const x = withinField(center + shift);
      if (occupied.every((box) => x + width + 2 <= box.x || x >= box.x + box.width + 2
        || y + height + 2 <= box.y || y >= box.y + box.height + 2)) return { x, y, width, height };
    }
    if (y === field.top) break;
  }
  return undefined;
}
