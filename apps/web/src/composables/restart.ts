import type { Activity, TrioFormation } from "@medieval-rpg/contracts";
import { computed, ref } from "vue";
import { useRouter } from "vue-router";
import { battlefieldHash, dungeonRoute, isProfessionActivity, savedFormation } from "../activity";
import { describeError } from "../api/client";
import { itemPresentation } from "../content/labels";
import { createIntentKeys } from "../equipment";
import {
  chooseSoloLocation, type LimitedConfig, limitConfig, readDungeonSupplies, readRemembered, suggestedReserve, suggestsReserve,
  writeRemembered,
} from "../restart";
import { resolvePace } from "../pace";
import { type RenewalOutcome, type RenewalPlan, useActivitiesStore } from "../stores/activities";
import { useInventoryStore } from "../stores/inventory";
import { useRosterStore } from "../stores/roster";
import { useSessionStore } from "../stores/session";

/**
 * Reinício rápido de heróis livres, compartilhado pelo HUD, pelo palco, pelo relatório de retorno e pelo diálogo de
 * renovação. Sempre manual (D-288): nada reinicia sem um clique. O servidor segue como autoridade sobre elegibilidade,
 * estoque e limites; aqui só se escolhe o que enviar. Dungeon só em trio (D-290), com a última reserva de poções usada
 * nessa dungeon; expedição solo usa a última configuração lembrada do herói. Ambas limitadas ao estoque atual.
 */
export type RestartKind = "trio" | "solo" | "profession" | "none";

export interface RestartResult {
  readonly characterId: string;
  readonly ok: boolean;
  readonly message: string | null;
  readonly note: string | null;
}

export interface RestartRun {
  readonly kind: "trio" | "solo";
  readonly results: RestartResult[];
  /** Atividade do trio iniciada; ausente nas expedições solo. */
  readonly trio?: Activity;
}

interface TrioPlan {
  readonly locationId: string;
  readonly formation: TrioFormation;
  readonly activityId: string;
  readonly members: readonly string[];
}

// Estado compartilhado: o mesmo herói não pode ser reiniciado duas vezes ao mesmo tempo, de onde quer que o clique venha.
const pending = ref(new Set<string>());
const intents = createIntentKeys();

function mark(ids: readonly string[], busy: boolean): void {
  const next = new Set(pending.value);
  for (const id of ids) {
    if (busy) next.add(id);
    else next.delete(id);
  }
  pending.value = next;
}

function shortfallNote(shortfalls: LimitedConfig["shortfalls"]): string | null {
  if (shortfalls.length === 0) return null;
  const parts = shortfalls.map(({ itemId, wanted, given }) => given === 0n
    ? `sem ${itemPresentation(itemId).name} em estoque`
    : `${itemPresentation(itemId).name}: ${given} de ${wanted}`);
  return `Reserva reduzida pelo estoque (${parts.join("; ")}).`;
}

/** Trecho que descreve a reserva que o reinício enviará, usado nas dicas do cartão e do diálogo de renovação. */
export function reservedText(reserved: LimitedConfig["reserved"]): string {
  if (reserved.length === 0) return "sem poções reservadas";
  return `reservando ${reserved.map(({ itemId, quantity }) => `${quantity} × ${itemPresentation(itemId).name}`).join(", ")}`;
}

