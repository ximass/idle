/**
 * Encenação de um encontro no mapa: por onde o herói e cada inimigo andam para estarem no lugar certo na hora
 * dos eventos confirmados pelo servidor. Resultado, dano e tempos vêm da linha do tempo; aqui não há regra de
 * combate, relógio real nem sorteio — a mesma chave e o mesmo cursor mostram sempre a mesma cena.
 */
import type { ReplayCombatant, ReplayEvent } from "@medieval-rpg/contracts";
import { type ActorMotion, attackMotion, strikeFor, strikeMotion } from "../replay/choreography";
import { castsFromPlace } from "../replay/engagement";
import { attackLeadMs, type BattleTimeline, liveEntranceMs } from "../replay/timeline";
import type { FieldMap, FieldPoint } from "./field-map";
import { entrancePath, tail, type ViewRect } from "./entrance";
import { arrangeRing, type RingBounds, type RingPlace, type RingShape } from "./ring";
import { groundOf } from "./ground";
import { clampToMap, findPath, headingView, makePath, type Path, viewToward } from "./path";

/** Presença de um inimigo no campo, no relógio do encontro (ms). Na etapa 2 vem dos eventos `presence` do trace. */
export interface Presence {
  /** Entra no mapa e começa a andar. Antes disso não é desenhado. */
  readonly spawnAtMs: number;
  /** Termina a aproximação. */
  readonly arriveAtMs: number;
  /** Ocupa uma vaga de ataque. Ausente: ao chegar. Depois de `arriveAtMs`, o inimigo espera em volta até lá. */
  readonly engageAtMs?: number;
  /** Só na cena: começo da caminhada de quem foi descoberto depois de surgir. */
  readonly enterAtMs?: number;
}

/** Ritmos visuais experimentais, em pixels por segundo, pixels e milissegundos. */
export const heroSpeed = 80;
export const enemySpeed = 230;
export const enemyWaitSpeed = 140;
const defaultArrivalMs = 760;
const contactMarginMs = 180;
const minimumWalkMs = 320;
const spawnDistance = 220;
/** Trechos de ondas entram de mais longe e aparecem mais devagar, porque o anel de espera é maior. */
const waveSpawnDistance = 250;
/** Surgimentos tão próximos no tempo não usam o mesmo ponto de entrada. */
const sharedSpawnMs = 1_500;
const fadeInMs = 180;
const waveFadeInMs = 360;
const stepInMs = 260;

/** Quanto o alvo precisa estar acima de quem espera para este ficar de costas, em graus. */
const waitingBackDegrees = 30;

/** Vagas em volta do herói, na vista oblíqua: a profundidade é comprimida. */
export const slotOffsets: readonly FieldPoint[] = [
  { x: 60, y: 2 }, { x: -60, y: 2 }, { x: 48, y: 38 }, { x: -48, y: -34 }, { x: -48, y: 38 }, { x: 48, y: -34 },
];
const rangedMonsters = new Set(["wandering-wisp", "grieving-banshee"]);
/** Corpos grandes atacam de mais longe, para não cobrir quem atacam. */
const reachScale = (monsterId: string | null) => monsterId === "hollow-oak-guardian" ? 1.6 : monsterId === "ancient-tusk" ? 1.35 : 1;

/**
 * Formação do trio na sala, em volta da âncora: os inimigos vêm da direita, então a frente fica mais perto deles, o
 * meio atrás e acima, a retaguarda mais atrás e abaixo.
 */
