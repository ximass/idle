import {
  advancePveActivity, experienceForLevel, experienceToNextLevel, type PveActivityDefinition, startPveActivity,
} from "@medieval-rpg/game-engine";
import { type ClassId, classIds, type PveActivityBatch, type PveActivityCharacter } from "@medieval-rpg/game-types";
import {
  deriveActivitySeed, describePotions, noPotions, type PotionPolicy, potionStart, stackQuantity,
} from "./activity.js";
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
  /** Reserva de poções por expedição; o padrão é nenhuma, como até a M4.06. */
  readonly potions?: PotionPolicy;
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
  /** Expedições encerradas por falta de poções reservadas (`supplies`). */
  readonly suppliesEnds: number;
  readonly potionsUsed: bigint;
  readonly potionsDropped: bigint;
  readonly gold: bigint;
  readonly experience: bigint;
  readonly items: bigint;
  readonly equipment: number;
  /** Expedições reiniciadas porque o personagem subiu de nível. */
  readonly levelUps: number;
  readonly encountersByMonster: ReadonlyMap<string, MonsterTally>;
}

function minimumWindowFor({ rules }: PveActivityDefinition): number {
  return rules.continuousEncounters ? 1 : rules.searchMs;
}

/**
 * Mede uma expedição solo de um personagem em nível fixo: o personagem começa no nível pedido, com XP mínima
 * do nível e a build do perfil. Após uma morte ou ao subir de nível, a expedição seguinte começa no mesmo
 * instante, no nível pedido, com os recursos do motor (a recuperação após a morte conta como tempo). Assim, as
 * taxas por hora valem para o nível pedido. As reinicializações aparecem em `sessions`, `deaths` e `levelUps`.
 * Com reserva de poções, cada expedição encerrada por morte, falta de poções ou prazo recomeça com a reserva
 * cheia; o reinício por nível continua a mesma expedição e mantém o que sobrou da reserva.
 */
export function measureSoloLocation(
  classId: ClassId, level: number, build: BuildOptions,
  { definition, baseSeed, hours, seedKey, potions = noPotions }: {
    readonly definition: PveActivityDefinition; readonly baseSeed: string; readonly hours: number; readonly seedKey: string;
    readonly potions?: PotionPolicy;
  },
): SoloLocationMeasure {
  const totalMs = hours * hourMs;
  const stepMs = definition.rules.searchMs;
  const { continuousEncounters } = definition.rules;
  const minimumWindowMs = minimumWindowFor(definition);
  const { weaponId, allocated, modifiers, skillLoadout } = simulatedBuild(classId, level, build, definition.content);
  const startExperience = experienceForLevel(level, definition.rules.experienceCurve);
  const tallies = new Map<string, MonsterTally>();
  const totals = {
    victories: 0, defeats: 0, draws: 0, interrupted: 0, deaths: 0, suppliesEnds: 0, potionsUsed: 0n, potionsDropped: 0n,
    gold: 0n, experience: 0n, items: 0n, equipment: 0,
  };
  const potionId = definition.rules.potion.itemId;
  const fullReserve = potionStart(definition, potions);
  let remaining = potions.reserve;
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
    const reservation = { ...fullReserve, reserved: remaining === 0n ? [] : [{ itemId: potionId, quantity: remaining }] };
    let checkpoint = startPveActivity({ character, seed, ...reservation }, definition);
    const recorded: NonNullable<PveActivityBatch["encounters"]>[number][] = [];
    const session = { victories: 0, defeats: 0, draws: 0 };
    let atMs = 0;
    let windowMs = stepMs;
    let minGapMs = Number.POSITIVE_INFINITY;
    let lastEndMs: number | null = null;
    for (;;) {
      const untilMs = Math.min(atMs + windowMs, capMs);
      const closing = untilMs === capMs;
      const reserved = remaining === 0n ? [] : [{ itemId: potionId, quantity: remaining }];
      const batch = advancePveActivity(checkpoint, definition, { untilMs, closing, reserved, collectEncounters: true });
      const encounters = batch.encounters ?? [];
      // Mantém as janelas históricas e, no executor novo, reduz só ao atingir outro nível.
      if (encounters.length > 1 && (!continuousEncounters || batch.level > level) && windowMs > minimumWindowMs) {
        windowMs = Math.max(minimumWindowMs, Math.floor(windowMs / 2));
        minGapMs = Math.min(minGapMs, windowMs);
        continue;
      }
      recorded.push(...encounters);
      const used = stackQuantity(batch.consumed, potionId);
      remaining -= used;
      totals.potionsUsed += used;
      totals.potionsDropped += stackQuantity(batch.loot, potionId);
      if (continuousEncounters) {
        windowMs = stepMs;
      } else {
        for (const { startedAtMs, durationMs } of encounters) {
          const endMs = startedAtMs + durationMs;
          if (lastEndMs !== null) minGapMs = Math.min(minGapMs, endMs - lastEndMs);
          lastEndMs = endMs;
        }
        if (Number.isFinite(minGapMs)) windowMs = Math.max(minimumWindowMs, Math.floor(minGapMs * 0.9));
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
        totals.suppliesEnds += batch.endReason === "supplies" ? 1 : 0;
        remaining = potions.reserve;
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
      ...(options.potions === undefined ? {} : { potions: options.potions }),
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
      interrupted: measure.interrupted, suppliesEnds: measure.suppliesEnds,
      defeatRate: encounters === 0 ? null : round((measure.defeats + measure.draws) / encounters, 4),
      victoriesPerHour: round(perHour(measure.victories, hours)),
      experiencePerHour: round(experiencePerHour),
      goldPerHour: round(perHour(measure.gold, hours)),
      itemsPerHour: round(perHour(measure.items, hours)),
      equipmentPerHour: round(perHour(measure.equipment, hours)),
      potionsUsedPerHour: round(perHour(measure.potionsUsed, hours)),
      potionsDroppedPerHour: round(perHour(measure.potionsDropped, hours)),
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
      versions: definition.combatRules.versions, minWindowMs: minimumWindowFor(definition),
      potions: describePotions(definition, options.potions ?? noPotions),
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
      method: "personagem em nível fixo; nova expedição após cada morte; encontros registrados pelo motor a cada janela",
    },
    rows,
  };
}
