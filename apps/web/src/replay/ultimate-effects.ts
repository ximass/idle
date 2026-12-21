import type { ReplayCast } from "@medieval-rpg/contracts";
import type { Point } from "./choreography";
import type { BattleTimeline } from "./timeline";

interface Ink {
  fillStyle(color: number, alpha?: number): Ink;
  fillRect(x: number, y: number, width: number, height: number): Ink;
  lineStyle(width: number, color: number, alpha?: number): Ink;
  lineBetween(x1: number, y1: number, x2: number, y2: number): Ink;
}
type Path = "rise" | "fan" | "drive" | "fall" | "orbit" | "close";
type Motif = readonly [color: number, path: Path, duration: number, rows: readonly string[]];

// Pequenas gravuras em dois valores; a silhueta, o percurso e o tempo também identificam a habilidade sem cor.
// Massa e rebites do Guerreiro; penas e espinhos do Arqueiro; cristais do Mago; lâminas e névoa do Ladino;
// lírios e raios do Clérigo; heráldica do Paladino. Os tons de ouro unem as supremas ao selo da interface.
const motifs = {
  "unbreakable-fortress": [0xd69a70, "close", 610, ["#.#.#", "#####", ".###.", ".#.#.", "##.##"]],
  "berserker-rage": [0xe3754a, "rise", 360, ["..#.#", ".###.", "#.##.", ".##..", ".#..."]],
  "devastating-charge": [0xf2aa68, "drive", 330, ["...#.", ".###.", "#####", ".###.", "...#."]],
  "ruin-arrow": [0xb7dd89, "drive", 300, ["....#","..###",".#.##","..#..","##..."]],
  "relentless-barrage": [0x9ac777, "fan", 430, ["#..#.",".#..#","..#..","#..#.",".#..#"]],
  "trap-field": [0xc1a46b, "close", 540, ["#...#","##.##",".#.#.",".###.","#...#"]],
  meteor: [0xf4904e, "fall", 500, ["....#","...#.",".###.","####.",".##.."]],
  blizzard: [0x9ae3ec, "fan", 620, ["#.#.#",".###.","#####",".###.","#.#.#"]],
  "arcane-overload": [0xb69beb, "orbit", 570, ["..#..",".#.#.","#.#.#",".#.#.","..#.."]],
  "blade-dance": [0xd2b0d9, "fan", 290, ["...##","..##.",".##.#","##.#.","..#.."]],
  epidemic: [0xb0cf69, "orbit", 600, [".#.#.","#...#","..#..",".###.","..#.."]],
  "shadow-veil": [0x9287ad, "close", 510, ["..##.",".###.","##.#.","#..##","..#.."]],
  "divine-miracle": [0x99e8bf, "rise", 620, ["#...#","#.#.#",".###.","..#..",".###."]],
  "celestial-wrath": [0xf8cf82, "fall", 340, ["..###",".###.","####.","..#..",".#..."]],
  consecration: [0xead99c, "fan", 590, ["..#..","#.#.#",".###.","..#..","#####"]],
  "holy-bastion": [0xf1c367, "close", 600, ["#####","#.#.#","#####",".###.","..#.."]],
  "final-judgment": [0xffbe71, "fall", 400, [".###.",".###.","..#..","..#..",".##.."]],
  redemption: [0xaeebd2, "rise", 570, ["#...#","##.##","#####","..#..",".#.#."]],
} as const satisfies Record<string, Motif>;

export type UltimateId = keyof typeof motifs;

function known(id: string): id is UltimateId {
  return Object.hasOwn(motifs, id);
}

function* atTime<T extends { atMs: number }>(events: readonly T[], time: number): Generator<T> {
  let lo = 0;
  let hi = events.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if ((events[mid]?.atMs ?? Infinity) < time) lo = mid + 1;
    else hi = mid;
  }
  for (let i = lo; i < events.length; i++) {
    const event = events[i];
    if (!event || event.atMs !== time) break;
    yield event;
  }
}

// Nunca pintar toda uma equipe por inferência. O trace de uma cura não traz skillId; por isso só
// associamos cura efetiva à única suprema de cura, sem outra conjuração concluída pela fonte no instante.
export function ultimateRecipients(cast: ReplayCast, timeline: Pick<BattleTimeline, "events" | "barriers" | "casts">): Set<string> {
  const ids = new Set<string>();
  if (!cast.ultimate || cast.stage !== "complete" || !known(cast.skillId)) return ids;
  const healing = cast.skillId === "divine-miracle" && !Array.from(atTime(timeline.casts ?? [], cast.atMs)).some(
    other => other.stage === "complete" && other.sourceId === cast.sourceId && other.skillId !== cast.skillId,
  );
  for (const e of atTime(timeline.events, cast.atMs)) {
    if (e.kind === "knockout" || e.sourceId !== cast.sourceId) continue;
    if (e.kind === "attack" && e.skillId === cast.skillId && e.hit && e.damage > 0) ids.add(e.targetId);
    if (e.kind === "heal" && healing && e.amount > 0) ids.add(e.targetId);
  }
  if (cast.skillId === "holy-bastion") {
    for (const e of atTime(timeline.barriers ?? [], cast.atMs)) {
      if (e.change === "applied" && e.sourceId === cast.sourceId && e.skillId === cast.skillId) ids.add(e.targetId);
    }
  }
  return ids;
}

