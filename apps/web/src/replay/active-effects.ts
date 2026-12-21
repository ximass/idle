import type { ReplayCast, ReplayEvent } from "@medieval-rpg/contracts";
import type { ActiveArt } from "./active-art";
import { arcaneActiveArt } from "./active-arcane-art";
import { martialActiveArt } from "./active-martial-art";
import { sacredActiveArt } from "./active-sacred-art";
import type { Point } from "./choreography";
import type { BattleTimeline } from "./timeline";

interface Ink {
  fillStyle(color: number, alpha?: number): Ink;
  fillRect(x: number, y: number, width: number, height: number): Ink;
  lineStyle(width: number, color: number, alpha?: number): Ink;
  lineBetween(x1: number, y1: number, x2: number, y2: number): Ink;
}
type Trace = Pick<BattleTimeline, "events" | "barriers" | "afflictions" | "casts">;
type Attack = Extract<ReplayEvent, { kind: "attack" }>;
type Heal = Extract<ReplayEvent, { kind: "heal" }>;
export const activeArt = { ...martialActiveArt, ...arcaneActiveArt, ...sacredActiveArt } satisfies Record<string, ActiveArt>;

export function artOf(skill: string | undefined): ActiveArt | undefined {
  return skill && Object.hasOwn(activeArt, skill) ? activeArt[skill as keyof typeof activeArt] : undefined;
}

function* atTime<T extends { atMs: number }>(items: readonly T[], time: number): Generator<T> {
  let lo = 0, hi = items.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if ((items[mid]?.atMs ?? Infinity) < time) lo = mid + 1;
    else hi = mid;
  }
  for (let i = lo; items[i]?.atMs === time; i++) {
    const item = items[i];
    if (item) yield item;
  }
}

/** A marca de uma ativa nunca substitui a confirmação de um acerto ou de um estado persistente. */
export function activeRecipients(cast: ReplayCast, timeline: Trace): Set<string> {
  const art = artOf(cast.skillId);
  if (cast.ultimate || cast.stage !== "complete" || !art) return new Set();
  const { atMs, targetId, sourceId, skillId } = cast;
  if (art.resolve === "self") return new Set([sourceId]);
  if (art.resolve === "target") return new Set([targetId]); // Indicação de mira; não confirma dano ou modificador.
  if (art.resolve === "barrier") {
    return new Set([...atTime(timeline.barriers ?? [], atMs)]
      .filter(e => e.change === "applied" && e.sourceId === sourceId && e.skillId === skillId).map(e => e.targetId));
  }
  if (art.resolve === "affliction") {
    return new Set([...atTime(timeline.afflictions ?? [], atMs)]
      .filter(e => e.active && e.targetId === targetId && e.effect === art.status).map(e => e.targetId));
  }
  // O trace não atribui a remoção de uma aflição à habilidade ou à expiração.
  // Mostre a execução em quem conjurou, sem inventar alvos limpos.
  if (art.resolve === "cleanse") return new Set([sourceId]);
  const hits = [...atTime(timeline.events, atMs)];
  if (art.resolve === "heal") {
    const ambiguous = [...atTime(timeline.casts ?? [], atMs)].some(
      e => e.stage === "complete" && e.sourceId === sourceId && e.skillId !== skillId,
    );
    return new Set(ambiguous ? [] : hits.filter((e): e is Heal => e.kind === "heal" && e.sourceId === sourceId
      && e.targetId === targetId && e.amount > 0).map(e => e.targetId));
  }
  return new Set(hits.filter((e): e is Attack => e.kind === "attack" && e.sourceId === sourceId && e.skillId === skillId
    && e.hit && e.damage > 0).map(e => e.targetId));
}

/** A segunda flecha só ganha outra pista se houver uma segunda entrada no trace. */
export function activeShotLane(attack: Attack, events: readonly ReplayEvent[]): number {
  if (artOf(attack.skillId)?.shots !== 2) return 0;
  const hits = [...atTime(events, attack.atMs)].filter(e => e.kind === "attack" && e.sourceId === attack.sourceId
    && e.targetId === attack.targetId && e.skillId === attack.skillId);
  return hits.length < 2 ? 0 : hits.indexOf(attack) === 0 ? -1 : 1;
}

type Pixel = { x: number; y: number };
const glyphs = new Map<readonly string[], Pixel[]>(Object.values(activeArt).map(art => [
  art.glyph, art.glyph.flatMap((row, y) => [...row].flatMap((c, x) => c === "#" ?
    [{ x: x - (row.length - 1) / 2, y: y - (art.glyph.length - 1) / 2 }] : [])),
]));

