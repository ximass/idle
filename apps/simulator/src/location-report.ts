import {
  advancePveActivity, experienceForLevel, experienceToNextLevel, type PveActivityDefinition, startPveActivity,
} from "@medieval-rpg/game-engine";
import { type ClassId, classIds, type PveActivityCharacter, type PveEncounterRecord } from "@medieval-rpg/game-types";
import { deriveActivitySeed } from "./activity.js";
import { type BuildOptions, type BuildProfile, type BuildVariant, bestEquipment, simulatedBuild } from "./builds.js";
import { summarizeDurations } from "./experiment.js";
import { findSimulationTarget, resolveSoloActivity, type SimulationTarget } from "./targets.js";

const hourMs = 3_600_000;
const seedDerivation = "simulator-activity-seed-v1";
const round = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;
const perHour = (value: bigint | number, hours: number) => (hours > 0 ? Number(value) / hours : 0);

export interface LocationReportOptions {
  readonly baseSeed: string;
  /** Horas simuladas por classe, perfil e nível; uma morte reinicia a expedição até completar o total. */
  readonly hours: number;
  readonly levels: readonly number[];
  readonly profiles: readonly BuildProfile[];
  readonly variant: BuildVariant;
  /** Alvo e localidade solo; o padrão é a Alpha e a primeira localidade solo do alvo. */
  readonly target?: SimulationTarget;
  readonly locationId?: string;
  /** Classes medidas, na ordem dada; o padrão são as seis. */
  readonly classes?: readonly ClassId[];
}

interface MonsterTally {
  victories: number;
  defeats: number;
  draws: number;
  durations: number[];
  totalMs: bigint;
}

export interface SoloLocationMeasure {
  readonly elapsedMs: number;
  readonly sessions: number;
  readonly deaths: number;
  readonly victories: number;
  readonly defeats: number;
  readonly draws: number;
  readonly interrupted: number;
  readonly gold: bigint;
  readonly experience: bigint;
  readonly items: bigint;
  readonly equipment: number;
  /** Expedições reiniciadas porque o personagem subiu de nível. */
  readonly levelUps: number;
  readonly encountersByMonster: ReadonlyMap<string, MonsterTally>;
}

/**
 * O lote do motor só devolve o último encontro concluído (`lastEncounter`). Para obter a duração de cada
 * encontro, a expedição avança em janelas em que no máximo um encontro termina. A janela mínima é `searchMs`:
 * entre dois términos há sempre a busca mais a duração do combate. Como cada validação do motor é cara, a janela
 * cresce até 90% do menor intervalo observado entre términos; se um lote concluir mais de um encontro, a janela
 * encolhe e o lote é refeito a partir do mesmo checkpoint (imutável). O resultado equivale ao avanço contínuo, e
 * a conferência no fim de cada sessão acusa qualquer encontro perdido.
 */
function stepMsFor(definition: PveActivityDefinition): number {
  return definition.rules.searchMs > 0 ? definition.rules.searchMs : 1_000;
}

/**
 * Mede uma expedição solo de um personagem em nível fixo: o personagem começa no nível pedido, com XP mínima
 * do nível e a build do perfil. Após uma morte ou ao subir de nível, a expedição seguinte começa no mesmo
 * instante, no nível pedido, com os recursos do motor (a recuperação após a morte conta como tempo). Assim, as
 * taxas por hora valem para o nível pedido. As reinicializações aparecem em `sessions`, `deaths` e `levelUps`.
 */
