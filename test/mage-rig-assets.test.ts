import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { currentInventoryContent, eligibleEquipmentClasses } from "../packages/game-content/src/index.js";

const assets = new URL("../apps/web/src/assets/combat/", import.meta.url);

test("cada anexo do rig do Mago tem região no atlas, dentro da página e com o mesmo tamanho", () => {
  const atlas = readFileSync(new URL("mage-rig.atlas", assets), "utf8").split("\n").map((line) => line.trim());
  const [width, height] = (atlas.find((line) => line.startsWith("size:"))?.slice(5) ?? "").split(",").map(Number);
  const regions = new Map<string, number[]>();
  atlas.forEach((line, index) => {
    if (line.startsWith("bounds:")) regions.set(atlas[index - 1] ?? "", line.slice(7).split(",").map(Number));
  });
  const rig: unknown = JSON.parse(readFileSync(new URL("mage-rig.json", assets), "utf8"));
  const names: [string, { width: number; height: number }][] = [];
  const skins = typeof rig === "object" && rig !== null && "skins" in rig && Array.isArray(rig.skins) ? rig.skins : [];
  for (const skin of skins) {
    const slots: unknown = typeof skin === "object" && skin !== null && "attachments" in skin ? skin.attachments : {};
    for (const slot of Object.values(typeof slots === "object" && slots !== null ? slots : {})) {
      for (const [name, entry] of Object.entries(typeof slot === "object" && slot !== null ? slot : {})) {
        const size = typeof entry === "object" && entry !== null && "width" in entry && "height" in entry ? entry : undefined;
        names.push([name, { width: Number(size?.width), height: Number(size?.height) }]);
      }
    }
  }
  expect(names.length).toBeGreaterThan(0);
  expect(names.map(([name]) => name)).toEqual(expect.arrayContaining(["runed-staff", "enchanted-grimoire"]));
  // D-311: todas as armas que o Mago pode empunhar têm anexo próprio no rig.
  const mageWeapons = currentInventoryContent.equipment
    .filter(({ slot, classes }) => slot === "main-hand" && eligibleEquipmentClasses(classes).includes("mage"))
    .map(({ id }) => (id === "apprentice-staff" ? "staff" : id));
  expect(names.map(([name]) => name)).toEqual(expect.arrayContaining(mageWeapons));
  expect(mageWeapons).toHaveLength(6);
  for (const [name, { width: w, height: h }] of names) {
    const bounds = regions.get(name);
    expect(bounds, name).toBeDefined();
    const [x = -1, y = -1, bw = -1, bh = -1] = bounds ?? [];
    expect([bw, bh], name).toEqual([w, h]);
    expect(x >= 0 && y >= 0 && x + bw <= (width ?? 0) && y + bh <= (height ?? 0), name).toBe(true);
  }
});