export const partyOffsets = {
  front: { x: 36, y: 0 }, middle: { x: -18, y: -34 }, rear: { x: -58, y: 26 },
} as const;
const positionOrder = ["front", "middle", "rear"] as const;
/** A câmera do trio mira um pouco à frente, para caber quem ataca. */
export const partyFocusShift = 42;
/** Espera e vagas de ataque do trio, todas do lado dos inimigos. */
const partyShape: RingShape = {
  ring: [
    { x: 142, y: -40 }, { x: 138, y: 54 }, { x: 110, y: -92 }, { x: 98, y: 102 }, { x: 178, y: 8 },
    { x: 56, y: -108 }, { x: 46, y: 112 }, { x: 186, y: -76 }, { x: 182, y: 92 },
  ],
  attack: [{ x: 54, y: 2 }, { x: 44, y: 36 }, { x: 44, y: -34 }, { x: 74, y: 20 }, { x: 74, y: -18 }],
};
/** Depois do golpe recebido por outro herói, ou da queda do alvo, quanto o atacante espera para trocar de lugar. */
const retargetAfterHitMs = 440;
const retargetAfterFallMs = 300;
/** Distância aproximada entre quem golpeia corpo a corpo e o alvo, e o corpo de um herói parado no chão. */
const meleeReach = 40;
const heroBody = { x: 36, y: 26 } as const;
/** Desvios de profundidade do golpe quando um aliado ocupa o ponto de contato, do menor ao maior. */
const strikeDetours = [0, 26, -26, 40, -40] as const;

/** Tempo que um inimigo caído fica inteiro e quanto leva para sumir. */
const remainsHoldMs = 900;
const remainsFadeMs = 1_600;
export const remainsAlpha = (ageMs: number) => 1 - Math.max(0, Math.min(1, (ageMs - remainsHoldMs) / remainsFadeMs));

export function hashKey(key: string): number {
  let hash = 2_166_136_261;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16_777_619);
  // Espalha os bits baixos: chaves vizinhas ("41", "42") não devem escolher sempre o mesmo ponto.
  hash = Math.imul(hash ^ (hash >>> 15), 2_246_822_507);
  return (hash ^ (hash >>> 13)) >>> 0;
}

/**
 * Presença padrão para o feed atual, sem eventos `presence`: o inimigo surge junto com o encontro e chega antes
 * do primeiro contato confirmado que o envolve.
 */
export function defaultPresence(timeline: BattleTimeline, id: string): Presence {
  const spawnAtMs = -liveEntranceMs;
  const contact = timeline.events.find(event => event.kind !== "knockout" && (event.sourceId === id || event.targetId === id))?.atMs;
  const arriveAtMs = contact === undefined ? defaultArrivalMs
    : Math.max(spawnAtMs + minimumWalkMs, Math.min(defaultArrivalMs, contact - contactMarginMs));
  return { spawnAtMs, arriveAtMs };
}

/**
 * Ponto de entrada de um inimigo: um dos três surgimentos mais próximos da distância ideal (a borda da câmera),
 * escolhido pela chave do encontro.
 */
export function chooseSpawn(spawns: readonly FieldPoint[], around: FieldPoint, seed: number, ideal = spawnDistance): FieldPoint {
  const ranked = [...spawns].sort((a, b) =>
    Math.abs(Math.hypot(a.x - around.x, a.y - around.y) - ideal)
    - Math.abs(Math.hypot(b.x - around.x, b.y - around.y) - ideal) || a.x - b.x || a.y - b.y);
  return ranked[seed % Math.min(3, ranked.length)] ?? { x: around.x + ideal, y: around.y };
}

export interface FieldPose extends ActorMotion {
  /** Falso antes do surgimento. */
  readonly visible: boolean;
  /** Surgimento gradual, de 0 a 1. */
  readonly alpha: number;
}

interface Track {
  readonly fighter: ReplayCombatant;
  readonly ranged: boolean;
  readonly down: number;
  readonly presence: Presence;
  readonly slot: FieldPoint;
  readonly wait: FieldPoint;
  /** Calculado quando o ator aparece, com a vista daquele momento. */
  readonly approach: () => Path;
  readonly stepIn: Path;
  readonly attacks: Extract<ReplayEvent, { kind: "attack" }>[];
}

