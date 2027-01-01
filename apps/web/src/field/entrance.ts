/**
 * Por onde um inimigo entra em cena: de fora da vista, caminhando, quando o tempo de aproximação permite.
 * Vale a vista do momento em que ele aparece; quem chama guarda o caminho, para a câmera não movê-lo depois.
 * Só apresentação: nenhum resultado depende daqui.
 */
import type { FieldMap, FieldPoint } from "./field-map";
import { groundOf } from "./ground";
import { findPath, makePath, type Obstacle, type Path } from "./path";

/** Retângulo visível, em pixels do mundo. */
export interface ViewRect { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }

/** Quanto os pés precisam passar de cada borda para o corpo, o nome e a barra ficarem fora da vista. */
export const hidden = { side: 40, above: 8, below: 76 } as const;
/** Ritmo mais lento de quem vem de fora da vista, em px/s: abaixo disso, a caminhada começa mais longe. */
export const strollSpeed = 60;
/** Vistas mais estreitas que isto recebem os inimigos pelos lados, para não passarem sob o HUD. */
const narrowView = 500;
/** Desvios de altura, do menor ao maior, para entrar por um lado em parte fechado. */
const sideShifts = [40, -40, 80, -80, 120, -120, 160, -160] as const;

/** Um ponto calculado sobre a borda pode sair a uma fração ínfima dela. */
const edgeSlack = 1e-6;
export const outside = ({ x, y }: FieldPoint, view: ViewRect): boolean =>
  x <= view.left - hidden.side + edgeSlack || x >= view.right + hidden.side - edgeSlack
  || y <= view.top - hidden.above + edgeSlack || y >= view.bottom + hidden.below - edgeSlack;

export interface EntranceInput {
  readonly map: FieldMap;
  readonly view: ViewRect;
  readonly anchor: FieldPoint;
  /** Onde o inimigo para. */
  readonly wait: FieldPoint;
  /** Surgimento sorteado no mapa: diz de que lado ele vem. */
  readonly spawn: FieldPoint;
  readonly obstacles: readonly Obstacle[];
  /** Tempo de caminhada, em ms, e ritmo máximo, em px/s. */
  readonly durationMs: number;
  readonly maxSpeed: number;
}

export function entrancePath(input: EntranceInput): Path {
  const { map, view, anchor, wait, spawn, obstacles } = input;
  const longest = input.maxSpeed * input.durationMs / 1000;
  const shortest = strollSpeed * input.durationMs / 1000;
  const route = (from: FieldPoint) => makePath(findPath(from, wait, obstacles, map));
  const side = Math.sign(wait.x - anchor.x) || Math.sign(spawn.x - anchor.x) || 1;
  const depth = Math.sign(wait.y - anchor.y) || Math.sign(spawn.y - anchor.y) || -1;
  const lateral = { x: side > 0 ? view.right + hidden.side : view.left - hidden.side, y: wait.y };
  const trail = exitPoint(wait, spawn, view);
  const vertical = { x: wait.x, y: depth > 0 ? view.bottom + hidden.below : view.top - hidden.above };
  // Na vista larga o caminho segue o lado do surgimento; na estreita, pelos lados a faixa livre é respeitada.
  const candidates = view.right - view.left < narrowView ? [lateral, trail, vertical] : [trail, lateral, vertical];
  // Com rocha ou mata nesse ponto, tenta outras alturas do mesmo lado antes de recorrer a um surgimento.
  const shifted = sideShifts.map(dy => ({ x: lateral.x, y: wait.y + dy })).filter(({ y }) => y > view.top && y < view.bottom);
  const ground = groundOf(map.obstacles, map);
  for (const from of [...candidates, ...shifted]) {
    if (!from || !ground.free(from)) continue;
    const path = route(from);
    if (path.length > longest) continue;
    if (path.length >= shortest) return path;
    // Perto demais para os passos parecerem naturais: recua na mesma direção, ainda fora da vista.
    const reach = Math.hypot(from.x - wait.x, from.y - wait.y) || 1;
    const back = { x: wait.x + (from.x - wait.x) / reach * shortest, y: wait.y + (from.y - wait.y) / reach * shortest };
    const start = ground.nearest(back);
    const further = route(start);
    return outside(start, view) && further.length > path.length && further.length <= longest ? further : path;
  }
  return fromCover(input, longest);
}

/** Onde a reta que sai da espera rumo ao surgimento deixa a vista. */
function exitPoint(wait: FieldPoint, spawn: FieldPoint, view: ViewRect): FieldPoint | null {
  const dx = spawn.x - wait.x, dy = spawn.y - wait.y;
  if (!dx && !dy) return null;
  const edge = (delta: number, from: number, low: number, high: number) =>
    delta > 0 ? (high - from) / delta : delta < 0 ? (low - from) / delta : Infinity;
  const t = Math.min(edge(dx, wait.x, view.left - hidden.side, view.right + hidden.side),
    edge(dy, wait.y, view.top - hidden.above, view.bottom + hidden.below));
  return t > 0 && Number.isFinite(t) ? { x: wait.x + dx * t, y: wait.y + dy * t } : null;
}

/** Um objeto do mapa desenhado à frente do ponto, cobrindo parte de quem está ali. */
export function behindProp(point: FieldPoint, map: FieldMap): boolean {
  return map.placements.some(({ frame, x, y }) => {
    const size = map.propFrames[frame];
    return !!size && y > point.y && Math.abs(x - point.x) < size.width / 2 && y - size.height < point.y - 20;
  });
}

/**
 * Vista larga demais para o tempo de aproximação: sai de um surgimento do mapa ao alcance, de preferência atrás de
 * uma árvore ou pedra. Sem nenhum ao alcance, só o trecho final da trilha do surgimento sorteado.
 */
function fromCover(input: EntranceInput, longest: number): Path {
  const { map, wait, spawn, obstacles } = input;
  const reach = Math.max(48, longest);
  const full = (from: FieldPoint) => makePath(findPath(from, wait, obstacles, map));
  const near = map.spawns.map(point => ({ point, path: full(point), covered: behindProp(point, map),
    off: Math.hypot(point.x - spawn.x, point.y - spawn.y) }))
    .filter(entry => entry.path.length <= reach && entry.path.length > 48)
    .sort((a, b) => Number(b.covered) - Number(a.covered) || a.off - b.off);
  return near[0]?.path ?? tail(full(spawn), reach);
}

/** Os últimos `reach` pixels de um caminho. */
export function tail(path: Path, reach: number): Path {
  if (path.length <= reach) return path;
  const start = path.length - reach;
  let walked = 0;
  const rest = path.points.filter((point, i) => {
    const previous = path.points[i - 1];
    if (previous) walked += Math.hypot(point.x - previous.x, point.y - previous.y);
    return walked > start;
  });
  return makePath([path.at(start), ...rest]);
}