export function useRestart() {
  const activities = useActivitiesStore();
  const roster = useRosterStore();
  const inventory = useInventoryStore();
  const session = useSessionStore();

  function lastOf(characterId: string): Activity | undefined {
    return activities.byCharacter.get(characterId);
  }

  function isFree(characterId: string): boolean {
    const last = lastOf(characterId);
    return last === undefined || last.finishedAt !== null;
  }

  /** Último trio de dungeon dos três integrantes, todos livres: só a dungeon aceita trio (D-290). */
  function trioPlan(characterId: string): TrioPlan | null {
    const last = lastOf(characterId);
    if (last?.party === undefined || last.finishedAt === null || last.locationId === null) return null;
    if (activities.locations?.find(({ id }) => id === last.locationId)?.mode !== "trio") return null;
    const formation = savedFormation(last.party);
    if (formation === undefined) return null;
    const members = last.party.map(({ characterId: id }) => id);
    const intact = members.every((id) => roster.find(id) !== undefined && isFree(id) && lastOf(id)?.id === last.id);
    return intact ? { locationId: last.locationId, formation, activityId: last.id, members } : null;
  }

  /** O que "Reiniciar" faz para o herói livre: trio, expedição solo, abrir Profissões ou abrir o palco com o formulário. */
  function kindOf(characterId: string): RestartKind {
    if (trioPlan(characterId) !== null) return "trio";
    const last = lastOf(characterId);
    if (last === undefined) return "none";
    return isProfessionActivity(last) ? "profession" : "solo";
  }

  /** Heróis livres cuja última atividade não foi coleta ou fabricação: a profissão se reinicia pelas Profissões. */
  const restartable = computed(() => (roster.characters ?? [])
    .filter(({ id }) => isFree(id) && !isProfessionActivity(lastOf(id))).map(({ id }) => id));
  const professionIdle = computed(() => (roster.characters ?? [])
    .filter(({ id }) => isFree(id) && isProfessionActivity(lastOf(id))).map(({ id }) => id));

  function stock(itemId: string): bigint {
    return BigInt(inventory.inventory?.stacks.find((stack) => stack.itemId === itemId)?.quantity ?? "0");
  }

  /** Reserva lembrada da dungeon, limitada ao estoque atual; vazia quando nada foi lembrado. */
  function dungeonSupplies(locationId: string): LimitedConfig {
    const location = activities.locations?.find(({ id }) => id === locationId);
    if (location === undefined) return { reserved: [], potionThresholdPercent: undefined, shortfalls: [] };
    return limitConfig(readDungeonSupplies(session.account?.id, locationId), location, stock);
  }

  /** Local, configuração lembrada e reserva limitada ao estoque atual para a expedição solo do herói. */
  function resolveSolo(characterId: string, available: (itemId: string) => bigint = stock) {
    const character = roster.find(characterId);
    if (character === undefined) return "Personagem indisponível.";
    const remembered = readRemembered(session.account?.id, characterId);
    const previous = lastOf(characterId);
    const previousSolo = previous !== undefined && previous.party === undefined && !isProfessionActivity(previous)
      ? previous.locationId : null;
    const location = chooseSoloLocation(activities.locations ?? [], character.level, [remembered?.locationId, previousSolo]);
    if (location === null) return "Nenhuma localidade solo liberada para este personagem.";
    const config = remembered?.locationId === location.id ? remembered : null;
    // Sem escolha guardada, o reinício leva a mesma sugestão do formulário (D-348).
    const suggest = suggestsReserve(remembered);
    const supplies = suggest
      ? { reserved: suggestedReserve(location, available), potionThresholdPercent: config?.potionThresholdPercent ?? null }
      : config;
    // O reinício repete o ritmo preferido; sem reenviar, o servidor voltaria ao Normal (D-350).
    const preferred = remembered?.pace ?? previous?.pace;
    const pace = resolvePace(location, character.level, preferred);
    return { location, config, suggest, preferred, pace, limited: limitConfig(supplies, location, available) };
  }

  function previewOf(resolved: Exclude<ReturnType<typeof resolveSolo>, string>) {
    return {
      locationId: resolved.location.id, reserved: resolved.limited.reserved, pace: resolved.pace.pace, paceNote: resolved.pace.note,
    };
  }

  /** Prévia do que o reinício solo enviaria: local, ritmo e reservas já limitadas ao estoque; nula quando nada serve. */
  function soloPreview(characterId: string) {
    const resolved = resolveSolo(characterId);
    return typeof resolved === "string" ? null : previewOf(resolved);
  }

  /** Prévia do reinício coletivo solo: cada herói vê o estoque já descontado das reservas dos anteriores. */
  function soloPreviews(ids: readonly string[]): Map<string, ReturnType<typeof soloPreview>> {
    const used = new Map<string, bigint>();
    return new Map(ids.map((characterId) => {
      const resolved = resolveSolo(characterId, (itemId) => stock(itemId) - (used.get(itemId) ?? 0n));
      if (typeof resolved === "string") return [characterId, null];
      for (const { itemId, quantity } of resolved.limited.reserved) used.set(itemId, (used.get(itemId) ?? 0n) + BigInt(quantity));
      return [characterId, previewOf(resolved)];
    }));
  }

  /** Expedição solo com a última configuração lembrada, limitada ao estoque atual. */
  function soloPlan(characterId: string): RenewalPlan | string {
    const resolved = resolveSolo(characterId);
    if (typeof resolved === "string") return resolved;
    const { location, config, suggest, preferred, pace, limited } = resolved;
    const accountId = session.account?.id;
    const intent = JSON.stringify([characterId, location.id, limited.reserved, limited.potionThresholdPercent, pace.pace]);
    const notes = [shortfallNote(limited.shortfalls), pace.note].filter((note) => note !== null);
    return {
      locationId: location.id,
      reserved: limited.reserved,
      potionThresholdPercent: limited.potionThresholdPercent,
      pace: pace.pace,
      key: intents.get(intent),
      note: notes.length ? notes.join(" ") : null,
      onStarted: () => {
        intents.settle(intent);
        // A preferência lembrada não encolhe porque o estoque estava curto hoje.
        writeRemembered(accountId, characterId, {
          locationId: location.id,
          reserved: config?.reserved ?? [],
          potionThresholdPercent: config?.potionThresholdPercent ?? null,
          // A queda para o Normal não apaga a preferência.
          ...(preferred ? { pace: preferred } : {}),
          // Aceitar a sugestão num clique não a transforma em escolha.
          ...(suggest ? { suggestReserve: true as const } : {}),
        });
      },
    };
  }

  async function prepare(): Promise<void> {
    await activities.loadLocations();
    if (inventory.inventory === null) await inventory.load();
  }

  async function startTrio(plan: TrioPlan): Promise<RestartRun> {
    const { reserved, potionThresholdPercent, shortfalls } = dungeonSupplies(plan.locationId);
    // A chave acompanha o corpo enviado; o reinício não regrava a preferência, que não encolhe por falta de estoque.
    const intent = JSON.stringify([plan.locationId, plan.formation, plan.activityId, reserved, potionThresholdPercent]);
    const started = await activities.startTrio(plan.formation, plan.locationId, reserved, intents.get(intent), potionThresholdPercent);
    intents.settle(intent);
    const note = shortfallNote(shortfalls);
    return {
      kind: "trio",
      trio: started,
      results: plan.members.map((characterId) => ({ characterId, ok: true, message: null, note })),
    };
  }

  function failed(ids: readonly string[], error: unknown): RestartResult[] {
    const message = describeError(error);
    return ids.map((characterId) => ({ characterId, ok: false, message, note: null }));
  }

  function fromOutcomes(outcomes: readonly RenewalOutcome[]): RestartResult[] {
    return outcomes.map(({ characterId, ok, message, note }) => ({ characterId, ok, message, note }));
  }

  /**
   * Reinicia um herói livre. Trio: os três integrantes voltam à dungeon. Solo: expedição com a configuração lembrada.
   * `null` quando o herói já está em reinício, não está livre ou a última atividade foi uma profissão (ver `restartAndGo`).
   */
  async function restartHero(characterId: string): Promise<RestartRun | null> {
    if (pending.value.has(characterId) || !isFree(characterId)) return null;
    mark([characterId], true);
    try {
      try {
        await prepare();
      } catch (error) {
        return { kind: "solo", results: failed([characterId], error) };
      }
      const trio = trioPlan(characterId);
      if (trio !== null) {
        mark(trio.members, true);
        try {
          return await startTrio(trio);
        } catch (error) {
          return { kind: "trio", results: failed(trio.members, error) };
        } finally {
          mark(trio.members.filter((id) => id !== characterId), false);
        }
      }
      const last = lastOf(characterId);
      if (last === undefined || isProfessionActivity(last)) return null;
      return { kind: "solo", results: fromOutcomes(await activities.renew([characterId], soloPlan)) };
    } finally {
      mark([characterId], false);
    }
  }

  /** Reinício coletivo dos heróis livres informados: um trio guardado volta junto; senão cada um segue solo (D-216). */
  async function restartMany(ids: readonly string[]): Promise<RestartRun> {
    const target = ids.filter((id) => !pending.value.has(id) && isFree(id));
    if (target.length === 0) return { kind: "solo", results: [] };
    mark(target, true);
    try {
      try {
        await prepare();
      } catch (error) {
        return { kind: "solo", results: failed(target, error) };
      }
      const trio = target.length === 3 ? trioPlan(target[0] ?? "") : null;
      if (trio !== null && target.every((id) => trio.members.includes(id))) {
        try {
          return await startTrio(trio);
        } catch (error) {
          return { kind: "trio", results: failed(trio.members, error) };
        }
      }
      return { kind: "solo", results: fromOutcomes(await activities.renew(target, soloPlan)) };
    } finally {
      mark(target, false);
    }
  }

  const router = useRouter();

  /**
   * Ação "Reiniciar" de um herói livre, com a navegação: trio volta à dungeon, solo abre o palco do herói, profissão
   * abre Profissões com o personagem e "sem atividade anterior" abre o palco com o formulário de início.
   */
  async function restartAndGo(characterId: string): Promise<{ kind: RestartKind; ok: boolean; message: string | null; note: string | null }> {
    const kind = kindOf(characterId);
    if (kind === "profession") {
      await router.push({ name: "professions", query: { personagem: characterId } });
      return { kind, ok: true, message: null, note: null };
    }
    if (kind === "none") {
      await router.push({ name: "expedition", params: { id: characterId } });
      return { kind, ok: true, message: null, note: null };
    }
    const run = await restartHero(characterId);
    if (run === null) return { kind, ok: false, message: null, note: null };
    const failure = run.results.find(({ ok }) => !ok);
    if (failure !== undefined) return { kind: run.kind, ok: false, message: failure.message ?? "Não foi possível reiniciar.", note: null };
    const note = run.results.map((result) => result.note).find((text) => text !== null) ?? null;
    if (run.trio !== undefined) await router.push(dungeonRoute(run.trio.id, battlefieldHash));
    else await router.push({ name: "expedition", params: { id: characterId }, hash: battlefieldHash });
    return { kind: run.kind, ok: true, message: null, note };
  }

  return {
    pending, isFree, kindOf, restartable, professionIdle, restartHero, restartMany, restartAndGo, soloPreview, soloPreviews,
    trioPlan, dungeonSupplies,
  };
}
