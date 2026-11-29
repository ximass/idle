import type { ClassId, EquipmentAppearance } from "@medieval-rpg/contracts";
import mace from "../assets/characters/acolyte-mace.png";
import staff from "../assets/characters/apprentice-staff.png";
import cleric from "../assets/characters/cleric.png";
import mage from "../assets/characters/mage.png";
import farBoot from "../assets/characters/training-boots-far.png";
import boot from "../assets/characters/training-boots.png";
import sword from "../assets/characters/training-sword.png";
import warrior from "../assets/characters/warrior.png";

export const spriteFrame = { width: 80, height: 64, anchorX: 35 };

export const characterTextures = {
  warrior, mage, cleric,
  "training-sword": sword,
  "apprentice-staff": staff,
  "acolyte-mace": mace,
  "training-boots": boot,
  "training-boots-far": farBoot,
};

type TextureId = keyof typeof characterTextures;
type Point = readonly [x: number, y: number];
type Layer = { texture: TextureId; x: number; y: number };

// Coordenadas inteiras no quadro comum. A arma passa atrás dos dedos do sprite-base.
const bodies = new Map<ClassId, {
  texture: TextureId; body: Point; hand: Point; farFoot: Point; nearFoot: Point;
}>([
  ["warrior", { texture: "warrior", body: [17, 8], hand: [55, 37], farFoot: [22, 54], nearFoot: [44, 52] }],
  ["mage", { texture: "mage", body: [18, 8], hand: [53, 37], farFoot: [21, 54], nearFoot: [42, 52] }],
  ["cleric", { texture: "cleric", body: [18, 8], hand: [52, 37], farFoot: [20, 54], nearFoot: [42, 52] }],
]);

const grips = new Map<string, { texture: TextureId; grip: Point }>([
  ["training-sword", { texture: "training-sword", grip: [7, 26] }],
  ["apprentice-staff", { texture: "apprentice-staff", grip: [12, 30] }],
  ["acolyte-mace", { texture: "acolyte-mace", grip: [8, 26] }],
]);

function layer(texture: TextureId, [x, y]: Point): Layer {
  return { texture, x, y };
}

export function characterLayers(classId: ClassId, equipment: EquipmentAppearance = []): Layer[] {
  const body = bodies.get(classId);
  if (body === undefined) return [layer("warrior", [17, 8])];

  const weaponId = equipment.find(({ slot }) => slot === "main-hand")?.definitionId ?? "";
  const weapon = grips.get(weaponId);
  const layers = [layer(body.texture, body.body)];
  if (weapon !== undefined) {
    layers.unshift(layer(weapon.texture, [body.hand[0] - weapon.grip[0], body.hand[1] - weapon.grip[1]]));
  }
  if (equipment.some(({ slot, definitionId }) => slot === "feet" && definitionId === "training-boots")) {
    layers.push(layer("training-boots-far", body.farFoot), layer("training-boots", body.nearFoot));
  }
  return layers;
}
