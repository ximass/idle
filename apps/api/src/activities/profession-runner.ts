import { offlineActivityLimitMs } from "@medieval-rpg/contracts";
import {
  classGearProfessionsContent, currentInventoryContent, experimentalInventoryCatalogs, npcProfessionsContent, professionsContent,
  regionTwoProfessionsContent,
} from "@medieval-rpg/game-content";
import { advanceCraftingActivity, advanceGatheringActivity, gatheringStopAtMs, validateProfessionContent } from "@medieval-rpg/game-engine";
import { PROFESSION_ACTIVITY_SCHEMA_VERSION, type ProfessionContent, professionIds } from "@medieval-rpg/game-types";
import { z } from "zod";
import type { ProfessionActivityDescription, ProfessionActivityRunner } from "./activity-runner.js";

/** O que a validação confere do catálogo usado nas concessões; injetável para provar a recusa em testes. */
type CurrentCatalog = Pick<typeof currentInventoryContent, "stackIds" | "equipment">;

/** Versão do conjunto de regras de coleta e fabricação executado pelo motor de profissões. */
const professionEngineVersion = "professions-engine-0.1.0-experimental.1";

const professionId = z.enum(professionIds);
const position = z.looseObject({ processedMs: z.int().nonnegative() });
const gatheringCheckpoint = z.looseObject({
  seed: z.string(),
  nodeId: z.string(),
  completedCycles: z.int().nonnegative(),
  character: z.looseObject({ professionId }),
});
const queue = z.array(z.looseObject({ recipeId: z.string(), quantity: z.int().positive() })).min(1);
const craftingCheckpoint = z.looseObject({
  queue,
  position: z.looseObject({ entryIndex: z.int().nonnegative(), unitIndex: z.int().nonnegative() }),
});

/**
 * Valida o conteúdo contra o catálogo de inventário que ele declara e confere as premissas da API: o prazo da
 * atividade é o das demais atividades solo (`activities_fixed_duration`) e as concessões, sempre feitas com o
 * catálogo atual (`applyAssetChanges`), aceitam todos os itens do catálogo do conteúdo e todo equipamento que as
 * receitas produzem. Roda quando os executores são criados, no boot.
 */
function validateContent(content: ProfessionContent, currentCatalog: CurrentCatalog): void {
  const catalog = experimentalInventoryCatalogs.find(({ version }) => version === content.inventoryVersion);
  if (catalog === undefined) throw new Error(`Catálogo de inventário ausente: ${content.inventoryVersion}.`);
  validateProfessionContent(content, catalog);
  if (content.rules.activityLimitMs !== offlineActivityLimitMs) throw new Error("O prazo das profissões difere do prazo das atividades.");
  const current = new Set(currentCatalog.stackIds);
  if (!catalog.stackIds.every((itemId) => current.has(itemId))) throw new Error("O catálogo atual não contém os itens das profissões.");
  const currentEquipment = new Set(currentCatalog.equipment.map(({ id }) => id));
  for (const { product } of content.recipes) {
    if (product.kind === "equipment" && !currentEquipment.has(product.definitionId)) {
      throw new Error(`O catálogo atual não contém o equipamento produzido: ${product.definitionId}.`);
    }
  }
}

/**
 * O ID identifica o executor pelas versões do conteúdo e do motor: mudar qualquer uma exige um novo executor, e os
 * anteriores continuam registrados para liquidar as atividades já iniciadas (a liquidação confere as três versões).
 */
function base(content: ProfessionContent, profession: "gathering" | "crafting") {
  return {
    id: `${profession}:${content.version}:${professionEngineVersion}`,
    versions: { engineVersion: professionEngineVersion, contentVersion: content.version, schemaVersion: PROFESSION_ACTIVITY_SCHEMA_VERSION },
    mode: "profession" as const,
    profession,
    content,
  };
}

function checkPosition(checkpoint: unknown, fromMs: number): z.infer<typeof position> {
  const saved = position.parse(checkpoint);
  if (saved.processedMs !== fromMs) throw new Error("Checkpoint fora da posição liquidada.");
  return saved;
}