type Span = readonly [left: number, right: number, top: number];
const engravings = new Map<readonly string[], Span[]>(
  Object.values(motifs).map(([, , , rows]) => {
    const spans: Span[] = [];
    rows.forEach((row, y) => {
      for (const match of row.matchAll(/#+/g)) {
        const left = match.index - 2;
        spans.push([left, left + match[0].length - 1, y - 2]);
      }
    });
    return [rows, spans] as const;
  }),
);

function stamp(ink: Ink, rows: readonly string[], x: number, y: number, dir: number, color: number, alpha: number, unit: number) {
  const cx = Math.round(x), cy = Math.round(y);
  const spans = engravings.get(rows);
  if (!spans) return;
  // Uma borda de sombra separa os tons de metal do chão claro de Eldoria sem um painel opaco.
  for (const border of [1, 0]) {
    ink.fillStyle(border ? 0x392e36 : color, alpha);
    for (const [left, right, top] of spans) {
      const start = dir < 0 ? -right : left;
      ink.fillRect(cx + start * unit - border, cy + top * unit - border,
        (right - left + 1) * unit + 2 * border, unit + 2 * border);
    }
  }
}

function pointOnPath(path: Path, i: number, t: number): Point {
  const lane = i - 1;
  switch (path) {
    case "rise": return { x: 20 + lane * 12, y: -5 - 26 * t * (1 - 0.15 * Math.abs(lane)) };
    case "fan": return { x: 18 + t * (12 - 5 * Math.abs(lane)), y: -18 + lane * (3 + 18 * t) };
    case "drive": return { x: 12 + 28 * t - 6 * Math.abs(lane), y: -19 + lane * 6 };
    case "fall": return { x: 18 + lane * 10 + 8 * t, y: -40 + 26 * t * t + lane * 3 };
    case "orbit": {
      const angle = (i / 3 + t * 0.45) * Math.PI * 2;
      return { x: Math.cos(angle) * 24, y: -5 + Math.sin(angle) * 8 - t * 12 };
    }
    case "close": return { x: 14 + (1 - t) * 19 + 4 * Math.abs(lane), y: -16 + lane * (7 + 12 * (1 - t)) };
  }
}

/** Arte efêmera de conjuração, não é um novo evento de combate. Sem relógio real, tween ou sorteio. */
export function drawUltimateSignature(
  ink: Ink, cast: ReplayCast, ageMs: number, feet: Point, facing: number, motion: boolean,
  timeline: Pick<BattleTimeline, "events" | "barriers" | "casts">, feetOf: (id: string) => Point | undefined,
): boolean {
  if (!cast.ultimate || !known(cast.skillId)) return false;
  const [color, path, duration, rows] = motifs[cast.skillId];
  const preparing = cast.stage === "start";
  if (ageMs < 0 || (!preparing && (cast.stage !== "complete" || ageMs >= duration))) return true;
  const t = motion ? (preparing ? Math.min(ageMs / 380, 1) : ageMs / duration) : 0.45;
  const alpha = preparing ? 0.75 : Math.min(1, (1 - t) * 3);
  const dir = facing < 0 ? -1 : 1;
  // Um glifo de perfil continua legível no modo reduzido; nenhum rastro, lampejo ou deslocamento nele.
  const marks = motion ? 3 : 1;
  for (let j = 0; j < marks; j++) {
    const i = motion ? j : 1;
    const u = preparing ? (1 - t) * 0.48 : t;
    const head = pointOnPath(path, i, u);
    const x = feet.x + dir * head.x, y = feet.y + head.y;
    if (motion && !preparing) {
      const tail = pointOnPath(path, i, Math.max(0, u - 0.24));
      ink.lineStyle(2, color, alpha * 0.55).lineBetween(Math.round(feet.x + dir * tail.x), Math.round(feet.y + tail.y), Math.round(x), Math.round(y));
    }
    stamp(ink, rows, x, y, dir, color, alpha, i === 1 ? 2 : 1);
    if (!preparing) ink.fillStyle(0xffdf77, alpha).fillRect(Math.round(x), Math.round(y) + 2, 2, 2);
  }
  if (preparing) return true;
  for (const id of ultimateRecipients(cast, timeline)) {
    if (id === cast.sourceId) continue;
    const target = feetOf(id);
    if (!target) continue;
    // Apenas a resolução: o contato já ocorreu neste instante do trace. Sem atrasar o dano,
    // sem novos projéteis e sem afirmar que houve cura, congelamento ou barreira persistente.
    const side = Math.sign(feet.x - target.x) || -dir;
    const spread = motion ? Math.round(7 * t) : 3;
    stamp(ink, rows, target.x + side * (17 + spread), target.y - 21 - spread, -side, color, alpha, 2);
  }
  return true;
}
