import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { currentInventoryContent, eligibleEquipmentClasses } from "../packages/game-content/src/index.js";

const characters = new URL("../apps/web/src/assets/characters/", import.meta.url);
const combat = new URL("../apps/web/src/assets/combat/", import.meta.url);

/** Largura e altura do cabeçalho IHDR do PNG. */
function size(url: URL): [number, number] {
  const png = readFileSync(url);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

const bodySlots = new Set(["head", "chest", "legs"]);
const armor = currentInventoryContent.equipment.filter(({ slot }) => bodySlots.has(slot));
const feet = currentInventoryContent.equipment.filter(({ slot, id }) => slot === "feet" && id !== "training-boots");

test("cada peça de cabeça, peito e pernas tem camada própria em cada corpo que pode usá-la", () => {
  expect(armor.length).toBeGreaterThan(0);
  const expected = armor.flatMap(({ id, classes }) => eligibleEquipmentClasses(classes).map((classId) => `${id}--${classId}.png`));
  for (const file of expected) {
    const classId = file.slice(file.indexOf("--") + 2, -".png".length);
    expect(size(new URL(`armor/${file}`, characters)), file).toEqual(size(new URL(`${classId}.png`, characters)));
  }
  // Nenhuma camada sobra sem item ou classe correspondente no catálogo atual.
  const feetFiles = feet.flatMap(({ id }) => [`${id}.png`, `${id}-far.png`]);
  expect(readdirSync(new URL("armor/", characters)).toSorted()).toEqual([...expected, ...feetFiles].toSorted());
});

test("os pés usam o par genérico das botas de treino em todos os corpos", () => {
  expect(feet.map(({ id }) => id).toSorted()).toEqual(["iron-greaves", "leather-boots", "linen-sandals"]);
  for (const { id } of feet) {
    expect(size(new URL(`armor/${id}.png`, characters)), id).toEqual(size(new URL("training-boots.png", characters)));
    expect(size(new URL(`armor/${id}-far.png`, characters)), id).toEqual(size(new URL("training-boots-far.png", characters)));
  }
});

test("as pernas do Paladino têm os 16 quadros da folha de movimento", () => {
  const legs = armor.filter(({ slot, classes }) => slot === "legs" && eligibleEquipmentClasses(classes).includes("paladin"));
  expect(legs.map(({ id }) => id)).toEqual(["chainmail-leggings"]);
  for (const { id } of legs) {
    expect(size(new URL(`armor-motion/${id}--paladin.png`, combat)), id).toEqual(size(new URL("paladin-motion.png", combat)));
  }
});

test("o rig do Mago tem anexo para cada peça visível que o Mago pode usar", () => {
  const rig: unknown = JSON.parse(readFileSync(new URL("mage-rig.json", combat), "utf8"));
  const skins = typeof rig === "object" && rig !== null && "skins" in rig && Array.isArray(rig.skins) ? rig.skins : [];
  const attachments: unknown = skins[0]?.attachments;
  const names = (slot: string) => {
    const entry = typeof attachments === "object" && attachments !== null && slot in attachments
      ? (attachments as Record<string, unknown>)[slot] : {};
    return Object.keys(typeof entry === "object" && entry !== null ? entry : {});
  };
  const mage = currentInventoryContent.equipment.filter(({ classes }) => eligibleEquipmentClasses(classes).includes("mage"));
  for (const slot of ["head", "chest", "legs"] as const) {
    expect(names(slot).toSorted(), slot).toEqual(mage.filter((item) => item.slot === slot).map(({ id }) => id).toSorted());
  }
  const mageFeet = mage.filter(({ slot, id }) => slot === "feet" && id !== "training-boots").map(({ id }) => id);
  expect(names("near-foot").toSorted()).toEqual(["near-boot", ...mageFeet].toSorted());
  expect(names("far-foot").toSorted()).toEqual(["far-boot", ...mageFeet.map((id) => `${id}-far`)].toSorted());
});
