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
  expect(staticWeapon.mirror).toBe(classId === "archer" || classId === "paladin");
  expect(idle.indexOf(byId(idle,`grip/${classId}`))).toBe(idle.indexOf(staticWeapon) + 1);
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