export function measureSoloLocation(
  classId: ClassId, level: number, build: BuildOptions,
  { definition, baseSeed, hours, seedKey }: {
    readonly definition: PveActivityDefinition; readonly baseSeed: string; readonly hours: number; readonly seedKey: string;
  },
): SoloLocationMeasure {
  const totalMs = hours * hourMs;
  const stepMs = stepMsFor(definition);
  const { weaponId, allocated, modifiers, skillLoadout } = simulatedBuild(classId, level, build, definition.content);
  const startExperience = experienceForLevel(level, definition.rules.experienceCurve);
  const tallies = new Map<string, MonsterTally>();
  const totals = { victories: 0, defeats: 0, draws: 0, interrupted: 0, deaths: 0, gold: 0n, experience: 0n, items: 0n, equipment: 0 };
  let levelUps = 0;
  let elapsedMs = 0;
  let sessions = 0;
  let resources: PveActivityCharacter["resources"] = null;
  while (elapsedMs < totalMs) {
    const capMs = totalMs - elapsedMs;
    const character: PveActivityCharacter = {
      id: classId, classId, level, weaponId, allocated, modifiers, skillLoadout, resources, experience: startExperience,
    };
    const seed = deriveActivitySeed(baseSeed, `${definition.location.id}:report`, `${seedKey}:${sessions}`);
    let checkpoint = startPveActivity({ character, seed, reserved: [] }, definition);
    const recorded: PveEncounterRecord[] = [];
    const session = { victories: 0, defeats: 0, draws: 0 };
    let atMs = 0;
    let windowMs = stepMs;
    let minGapMs = Number.POSITIVE_INFINITY;
    let lastEndMs: number | null = null;
    for (;;) {
      const untilMs = Math.min(atMs + windowMs, capMs);
      const closing = untilMs === capMs;
      const batch = advancePveActivity(checkpoint, definition, { untilMs, closing, reserved: [] });
      if (batch.totals.victories + batch.totals.defeats + batch.totals.draws > 1 && windowMs > stepMs) {
        windowMs = Math.max(stepMs, Math.floor(windowMs / 2));
        minGapMs = Math.min(minGapMs, windowMs);
        continue;
      }
      if (batch.lastEncounter !== null) {
        recorded.push(batch.lastEncounter);
        const endMs = batch.lastEncounter.startedAtMs + batch.lastEncounter.durationMs;
        if (lastEndMs !== null) minGapMs = Math.min(minGapMs, endMs - lastEndMs);
        lastEndMs = endMs;
        if (Number.isFinite(minGapMs)) windowMs = Math.max(stepMs, Math.floor(minGapMs * 0.9));
      }
      session.victories += batch.totals.victories;
      session.defeats += batch.totals.defeats;
      session.draws += batch.totals.draws;
      totals.interrupted += batch.totals.interrupted;
      totals.gold += batch.gold;
      totals.experience += batch.experience;
      totals.items += batch.loot.reduce((sum, { quantity }) => sum + quantity, BigInt(batch.equipmentGrants.length));
      totals.equipment += batch.equipmentGrants.length;
      resources = batch.resources;
      if (batch.endedAtMs !== null || closing) {
        elapsedMs += batch.endedAtMs ?? capMs;
        totals.deaths += batch.endReason === "death" ? 1 : 0;
        break;
      }
      if (batch.level > level) {
        // Nível fixo: a expedição seguinte recomeça no nível pedido, no mesmo instante e com os recursos atuais.
        elapsedMs += untilMs;
        levelUps += 1;
        break;
      }
      checkpoint = batch.checkpoint;
      atMs = untilMs;
    }
    sessions += 1;
    if (recorded.length !== session.victories + session.defeats + session.draws) {
      throw new Error(`Encontros perdidos na medição de ${definition.location.id}: ${recorded.length} registrados, `
        + `${session.victories + session.defeats + session.draws} no total do motor`);
    }
    totals.victories += session.victories;
    totals.defeats += session.defeats;
    totals.draws += session.draws;
    for (const { monsterId, outcome, durationMs } of recorded) {
      const tally = tallies.get(monsterId) ?? { victories: 0, defeats: 0, draws: 0, durations: [], totalMs: 0n };
      if (outcome === "victory") tally.victories += 1;
      else if (outcome === "defeat") tally.defeats += 1;
      else tally.draws += 1;
      tally.durations.push(durationMs);
      tally.totalMs += BigInt(durationMs);
      tallies.set(monsterId, tally);
    }
  }
  return { elapsedMs, sessions, levelUps, encountersByMonster: tallies, ...totals };
}