function createGatheringRunner(content: ProfessionContent): ProfessionActivityRunner {
  return {
    ...base(content, "gathering"),
    describe(checkpoint): ProfessionActivityDescription {
      const { nodeId, completedCycles, character } = gatheringCheckpoint.parse(checkpoint);
      const node = content.gatheringNodes.find(({ id }) => id === nodeId);
      if (node === undefined) throw new Error("Nó fora do conteúdo.");
      return { kind: "gathering", nodeId, professionId: character.professionId, completedCycles, cycleMs: node.cycleMs };
    },
    // Um ciclo iniciado nunca é interrompido: a parada espera a fronteira do ciclo (ou o prazo de 12 h).
    stopAtMs: (checkpoint, requestedMs) => gatheringStopAtMs(checkpoint, content, requestedMs),
    advance({ checkpoint, seed, fromMs, toMs, closing }) {
      const saved = gatheringCheckpoint.parse(checkpoint);
      checkPosition(checkpoint, fromMs);
      if (saved.seed !== seed) throw new Error("Checkpoint fora da posição liquidada.");
      const batch = advanceGatheringActivity(checkpoint, content, { untilMs: toMs, closing });
      return {
        checkpoint: batch.checkpoint, gold: 0n, loot: batch.produced, equipmentGrants: [], consumed: [],
        ...(batch.endedAtMs === null ? {} : { endedAtMs: batch.endedAtMs }),
        // Encerrar a pedido é uma parada, sempre numa fronteira de ciclo; o prazo de 12 h é o limite de tempo da atividade.
        ...(batch.endReason === "deadline" ? { endReason: "time-limit" as const } : {}),
        profession: {
          kind: "gathering",
          cycles: batch.cycles,
          completed: [],
          progress: batch.experience > 0n
            ? [{ professionId: saved.character.professionId, experience: batch.experience, levelBefore: batch.levelBefore, level: batch.level }]
            : [],
          goldConsumed: 0n,
          reserved: { stacks: [], gold: 0n },
        },
      };
    },
  };
}

function createCraftingRunner(content: ProfessionContent): ProfessionActivityRunner {
  return {
    ...base(content, "crafting"),
    describe(checkpoint): ProfessionActivityDescription {
      const saved = craftingCheckpoint.parse(checkpoint);
      const entries = saved.queue.map(({ recipeId, quantity }) => ({ recipeId, quantity }));
      const units = entries.reduce((sum, { quantity }) => sum + quantity, 0);
      const completedUnits = entries.slice(0, saved.position.entryIndex).reduce((sum, { quantity }) => sum + quantity, 0)
        + (saved.position.entryIndex < entries.length ? saved.position.unitIndex : 0);
      const durationMs = entries.reduce((sum, { recipeId, quantity }) => {
        const recipe = content.recipes.find(({ id }) => id === recipeId);
        if (recipe === undefined) throw new Error("Receita fora do conteúdo.");
        return sum + quantity * recipe.durationMs;
      }, 0);
      return { kind: "crafting", queue: entries, units, completedUnits, durationMs };
    },
    advance({ checkpoint, fromMs, toMs, closing }) {
      checkPosition(checkpoint, fromMs);
      const batch = advanceCraftingActivity(checkpoint, content, { untilMs: toMs, closing });
      return {
        checkpoint: batch.checkpoint, gold: 0n, loot: batch.produced,
        equipmentGrants: batch.producedEquipment.map(({ definitionId }) => definitionId),
        equipmentDrops: batch.producedEquipment, consumed: batch.consumed.stacks,
        ...(batch.endedAtMs === null ? {} : { endedAtMs: batch.endedAtMs }),
        ...(batch.endReason === "completed" ? { endReason: "completed" as const } : {}),
        profession: {
          kind: "crafting",
          units: batch.units,
          completed: batch.completed.map(({ recipeId, units }) => ({ recipeId, units })),
          progress: batch.progress.filter(({ experience }) => experience > 0n),
          goldConsumed: batch.consumed.gold,
          reserved: { stacks: [...batch.reserved.stacks], gold: batch.reserved.gold },
        },
      };
    },
  };
}

/** Executores de coleta e fabricação de uma versão do conteúdo; validam o conteúdo ao serem criados. */
export function createProfessionRunners(content: ProfessionContent, currentCatalog: CurrentCatalog = currentInventoryContent) {
  validateContent(content, currentCatalog);
  return { gathering: createGatheringRunner(content), crafting: createCraftingRunner(content) };
}

/** M4.01: primeira versão experimental de coleta e fabricação. */
export const { gathering: gatheringRunner, crafting: craftingRunner } = createProfessionRunners(professionsContent);

/** M4.06: receitas das armas de classe com fragmentos; inicia as novas atividades de profissão. */
export const { gathering: classGearGatheringRunner, crafting: classGearCraftingRunner } = createProfessionRunners(classGearProfessionsContent);

/**
 * M4.02: receitas de NPC (origem `npc`) e catálogo de inventário `.7`; inicia as novas atividades de profissão. Os
 * executores anteriores continuam registrados para liquidar e reproduzir as atividades já iniciadas.
 */
export const { gathering: npcGatheringRunner, crafting: npcCraftingRunner } = createProfessionRunners(npcProfessionsContent);

/**
 * M4.06.d: nós de coleta e receitas da região 2 (professions `.4`, inventário `.8`); inicia as novas atividades de
 * profissão. Os executores anteriores continuam registrados para liquidar e reproduzir as atividades já iniciadas.
 */
export const { gathering: regionTwoGatheringRunner, crafting: regionTwoCraftingRunner } = createProfessionRunners(regionTwoProfessionsContent);