export function stampActive(ink: Ink, art: ActiveArt, point: Point, facing: number, alpha: number, unit = 2) {
  const pixels = glyphs.get(art.glyph);
  if (!pixels) return;
  const cx = Math.round(point.x), cy = Math.round(point.y);
  for (const border of [1, 0]) {
    ink.fillStyle(border ? 0x2b2430 : art.color, alpha);
    for (const pixel of pixels) ink.fillRect(cx + facing * pixel.x * unit - border,
      cy + pixel.y * unit - border, unit + 2 * border, unit + 2 * border);
  }
}

function orbit(type: ActiveArt["launch"], t: number): Point {
  switch (type) {
    case "slash": return { x: 16 + 13 * t, y: -39 + 22 * t };
    case "arrow": return { x: 12 + 19 * t, y: -33 - 4 * t };
    case "bolt": return { x: 15 + 18 * t, y: -43 + 4 * Math.sin(t * Math.PI) };
    case "arc": return { x: 12 + 16 * t, y: -26 - 19 * Math.sin(Math.PI * t) };
    case "seal": return { x: 17 + 6 * t, y: -12 - 18 * t };
    case "coil": return { x: 15 + 9 * Math.sin(t * Math.PI), y: -16 - 17 * t };
    case "wave": return { x: 14 + 11 * t, y: -11 - 14 * t };
  }
}

function accent(ink: Ink, art: ActiveArt, point: Point, side: number, t: number, alpha: number) {
  const x = Math.round(point.x), y = Math.round(point.y);
  switch (art.launch) {
    case "coil": // Névoa, espinhos e brasas sobem em pequenas faixas descontínuas.
      ink.fillStyle(art.color, alpha * 0.32);
      for (const i of [1, 2, 3]) {
        const rise = Math.round((9 + i * 4) * t);
        const drift = Math.round((7 + i * 2) * Math.sin(t * Math.PI));
        ink.fillRect(x + side * (i % 2 ? drift : -drift) - i, y + 5 - rise, 2 + i * 2, 2);
      }
      break;
    case "seal": // Segmentos retos fecham junto da base do selo.
      ink.lineStyle(1, art.color, alpha * 0.64);
      for (const sign of [-1, 1]) {
        const spread = Math.round(14 - 7 * t);
        ink.lineBetween(x + sign * spread, y + 8, x + sign * (spread - 5), y + 11);
      }
      break;
    case "wave": // Impulso curto que abre sem cobrir o chão inteiro.
      ink.fillStyle(art.color, alpha * 0.45);
      for (const sign of [-1, 1]) ink.fillRect(x + sign * Math.round(6 + 9 * t), y + 4, 4, 2);
      break;
    default: break; // Cortes e projéteis já desenham o percurso no próprio combate.
  }
}

export function drawActiveSignature(ink: Ink, cast: ReplayCast, age: number, source: Point, facing: number,
  motion: boolean, timeline: Trace, feetOf: (id: string) => Point | undefined): boolean {
  const art = artOf(cast.skillId);
  if (!art || cast.ultimate) return false;
  const charging = cast.stage === "start";
  if (age < 0 || (!charging && (cast.stage !== "complete" || age >= art.duration))) return true;
  const progress = motion ? (charging ? Math.min(1, age / 270) : age / art.duration) : 0.45;
  const alpha = charging ? 0.8 : Math.min(0.95, (1 - progress) * 2.6);
  const dir = facing < 0 ? -1 : 1;
  if (charging) {
    const path = orbit(art.launch, progress);
    const point = { x: source.x + dir * path.x, y: source.y + path.y };
    if (motion) accent(ink, art, point, dir, progress, alpha);
    stampActive(ink, art, point, dir, alpha);
    return true;
  }
  const recipients = activeRecipients(cast, timeline);
  // Conjuração concluída sem acerto não desenha sinal no alvo.
  if (!recipients.size) recipients.add(cast.sourceId);
  for (const id of recipients) {
    const point = feetOf(id);
    if (!point) continue;
    const side = id === cast.sourceId ? dir : Math.sign(source.x - point.x) || -dir;
    const path = orbit(art.launch, progress);
    // Reserve a silhueta central para a pose e os números. A marca de mira é menor e neutra.
    const markingTarget = art.resolve === "target" && id !== cast.sourceId;
    const x = point.x + side * Math.max(16, path.x);
    const y = point.y + path.y;
    if (motion && !markingTarget) {
      const trail = orbit(art.launch, Math.max(0, progress - 0.26));
      ink.lineStyle(1, art.color, alpha * 0.56).lineBetween(point.x + side * Math.max(16, trail.x),
        point.y + trail.y, x, y);
      accent(ink, art, { x, y }, -side, progress, alpha);
    }
    stampActive(ink, art, { x, y }, -side, markingTarget ? alpha * 0.8 : alpha, markingTarget ? 1 : 2);
  }
  return true;
}
