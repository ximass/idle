/**
 * Mapas por localidade. Cada um vive num pedaço próprio do pacote: os dados e as imagens só são baixados quando a
 * localidade aparece na tela.
 */
import { shallowRef, watch, type ShallowRef } from "vue";
import type { FieldMap } from "./field-map";

const loaders: Readonly<Record<string, (() => Promise<FieldMap>) | undefined>> = {
  "green-fields": () => import("./maps/green-fields").then(module => module.greenFieldsMap),
  "eldoria-outskirts": () => import("./maps/eldoria-outskirts").then(module => module.eldoriaOutskirtsMap),
  "whispering-thicket": () => import("./maps/whispering-thicket").then(module => module.whisperingThicketMap),
  "mist-hollow": () => import("./maps/mist-hollow").then(module => module.mistHollowMap),
  "hollow-oak-clearing": () => import("./maps/hollow-oak-clearing").then(module => module.hollowOakClearingMap),
  "fang-den": () => import("./maps/fang-den").then(module => module.fangDenMap),
};

const loaded = new Map<string, FieldMap>();

export function hasFieldMap(locationId: string | null | undefined): locationId is string {
  return !!locationId && Object.hasOwn(loaders, locationId);
}

export async function loadFieldMap(locationId: string | null | undefined): Promise<FieldMap | undefined> {
  if (!hasFieldMap(locationId)) return undefined;
  const map = loaded.get(locationId) ?? await loaders[locationId]?.();
  if (map) loaded.set(locationId, map);
  return map;
}

export interface FieldMapState {
  /** O mapa pedido, quando já carregado. */
  readonly map: ShallowRef<FieldMap | undefined>;
  /** Há mapa para o local e ele ainda não chegou: não mostrar outro cenário no lugar. */
  readonly pending: ShallowRef<boolean>;
}

/** Acompanha a localidade pedida. Se o pedaço não puder ser baixado, a tela volta ao campo fixo. */
export function useFieldMap(locationId: () => string | null | undefined): FieldMapState {
  const map = shallowRef<FieldMap | undefined>();
  const pending = shallowRef(false);
  watch(locationId, async (next) => {
    const known = hasFieldMap(next) ? loaded.get(next) : undefined;
    map.value = known;
    pending.value = hasFieldMap(next) && !known;
    if (!pending.value) return;
    const result = await loadFieldMap(next).catch(() => undefined);
    if (locationId() !== next) return;
    map.value = result;
    pending.value = false;
  }, { immediate: true });
  return { map, pending };
}
