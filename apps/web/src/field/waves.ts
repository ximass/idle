/**
 * Ondas na cena e no HUD (D-346): só leitura do que o servidor confirmou. Nenhuma regra de combate:
 * quem surgiu, chegou, engajou ou caiu vem de `encounter.waves` e dos eventos.
 */
import type { EncounterScene, ReplayCombatant, ReplayEvent } from "@medieval-rpg/contracts";
import type { Presence } from "./encounter";

export type EncounterWaves = NonNullable<EncounterScene["waves"]>;

/** Sem `engageAtMs`, o engajamento ainda é desconhecido: o inimigo espera, não entra ao chegar. */
export function wavePresence(waves: EncounterWaves): ReadonlyMap<string, Presence> {
  return new Map(waves.presence.map(({ combatantId, spawnAtMs, arriveAtMs, engageAtMs }) =>
    [combatantId, { spawnAtMs, arriveAtMs, engageAtMs: engageAtMs ?? Infinity }]));
}

export interface WaveStatus {
  /** Onda mais recente já surgida, a partir de 1; 0 antes da primeira. */
  readonly wave: number;
  readonly total: number;
  /** Inimigos surgidos e de pé, em ordem de surgimento. */
  readonly onField: readonly string[];
  readonly fallen: readonly string[];
}

export function waveStatus(waves: EncounterWaves, events: readonly ReplayEvent[], atMs: number): WaveStatus {
  const down = new Set<string>();
  for (const event of events) {
    if (event.atMs > atMs) break;
    if (event.kind === "knockout") down.add(event.combatantId);
  }
  const spawned = waves.presence.filter(({ spawnAtMs }) => spawnAtMs <= atMs);
  return {
    wave: spawned.reduce((latest, { wave }) => Math.max(latest, wave + 1), 0),
    total: waves.total,
    onField: spawned.filter(({ combatantId }) => !down.has(combatantId)).map(({ combatantId }) => combatantId),
    fallen: spawned.filter(({ combatantId }) => down.has(combatantId)).map(({ combatantId }) => combatantId),
  };
}

export type CastChange =
  | { readonly kind: "rebuild" }
  | { readonly kind: "update"; readonly added: readonly ReplayCombatant[] };

/**
 * No mesmo encontro a lista de combatentes só cresce: quem já está em cena continua como está e só os novos
 * são criados. Se alguém sumiu da lista, é outra cena e tudo é refeito. `released` são os caídos já liberados.
 */
export function castChange(staged: Iterable<string>, released: ReadonlySet<string>,
  combatants: readonly ReplayCombatant[]): CastChange {
  const listed = new Set(combatants.map(({ id }) => id));
  const known = new Set(released);
  for (const id of staged) known.add(id);
  for (const id of known) if (!listed.has(id)) return { kind: "rebuild" };
  return { kind: "update", added: combatants.filter(({ id }) => !known.has(id)) };
}

/** Caminhada mínima de quem é descoberto com o surgimento já passado. */
const lateWalkMs = 600;

/**
 * O cursor pode ter passado um pouco do surgimento quando o inimigo aparece na resposta. Ele ainda entra pelo
 * ponto de surgimento, só que a partir de agora: nada de aparecer no meio do campo.
 */
export function enterFrom(presence: Presence, seenAtMs: number): Presence {
  if (seenAtMs <= presence.spawnAtMs) return presence;
  const enterAtMs = Math.max(presence.spawnAtMs, Math.min(seenAtMs, presence.arriveAtMs - lateWalkMs));
  return { ...presence, enterAtMs };
}

export interface LabelBox { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
export interface NameCandidate {
  readonly id: string;
  readonly engaged: boolean;
  /** Distância até o herói. */
  readonly distance: number;
  readonly name: LabelBox;
  readonly body: LabelBox;
  /** Lado oposto ao herói: para onde o nome pode escorregar quando não cabe centrado. */
  readonly away: 1 | -1;
  /** Chefe: o nome vem antes dos demais e aparece mesmo sobre um corpo. */
  readonly boss?: boolean;
}

/** Quanto o nome pode sair do centro sem deixar de parecer do seu dono. */
const nameShifts = [0, 16, 32];

const overlaps = (a: LabelBox, b: LabelBox) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Faixa visível, fora do HUD: um nome cortado por ela não é mostrado. */
export interface NameArea { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number }

/**
 * Quanto o nome precisa andar para dentro da faixa; `null` quando nem assim cabe ou quando o dono está fora dela.
 */
export function fitName(name: LabelBox, area: NameArea): number | null {
  const center = name.x + name.width / 2;
  if (center < area.left || center > area.right || name.y < area.top || name.y + name.height > area.bottom) return null;
  return Math.max(area.left - name.x, 0) + Math.min(area.right - (name.x + name.width), 0);
}

/**
 * Nomes só onde cabem: primeiro o de quem ataca, depois os mais próximos. Devolve o deslocamento horizontal de cada
 * nome exibido.
 */
export function chooseNames(candidates: readonly NameCandidate[], blocked: readonly LabelBox[] = [],
  area?: NameArea): ReadonlyMap<string, number> {
  const ranked = [...candidates].sort((a, b) =>
    Number(b.boss ?? false) - Number(a.boss ?? false) || Number(b.engaged) - Number(a.engaged) || a.distance - b.distance
      || a.id.localeCompare(b.id));
  const placed: LabelBox[] = [...blocked];
  const shown = new Map<string, number>();
  for (const candidate of ranked) {
    const inward = area ? fitName(candidate.name, area) : 0;
    if (inward === null) continue;
    // O chefe nunca fica sem nome: passa por cima do que estiver junto dele.
    if (candidate.boss) {
      placed.push({ ...candidate.name, x: candidate.name.x + inward });
      shown.set(candidate.id, inward);
      continue;
    }
    for (const shift of nameShifts) {
      // Junto à borda, o desvio parte da posição que já cabe e segue para dentro.
      const dx = inward + shift * (inward ? Math.sign(inward) : candidate.away);
      const box = { ...candidate.name, x: candidate.name.x + dx };
      if (placed.some(other => overlaps(box, other))) continue;
      if (candidates.some(other => other.id !== candidate.id && overlaps(box, other.body))) continue;
      placed.push(box);
      shown.set(candidate.id, dx);
      break;
    }
  }
  return shown;
}
