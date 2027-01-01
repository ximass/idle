import { expect, test } from "vitest";
import type { ClassId, EquipmentAppearance } from "@medieval-rpg/contracts";
import { characterLayers, spriteFrame } from "./character-sprite";
import art from "./hero-art-layout.json";

const kits = [
  ["paladin","oathkeeper-mace",8,26,"wooden-shield"],
  ["mage","emberheart-staff",12,30,"enchanted-grimoire"],
  ["rogue","fang-stiletto",7,15,"poison-pouch"],
  ["warrior","tuskbreaker-axe",8,26,"wooden-shield"],
  ["archer","oakheart-longbow",10,16,"leather-quiver"],
  ["cleric","pilgrim-staff",12,30,"enchanted-grimoire"],
] as const satisfies ReadonlyArray<readonly [ClassId,string,number,number,string]>;

const equip = (main: string, off: string): EquipmentAppearance => [
  { slot:"main-hand",definitionId:main,definitionVersion:"1" },
  { slot:"off-hand",definitionId:off,definitionVersion:"1" },
  { slot:"feet",definitionId:"training-boots",definitionVersion:"1" },
];
const steps = [0,1,2,3,4,5,6,7];

test.each(kits)("%s: na caminhada a arma não sai do punho e o corpo todo acompanha a passada", (classId, main, gx, gy, off) => {
  const equipment = equip(main, off);
  const still = characterLayers(classId,equipment,{ walking:true });
  const legs = still.filter(({ steps }) => steps);
  const resting = characterLayers(classId,equipment).find(({ texture }) => texture === off);
  const arms = new Set<number>(), offHandSpots = new Set<string>();
  for (const step of steps) {
    const layers = characterLayers(classId,equipment,{ walking:true, step });
    const weapon = layers.find(({ texture }) => texture === main);
    const grip = layers.find(({ texture }) => texture === `grip/${classId}`);
    const held = layers.find(({ texture }) => texture === off);
    const arm = layers.find(({ texture, upper }) => texture === `swing/${classId}-arm` && !upper);
    if (!weapon || !grip || !held || !arm || !resting) throw new Error("Camada não encontrada");
    // Os dedos (5 × 5) ficam sobre o ponto de empunhadura, girando ou não.
    expect(weapon.x + gx * (weapon.scale ?? 1)).toBeCloseTo(grip.x + 2);
    expect(weapon.y + gy * (weapon.scale ?? 1)).toBeCloseTo(grip.y + 2);
    // A mão secundária só quica: até um pixel (o Ladino, abaixado, um a mais).
    const limit = classId === "rogue" ? 2 : 1;
    expect(Math.abs(held.x - resting.x)).toBeLessThanOrEqual(limit);
    expect(Math.abs(held.y - resting.y)).toBeLessThanOrEqual(limit);
    arms.add(arm.rotation?.degrees ?? 0);
    offHandSpots.add(`${held.x},${held.y}`);
    expect(layers.filter(({ steps }) => steps)).toEqual(legs);
    expect(layers.filter(({ upper }) => upper).map(({ texture }) => texture))
      .toEqual([`swing/${classId}-arm`, `swing/${classId}-body`]);
    expect(layers.some(({ texture }) => texture === `gait/${classId}-upper`)).toBe(false);
  }
  expect(arms.size).toBeGreaterThan(2);
  expect(offHandSpots.size).toBeGreaterThan(1);
});

test.each(kits)("%s: a arma escalada conserva o ponto de contato durante passo e golpe", (classId, main, gx, gy, off) => {
  const equipment: EquipmentAppearance = [
    { slot:"main-hand",definitionId:main,definitionVersion:"1" },
    { slot:"off-hand",definitionId:off,definitionVersion:"1" },
    { slot:"feet",definitionId:"training-boots",definitionVersion:"1" },
  ];
  const idle = characterLayers(classId,equipment);
  const walking = characterLayers(classId,equipment,{ walking:true });
  const attack = characterLayers(classId,equipment,{ weaponAngle:37 });
  const byId = (layers: ReturnType<typeof characterLayers>, id: string) => {
    const layer = layers.find(({ texture }) => texture === id);
    if (!layer) throw new Error(`Camada não encontrada: ${id}`);
    return layer;
  };
  const staticWeapon = byId(idle,main);
  const attackingWeapon = byId(attack,main);
  expect(staticWeapon.mirror).toBe(classId === "paladin");
  expect(idle.indexOf(byId(idle,`grip/${classId}`))).toBe(idle.indexOf(staticWeapon) + 1);
  // Sem passo (movimento reduzido), só as pernas andam: arma e mão secundária ficam paradas.
  expect(byId(walking,main)).toEqual(staticWeapon);
  expect(byId(walking,off)).toEqual(byId(idle,off));
  const { hand, center } = art[classId];
  expect(staticWeapon.x + gx * (staticWeapon.scale ?? 1)).toBeCloseTo(spriteFrame.anchorX - center + (hand[0] ?? 0));
  expect(staticWeapon.y + gy * (staticWeapon.scale ?? 1)).toBeCloseTo(3 + (hand[1] ?? 0));
  expect(attackingWeapon.rotation?.pivot[0]).toBeCloseTo(attackingWeapon.x + gx * (attackingWeapon.scale ?? 1));
  expect(attackingWeapon.rotation?.pivot[1]).toBeCloseTo(attackingWeapon.y + gy * (attackingWeapon.scale ?? 1));
  expect(walking.filter(({ steps }) => steps).map(({ texture }) => texture))
    .toEqual([`gait/${classId}-lower`, `armor/training-boots-far--${classId}`, `armor/training-boots--${classId}`]);
  if (off === "wooden-shield") {
    const held = byId(idle,off), guard = byId(characterLayers(classId,equipment,{ guardAngle:-18 }),off);
    expect([guard.x,guard.y]).toEqual([held.x,held.y]);
    expect(guard.rotation?.pivot[0]).toBeCloseTo(held.x + 6 * (held.scale ?? 1));
    expect(guard.rotation?.pivot[1]).toBeCloseTo(held.y + 7 * (held.scale ?? 1));
  }
});

test("a camada das pernas do Paladino acompanha a passada sem uma folha de animação separada", () => {
  const equipment: EquipmentAppearance = [{ slot: "legs", definitionId: "chainmail-leggings", definitionVersion: "1" }];
  const texture = "armor/chainmail-leggings--paladin";
  const resting = characterLayers("paladin", equipment).find((layer) => layer.texture === texture);
  const walking = characterLayers("paladin", equipment, { walking: true }).filter(({ steps }) => steps);
  expect(resting?.steps).toBe(false);
  expect(walking.map((layer) => layer.texture)).toEqual(["gait/paladin-lower", texture]);
});