export interface EncounterInput {
  readonly map: FieldMap;
  readonly loop: Path;
  /** Distância no circuito em que o herói está quando o encontro começa. */
  readonly heroStart: number;
  /** Identidade do encontro; decide surgimentos. */
  readonly key: string;
  readonly timeline: BattleTimeline;
  readonly presence?: ReadonlyMap<string, Presence> | undefined;
  /** Falso com movimento reduzido: sem investidas. */
  readonly animated: boolean;
  /** Câmera do mapa: com ela, os inimigos vêm de fora da vista. Ausente, partem dos surgimentos. */
  readonly camera?: FieldSight | undefined;
  /** Trio numa dungeon: distância no circuito da âncora da sala. O grupo caminha até lá. */
  readonly roomStop?: number | undefined;
}

export interface FieldSight {
  /** Retângulo visível quando o herói está em `anchor`. */
  visible(anchor: FieldPoint): ViewRect;
  /** Faixa livre do HUD em volta de `anchor`; a mesma durante o encontro. */
  ringBounds(anchor: FieldPoint): RingBounds;
  /** Caminhos de entrada já mostrados: não mudam com a câmera, a consulta seguinte ou a volta no replay. */
  readonly paths: Map<string, Path>;
}

export interface EncounterStage {
  /** Distância no circuito em que o herói para e luta. */
  readonly heroStop: number;
  readonly anchor: FieldPoint;
  /** Distância no circuito em que o herói está no instante. */
  heroDistance(atMs: number): number;
  /**
   * O que a câmera segue quando não é o próprio herói: o ponto de parada num trecho de ondas (sem as investidas), o
   * centro do trio ou o meio entre o herói e um chefe grande.
   */
  focus(atMs: number): FieldPoint | undefined;
  presenceOf(id: string): Presence | undefined;
  sample(id: string, atMs: number): FieldPose | undefined;
}

const pose = (x: number, y: number, facing: number, walkDistance: number | null = null, alpha = 1, visible = true,
  view: FieldPose["view"] = "front"): FieldPose => ({ x, y, facing, angle: 0,
  stride: walkDistance === null ? 0 : Math.sin(walkDistance / 36 * Math.PI * 2), walkDistance, visible, alpha, view });

const toward = (from: number, to: number, fallback = 1) => Math.abs(to - from) < 2 ? fallback : to > from ? 1 : -1;