function monsterRows(definition: PveActivityDefinition, tallies: ReadonlyMap<string, MonsterTally>) {
  const { location } = definition;
  if (location.mode !== "solo") throw new RangeError("Relatório por localidade exige uma localidade solo.");
  const total = location.encounters.reduce((sum, { weight }) => sum + weight, 0);
  return location.encounters.map(({ monsterId, weight }) => {
    const tally = tallies.get(monsterId);
    const encounters = tally === undefined ? 0 : tally.victories + tally.defeats + tally.draws;
    const duration = tally === undefined ? undefined : summarizeDurations([...tally.durations], tally.totalMs);
    return {
      monsterId, weightBps: Math.round((weight * 10_000) / total), encounters,
      victories: tally?.victories ?? 0, defeats: tally?.defeats ?? 0, draws: tally?.draws ?? 0,
      victoryRate: encounters === 0 ? null : round((tally?.victories ?? 0) / encounters, 4),
      p50Ms: duration?.p50Ms ?? null, p90Ms: duration?.p90Ms ?? null, p95Ms: duration?.p95Ms ?? null,
      meanMs: duration?.meanMs == null ? null : Math.round(duration.meanMs),
    };
  });
}

/**
 * Relatório de uma localidade solo: por classe, perfil e nível, duração mediana dos encontros (geral e por
 * monstro), vitórias e derrotas, XP, ouro e itens por hora, horas até o nível seguinte e taxa de derrota.
 * Determinístico por semente; registra versões do motor, do conteúdo e das regras.
 */
export function simulateLocationReport(options: LocationReportOptions) {
  const target = options.target ?? findSimulationTarget();
  const definition = resolveSoloActivity(target, options.locationId);
  const classes = options.classes ?? classIds;
  const { inventory } = target;
  const rows = options.levels.flatMap((level) => options.profiles.flatMap((profile) => classes.map((classId) => {
    const build: BuildOptions = {
      profile, variant: options.variant, ...(target.inventory === undefined ? {} : { inventory: target.inventory }),
    };
    const measure = measureSoloLocation(classId, level, build, {
      definition, baseSeed: options.baseSeed, hours: options.hours,
      seedKey: `${target.id}:${classId}:${profile}:${options.variant}:${level}`,
    });
    const hours = measure.elapsedMs / hourMs;
    const encounters = measure.victories + measure.defeats + measure.draws;
    const durations = [...measure.encountersByMonster.values()].flatMap(({ durations: samples }) => samples);
    const experiencePerHour = perHour(measure.experience, hours);
    const toNext = Number(experienceToNextLevel(level, definition.rules.experienceCurve));
    return {
      classId, profile, level,
      hours: round(hours), sessions: measure.sessions, deaths: measure.deaths,
      encounters, victories: measure.victories, defeats: measure.defeats, draws: measure.draws,
      interrupted: measure.interrupted,
      defeatRate: encounters === 0 ? null : round((measure.defeats + measure.draws) / encounters, 4),
      victoriesPerHour: round(perHour(measure.victories, hours)),
      experiencePerHour: round(experiencePerHour),
      goldPerHour: round(perHour(measure.gold, hours)),
      itemsPerHour: round(perHour(measure.items, hours)),
      equipmentPerHour: round(perHour(measure.equipment, hours)),
      hoursPerLevel: experiencePerHour > 0 ? round(toNext / experiencePerHour) : null,
      levelUps: measure.levelUps,
      medianEncounterMs: summarizeDurations(durations, 0n).p50Ms,
      monsters: monsterRows(definition, measure.encountersByMonster),
    };
  })));
  return {
    configuration: {
      kind: "solo-location", seedDerivation, baseSeed: options.baseSeed, hours: options.hours,
      levels: options.levels, profiles: options.profiles, variant: options.variant, classes,
      target: target.id, location: definition.location.id, activityVersion: definition.rules.version,
      versions: definition.combatRules.versions, minWindowMs: stepMsFor(definition),
      equipment: inventory === undefined
        ? "equipped: inventory-0.1.0-experimental.3 (regra histórica, sem arma)"
        : {
          inventoryVersion: inventory.version,
          rule: "equipped: por slot, a peça elegível de maior nível mínimo (empate: autorada para a classe, mais específica, ordem do catálogo); "
            + "comum e sem aprimoramento; arma da própria classe define o weaponId",
          items: Object.fromEntries(options.levels.map((level) => [
            String(level), Object.fromEntries(classes.map((classId) => [classId, bestEquipment(inventory, classId, level).itemIds])),
          ])),
        },
      method: "personagem em nível fixo; nova expedição após cada morte; encontros por avanço em janelas com no máximo um término",
    },
    rows,
  };
}
