import { expect, test } from "vitest";
import {
  currentInventoryContent, eldoriaLocations, fangDenClassGear, greenFieldsGear, regionTwoProfessionsContent, worldCatalog, worldContent,
} from "../packages/game-content/src/index.js";
import type { ActivityDrop, DungeonDefinition, LocationDefinition } from "../packages/game-types/src/index.js";

// Caminhos dinâmicos: o typecheck da raiz não segue os imports sem extensão do app web.
const labelsPath = "../apps/web/src/content/labels.ts";
const professionsPath = "../apps/web/src/content/professions.ts";
const mapPath = "../apps/web/src/content/world-map.ts";

interface LabelsModule {
  readonly locationPresentation: Readonly<Record<string, { readonly summary: string }>>;
  readonly monsterNames: Readonly<Record<string, string>>;
  hasItemPresentation(id: string): boolean;
  itemPresentation(id: string): { readonly kind: string };
}
interface ProfessionsModule {
  hasNodeName(id: string): boolean;
  hasRecipeName(id: string): boolean;
}
interface MapModule {
  readonly mapSize: { readonly width: number; readonly height: number };
  readonly mapPlaces: Readonly<Record<string, { readonly x: number; readonly y: number }>>;
  readonly terrain: readonly { readonly x: number; readonly y: number; readonly w: number; readonly h: number }[];
}

// A importação dinâmica devolve `any`, e a atribuição à interface local documenta o que o teste usa.
const labels: LabelsModule = await import(labelsPath);
const professions: ProfessionsModule = await import(professionsPath);
const map: MapModule = await import(mapPath);

const publishedLocations: readonly (LocationDefinition | DungeonDefinition)[] = [greenFieldsGear, fangDenClassGear, ...eldoriaLocations];
const dropItemId = (drop: ActivityDrop): string => (drop.kind === "stack" ? drop.itemId : drop.definitionId);
const dropItemIds = (location: LocationDefinition | DungeonDefinition): string[] => {
  const encounters = "encounters" in location ? location.encounters : [...location.stages, location.boss];
  return encounters.flatMap(({ drops }) => drops.map(dropItemId));
};

test("a interface tem rótulo para toda localidade, monstro e item do conteúdo vigente", () => {
  for (const { id } of publishedLocations) {
    expect(labels.locationPresentation[id], `localidade ${id}`).toBeDefined();
    expect(labels.locationPresentation[id]?.summary, `resumo de ${id}`).not.toBe("");
  }
  for (const region of worldCatalog.regions) {
    for (const id of region.locationIds) expect(labels.locationPresentation[id], `localidade ${id}`).toBeDefined();
  }
  for (const { id } of worldContent.monsters) expect(labels.monsterNames[id], `monstro ${id}`).toBeDefined();
  for (const { monsterId } of worldCatalog.taxonomy) expect(labels.monsterNames[monsterId], `monstro ${monsterId}`).toBeDefined();

  for (const { id } of currentInventoryContent.equipment) {
    expect(labels.hasItemPresentation(id), `equipamento ${id}`).toBe(true);
    expect(labels.itemPresentation(id).kind, id).toBe("equipment");
  }
  for (const id of currentInventoryContent.stackIds) expect(labels.hasItemPresentation(id), `item ${id}`).toBe(true);
  for (const location of publishedLocations) {
    for (const id of dropItemIds(location)) expect(labels.hasItemPresentation(id), `drop ${id} de ${location.id}`).toBe(true);
  }
});

test("a interface tem nome para todo nó de coleta e receita do conteúdo vigente", () => {
  for (const { id } of regionTwoProfessionsContent.gatheringNodes) expect(professions.hasNodeName(id), `nó ${id}`).toBe(true);
  for (const { id } of regionTwoProfessionsContent.recipes) expect(professions.hasRecipeName(id), `receita ${id}`).toBe(true);
});

test("o mapa dá posição a toda localidade publicada, dentro dos limites e sem marcadores sobrepostos", () => {
  for (const { id } of publishedLocations) expect(map.mapPlaces[id], `posição de ${id}`).toBeDefined();
  expect(Object.keys(map.mapPlaces).toSorted()).toEqual(publishedLocations.map(({ id }) => id).toSorted());

  // Pegada conservadora de um marcador em px: rótulo de até 8,5 rem (136 px), que pode quebrar o nome em duas linhas. Larguras de conteúdo
  // de referência: 288 e 358 px (celulares de 320 e 390 px), 448 a 480 px (tablet) e 768 px (desktop).
  const footprint = { halfWidth: 68, above: 22, below: 80 };
  for (const [width, height] of [[288, 461], [358, 573], [448, 448], [480, 480], [768, 640]] as const) {
    const boxes = Object.entries(map.mapPlaces).map(([id, { x, y }]) => {
      const cx = (x / 100) * width;
      const cy = (y / 100) * height;
      expect(x, id).toBeGreaterThan(0);
      expect(x, id).toBeLessThan(100);
      const box = { id, left: cx - footprint.halfWidth, right: cx + footprint.halfWidth, top: cy - footprint.above, bottom: cy + footprint.below };
      expect(box.left, `${id} em ${width} px`).toBeGreaterThanOrEqual(0);
      expect(box.right, `${id} em ${width} px`).toBeLessThanOrEqual(width);
      expect(box.top, `${id} em ${width} px`).toBeGreaterThanOrEqual(0);
      expect(box.bottom, `${id} em ${width} px`).toBeLessThanOrEqual(height);
      return box;
    });
    for (const [index, a] of boxes.entries()) {
      for (const b of boxes.slice(index + 1)) {
        const overlap = a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        expect(overlap, `${a.id} e ${b.id} em ${width} px`).toBe(false);
      }
    }
  }
  for (const rect of map.terrain) {
    expect(rect.x).toBeGreaterThanOrEqual(0);
    expect(rect.y).toBeGreaterThanOrEqual(0);
    expect(rect.x + rect.w).toBeLessThanOrEqual(map.mapSize.width);
    expect(rect.y + rect.h).toBeLessThanOrEqual(map.mapSize.height);
  }
});