export function stageEncounter({ map, loop, heroStart, key, timeline, presence, animated, camera, roomStop }: EncounterInput): EncounterStage {
  const ground = groundOf(map.obstacles, map);
  const enemies = timeline.combatants.filter(({ side }) => side === "enemy");
  const heroes = timeline.combatants.filter(({ side }) => side === "player");
  const presences = new Map(enemies.map(({ id }) => [id, presence?.get(id) ?? defaultPresence(timeline, id)]));
  const firstSpawn = Math.min(-liveEntranceMs, ...[...presences.values()].map(({ spawnAtMs }) => spawnAtMs));
  const party = roomStop !== undefined && heroes.length > 1;
  // O trio tem até a chegada dos primeiros inimigos para atravessar a passagem; o herói solo para logo.
  const arrivalsAt = [...presences.values()].map(({ arriveAtMs }) => arriveAtMs);
  const firstArrival = party && arrivalsAt.length ? Math.min(...arrivalsAt) : Math.min(...arrivalsAt, defaultArrivalMs);
  // A parada não depende de eventos que ainda vão chegar: a vaga de ninguém muda no meio do encontro.
  const heroStop = party ? Math.max(heroStart, roomStop) : heroStart + heroSpeed * (defaultArrivalMs - firstSpawn) / 1000;
  const heroDistance = (time: number) => {
    const span = firstArrival - firstSpawn;
    return heroStart + (heroStop - heroStart) * (span > 0 ? Math.max(0, Math.min(1, (time - firstSpawn) / span)) : 1);
  };
  const anchor = loop.at(heroStop);
  // Com presença informada, o trecho é de ondas: anel de espera, vagas junto ao herói e entradas espalhadas.
  const waves = presence !== undefined;

  const tracks = new Map<string, Track>();
  const downs = new Map<string, number>();
  for (const event of timeline.events) {
    if (event.kind === "knockout" && !downs.has(event.combatantId)) downs.set(event.combatantId, event.atMs);
  }

  // Vagas na ordem de engajamento: quem cai libera a sua para quem esperou. A posição de espera segue a
  // ordem de chegada, que não muda quando o engajamento de alguém passa a ser conhecido.
  const compare = (a: number, b: number) => a < b ? -1 : a > b ? 1 : 0;
  const at = (id: string) => presences.get(id) as Presence;
  const arrivals = [...enemies].sort((a, b) => compare(at(a.id).arriveAtMs, at(b.id).arriveAtMs)).map(({ id }) => id);
  const order = [...enemies].sort((a, b) =>
    compare(at(a.id).engageAtMs ?? at(a.id).arriveAtMs, at(b.id).engageAtMs ?? at(b.id).arriveAtMs));
  const taken: { slot: number; until: number }[] = [];
  const freeSpot = (scale: number, index: number): FieldPoint => {
    const offset = slotOffsets[index % slotOffsets.length] as FieldPoint;
    const ring = 1 + Math.floor(index / slotOffsets.length) * 0.5;
    return { x: anchor.x + offset.x * scale * ring, y: anchor.y + offset.y * scale * ring };
  };
  const rangedOf = (fighter: ReplayCombatant) => fighter.monsterId !== null && rangedMonsters.has(fighter.monsterId);
  const positionOf = (fighter: ReplayCombatant) => fighter.position ?? positionOrder[heroes.indexOf(fighter)] ?? "rear";
  const offsetOf = (fighter: ReplayCombatant): FieldPoint => party ? partyOffsets[positionOf(fighter)] : { x: 0, y: 0 };
  const spotOf = (fighter: ReplayCombatant): FieldPoint => ({ x: anchor.x + offsetOf(fighter).x, y: anchor.y + offsetOf(fighter).y });
  /** Na ordem em que os inimigos escolhem o alvo: frente, meio e retaguarda. */
  const targets = [...heroes].sort((a, b) => positionOrder.indexOf(positionOf(a)) - positionOrder.indexOf(positionOf(b)));
  const standing = (time: number) => targets.find(hero => hero.hp > 0 && (downs.get(hero.id) ?? Infinity) > time);

  interface Retarget { readonly fromMs: number; readonly hero: ReplayCombatant }
  /**
   * De quem cada atacante do trio está perto: a frente de pé quando engaja e, depois, quem os eventos confirmados
   * mostram. Só entram trocas posteriores a eventos já ocorridos, então o passado não muda quando o trace cresce.
   */
  const aims = new Map<string, { first: ReplayCombatant; changes: Retarget[] }>();
  function aimOf(enemy: ReplayCombatant): { first: ReplayCombatant; changes: Retarget[] } {
    let found = aims.get(enemy.id);
    if (found) return found;
    const engage = at(enemy.id).engageAtMs ?? at(enemy.id).arriveAtMs;
    const first = standing(engage) ?? targets[0] as ReplayCombatant;
    const changes: Retarget[] = [];
    let current = first;
    for (const event of timeline.events) {
      if (event.atMs < engage) continue;
      if (event.kind === "knockout") {
        const next = event.combatantId === current.id ? standing(event.atMs) : undefined;
        if (next) { current = next; changes.push({ fromMs: event.atMs + retargetAfterFallMs, hero: next }); }
      } else if (event.kind === "attack" && event.sourceId === enemy.id && event.targetId !== current.id) {
        const hit = heroes.find(hero => hero.id === event.targetId);
        if (hit && (downs.get(hit.id) ?? Infinity) > event.atMs) {
          current = hit;
          changes.push({ fromMs: event.atMs + retargetAfterHitMs, hero: hit });
        }
      }
    }
    found = { first, changes };
    aims.set(enemy.id, found);
    return found;
  }

  /** Caminho do surgimento (ou de fora da vista) até a espera, no máximo o que dá para andar até a chegada. */
  function approachTo(id: string, spawn: FieldPoint, wait: FieldPoint, presentAt: Presence, obstacles: FieldMap["obstacles"]): () => Path {
    let path: Path | undefined;
    const duration = presentAt.arriveAtMs - (presentAt.enterAtMs ?? presentAt.spawnAtMs);
    return () => {
      const kept = camera?.paths.get(id);
      // Um caminho guardado só vale se ainda termina na mesma espera.
      if (kept && distance(kept.at(kept.length), wait) < 1) return kept;
      if (camera && Number.isFinite(duration) && duration > 0) {
        path = entrancePath({ map, view: camera.visible(anchor), anchor, wait, spawn, obstacles, durationMs: duration, maxSpeed: enemySpeed });
        camera.paths.set(id, path);
        return path;
      }
      path ??= tail(makePath(findPath(spawn, wait, obstacles, map)),
        Math.max(48, enemySpeed * (presentAt.arriveAtMs - presentAt.spawnAtMs) / 1000));
      return path;
    };
  }

  const offsets = new Map<string, FieldPoint>();
  function track(fighter: ReplayCombatant, spawn: FieldPoint, wait: FieldPoint, slot: FieldPoint, obstacles = map.obstacles): void {
    const presentAt = at(fighter.id);
    tracks.set(fighter.id, { fighter, ranged: rangedOf(fighter), presence: presentAt, slot, wait,
      approach: approachTo(fighter.id, spawn, wait, presentAt, obstacles), stepIn: makePath(findPath(wait, slot, map.obstacles, map)),
      down: downs.get(fighter.id) ?? Infinity, attacks: [] });
  }

  if (waves) {
    // Na ordem de surgimento, que é a da lista: os pontos já usados não mudam quando ela cresce.
    const spawned = [...enemies].sort((a, b) => compare(at(a.id).spawnAtMs, at(b.id).spawnAtMs));
    const entries = new Map<string, FieldPoint>();
    // O trio só recebe inimigos do lado para o qual a frente está voltada, e da própria sala.
    const ahead = party ? map.spawns.filter(point => point.x > anchor.x - 30 && distance(point, anchor) < 460) : [];
    const spawns = ahead.length >= 4 ? ahead : map.spawns;
    for (const fighter of spawned) {
      const used = spawned.filter(other => entries.has(other.id)
        && at(fighter.id).spawnAtMs - at(other.id).spawnAtMs < sharedSpawnMs).map(other => entries.get(other.id));
      const open = spawns.filter(point => !used.includes(point));
      entries.set(fighter.id, chooseSpawn(open.length ? open : spawns, anchor, hashKey(`${key}:${fighter.id}`), waveSpawnDistance));
    }
    const places = arrangeRing(anchor, spawned.map(fighter => ({
      id: fighter.id, from: entries.get(fighter.id) as FieldPoint, spawnAtMs: at(fighter.id).spawnAtMs,
      engageAtMs: at(fighter.id).engageAtMs ?? at(fighter.id).arriveAtMs, downAtMs: downs.get(fighter.id) ?? Infinity,
      reach: reachScale(fighter.monsterId) * (rangedOf(fighter) ? 2.1 : 1),
      origin: party ? spotOf(aimOf(fighter).first) : undefined,
    })), map, camera?.ringBounds(anchor), party ? partyShape : undefined);
    // Os heróis também são contornados: ninguém chega à espera passando por cima deles.
    const around = [...map.obstacles, ...(party ? heroes.map(hero => ({ ...spotOf(hero), rx: 26, ry: 16 }))
      : [{ x: anchor.x, y: anchor.y, rx: 44, ry: 26 }])];
    for (const fighter of spawned) {
      const { wait, slot, offset } = places.get(fighter.id) as RingPlace;
      offsets.set(fighter.id, offset);
      track(fighter, entries.get(fighter.id) as FieldPoint, wait, slot, around);
    }
  } else for (const fighter of order) {
    const presentAt = at(fighter.id);
    const seed = hashKey(`${key}:${fighter.id}`);
    const spawn = chooseSpawn(map.spawns, anchor, seed);
    const scale = reachScale(fighter.monsterId) * (rangedOf(fighter) ? 2.1 : 1);
    const engage = presentAt.engageAtMs ?? presentAt.arriveAtMs;
    const down = downs.get(fighter.id) ?? Infinity;
    const occupied = new Set(taken.filter(entry => entry.until > engage).map(({ slot }) => slot));
    const near = slotOffsets.map((_, index) => index).filter(index => !occupied.has(index))
      .sort((a, b) => distance(freeSpot(scale, a), spawn) - distance(freeSpot(scale, b), spawn) || a - b);
    const index = near.find(index => ground.free(freeSpot(scale, index))) ?? near[0]
      ?? slotOffsets.length + taken.length % slotOffsets.length;
    // Quem cai antes de engajar nunca ocupou a vaga.
    if (down > engage) taken.push({ slot: index, until: down });
    const slot = ground.nearest(clampToMap(freeSpot(scale, index), map));
    // Quem chega sem vaga espera num anel externo, do lado de onde veio.
    let wait = slot;
    if (engage > presentAt.arriveAtMs) {
      const rank = arrivals.indexOf(fighter.id);
      const side = Math.sign(spawn.x - anchor.x) || (rank % 2 ? -1 : 1);
      const row = rank % 3;
      wait = ground.nearest(clampToMap({ x: anchor.x + side * (108 + Math.floor(rank / 3) * 24), y: anchor.y + (row === 1 ? 38 : row === 2 ? -36 : 4) }, map));
    }
    track(fighter, spawn, wait, slot);
  }
  heroes.forEach((fighter, i) => {
    const spot = party ? spotOf(fighter) : { x: anchor.x, y: anchor.y + i * 30 };
    tracks.set(fighter.id, { fighter, ranged: fighter.classId === "mage" || fighter.classId === "archer",
      presence: { spawnAtMs: -Infinity, arriveAtMs: firstArrival }, slot: spot, wait: spot, approach: () => makePath([spot]),
      stepIn: makePath([spot]), down: downs.get(fighter.id) ?? Infinity, attacks: [] });
  });

  const completions = new Set((timeline.casts ?? []).filter(({ stage }) => stage === "complete")
    .map(({ sourceId, skillId, atMs }) => JSON.stringify([sourceId, skillId, atMs])));
  for (const event of timeline.events) {
    if (event.kind !== "attack") continue;
    if (event.skillId && event.skillId !== "ice-lance" && !completions.has(JSON.stringify([event.sourceId, event.skillId, event.atMs]))) continue;
    const source = tracks.get(event.sourceId), target = tracks.get(event.targetId);
    if (!source || !target || source.fighter.side === target.fighter.side) continue;
    const previous = source.attacks.at(-1);
    if (previous?.atMs !== event.atMs) source.attacks.push(event);
  }

  /** Posição sem golpes: aproximação, espera e passo até a vaga. */
  function base(track: Track, time: number): FieldPose {
    const t = Math.min(time, track.down);
    if (track.fighter.side === "player") {
      // Quem já entra caído fica no chão, no seu lugar.
      if (party && track.fighter.hp === 0) return pose(track.slot.x, track.slot.y, 1);
      const travelled = heroDistance(t);
      const walking = travelled < heroStop;
      const path = loop.at(travelled);
      const view = walking ? headingView(loop, travelled) : "front";
      if (!party) {
        const point = walking ? path : track.slot;
        return pose(point.x, point.y, path.facing, walking ? travelled : null, 1, true, view);
      }
      const offset = offsetOf(track.fighter);
      return walking ? pose(path.x + offset.x, path.y + offset.y, path.facing, travelled, 1, true, view)
        : pose(track.slot.x, track.slot.y, 1);
    }
    const { spawnAtMs, arriveAtMs, engageAtMs, enterAtMs = spawnAtMs } = track.presence;
    const facing = toward(track.slot.x, anchor.x, -1);
    // Antes de aparecer não há caminho escolhido: a posição não é desenhada.
    if (t < enterAtMs) return pose(track.wait.x, track.wait.y, facing, null, 0, false);
    const alpha = Math.min(1, (t - enterAtMs) / (waves ? waveFadeInMs : fadeInMs));
    if (t < arriveAtMs) {
      const approach = track.approach();
      const travelled = approach.length * (t - enterAtMs) / (arriveAtMs - enterAtMs);
      const point = approach.at(travelled);
      return pose(point.x, point.y, point.facing, travelled, alpha, true, headingView(approach, travelled));
    }
    // Nas ondas todos param no anel ao chegar: saber depois quando engajou não muda o caminho já feito.
    if (engageAtMs === undefined || (!waves && engageAtMs <= arriveAtMs)) return pose(track.slot.x, track.slot.y, facing, null, alpha);
    if (t < engageAtMs) {
      // Quem espera bem abaixo de quem vai atacar fica de costas para a câmera.
      const aim = party ? spotOf(aimOf(track.fighter).first) : anchor;
      return pose(track.wait.x, track.wait.y, toward(track.wait.x, anchor.x, -1), null, alpha, true,
        viewToward(aim.x - track.wait.x, aim.y - track.wait.y, waitingBackDegrees));
    }
    const duration = Math.max(stepInMs, track.stepIn.length / enemyWaitSpeed * 1000);
    if (t < engageAtMs + duration) {
      const travelled = track.stepIn.length * (t - engageAtMs) / duration;
      const point = track.stepIn.at(travelled);
      return pose(point.x, point.y, toward(point.x, anchor.x, facing), track.approach().length + travelled, 1, true,
        headingView(track.stepIn, travelled));
    }
    return party ? follow(track, t, engageAtMs + duration) : pose(track.slot.x, track.slot.y, facing);
  }

  /** O atacante do trio acompanha o alvo: anda da vaga junto a um herói até a vaga junto a outro. */
  function follow(track: Track, time: number, settledAt: number): FieldPose {
    const { first, changes } = aimOf(track.fighter);
    const offset = offsets.get(track.fighter.id) ?? { x: 54, y: 2 };
    const beside = (hero: ReplayCombatant) => ({ x: spotOf(hero).x + offset.x, y: spotOf(hero).y + offset.y });
    let point = track.slot, target = first, walked = track.approach().length + track.stepIn.length;
    for (const change of changes) {
      const from = Math.max(settledAt, change.fromMs);
      if (time < from) break;
      const next = beside(change.hero), length = distance(point, next);
      const duration = Math.max(stepInMs, length / enemyWaitSpeed * 1000);
      target = change.hero;
      if (time < from + duration) {
        const share = (time - from) / duration;
        const x = point.x + (next.x - point.x) * share, y = point.y + (next.y - point.y) * share;
        return pose(x, y, toward(x, spotOf(target).x, -1), walked + length * share, 1, true,
          viewToward(next.x - point.x, next.y - point.y));
      }
      point = next;
      walked += length;
    }
    return pose(point.x, point.y, toward(point.x, spotOf(target).x, -1));
  }

  /** Para onde o ator olha parado: o alvo do golpe mais próximo no tempo, ou o inimigo vivo já presente. */
  function facingFor(track: Track, time: number, current: FieldPose): number {
    const enemiesAt = track.fighter.side === "player"
      ? [...tracks.values()].filter(other => other.fighter.side === "enemy" && other.down > time && other.presence.spawnAtMs <= time)
      : [];
    const next = track.attacks.find(event => event.atMs >= time - 440) ?? track.attacks.at(-1);
    const target = next && tracks.get(next.targetId);
    if (target && (track.fighter.side === "enemy" || target.down > time - 440)) {
      return toward(current.x, base(target, time).x, current.facing);
    }
    const nearest = enemiesAt.map(other => base(other, time))
      .sort((a, b) => distance(current, a) - distance(current, b))[0];
    return nearest ? toward(current.x, nearest.x, current.facing) : current.facing;
  }

  /**
   * Um inimigo pode estar colado em outro herói. Quem vai até ele para um pouco acima ou abaixo, para não ficar no
   * mesmo ponto do aliado. O golpe e o alvo não mudam.
   */
  function clearOfAllies(track: Track, aim: FieldPose, direction: 1 | -1, lane: number, atMs: number): FieldPose {
    const allies = heroes.filter(hero => hero.id !== track.fighter.id).flatMap(hero => {
      const ally = tracks.get(hero.id);
      return ally ? [base(ally, atMs)] : [];
    });
    const contact = { x: aim.x - direction * meleeReach, y: aim.y + (lane === 1 ? 15 : lane === 2 ? -15 : 0) };
    const room = (detour: number) => Math.min(...allies.map(ally =>
      Math.hypot((contact.x - ally.x) / heroBody.x, (contact.y + detour - ally.y) / heroBody.y)));
    const free = strikeDetours.find(detour => room(detour) >= 1)
      ?? [...strikeDetours].sort((a, b) => room(b) - room(a))[0] ?? 0;
    return { ...aim, y: aim.y + free };
  }

  function sample(id: string, time: number): FieldPose | undefined {
    const track = tracks.get(id);
    if (!track) return undefined;
    const t = Math.min(time, track.down);
    let current = base(track, t);
    // Quem já entrou caído não se vira.
    if (current.walkDistance === null && track.fighter.hp > 0) current = { ...current, facing: facingFor(track, t, current) };
    if (!animated || time >= track.down) return current;
    // O contato mais próximo do cursor decide a investida; os demais não se somam.
    let attack: Track["attacks"][number] | undefined;
    for (const event of track.attacks) {
      const age = t - event.atMs;
      if (age < -attackLeadMs) break;
      if (age < 440 && (!attack || Math.abs(age) < Math.abs(t - attack.atMs))) attack = event;
    }
    const target = attack && tracks.get(attack.targetId);
    if (!attack || !target) return current;
    const age = t - attack.atMs;
    const aim = base(target, attack.atMs);
    const direction = toward(current.x, aim.x, current.facing) > 0 ? 1 : -1;
    // No trio, cada herói chega ao inimigo por uma altura diferente.
    const lane = party && track.fighter.side === "player" ? positionOrder.indexOf(positionOf(track.fighter)) : 0;
    const fromPlace = track.ranged || castsFromPlace(track.fighter, attack);
    const landing = party && !fromPlace && track.fighter.side === "player" ? clearOfAllies(track, aim, direction, lane, attack.atMs) : aim;
    const moved = fromPlace
      ? attackMotion(current, aim, age, true)
      : strikeMotion(strikeFor(track.fighter) ?? "standard", current,
        { x: current.x, y: current.y, direction, lane, ranged: false }, landing, age, target.fighter, Infinity, undefined, "standard", false);
    // A investida é reta: perto de uma pedra ou tronco, passa ao lado da base.
    return { ...moved, ...ground.aside(moved), visible: current.visible, alpha: current.alpha };
  }

  const heroBase = (time: number): FieldPoint => heroDistance(time) < heroStop ? loop.at(heroDistance(time)) : anchor;
  const big = enemies.find(({ monsterId }) => reachScale(monsterId) > 1);
  const focus = (time: number): FieldPoint | undefined => {
    const base = heroBase(time);
    if (party) return { x: base.x + partyFocusShift, y: base.y };
    if (waves) return base;
    const boss = big && tracks.get(big.id);
    if (!boss) return undefined;
    // Chefe grande: a vista divide o caminho entre os dois, à medida que ele chega.
    const share = Math.max(0, Math.min(1, time / boss.presence.arriveAtMs));
    return { x: base.x + (boss.slot.x - anchor.x) * 0.45 * share, y: base.y };
  };
  return { heroStop, anchor, heroDistance, focus, presenceOf: id => presences.get(id), sample };
}

function distance(a: FieldPoint, b: FieldPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
