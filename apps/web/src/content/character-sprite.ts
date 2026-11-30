import type { ClassId, EquipmentAppearance } from "@medieval-rpg/contracts";
import mace from "../assets/characters/acolyte-mace.png";
import archer from "../assets/characters/archer.png";
import staff from "../assets/characters/apprentice-staff.png";
import cleric from "../assets/characters/cleric.png";
import grimoire from "../assets/characters/enchanted-grimoire.png";
import hunterBow from "../assets/characters/hunter-bow.png";
import initiateMace from "../assets/characters/initiate-mace.png";
import axe from "../assets/characters/iron-axe.png";
import longsword from "../assets/characters/iron-longsword.png";
import ironMace from "../assets/characters/iron-mace.png";
import quiver from "../assets/characters/leather-quiver.png";
import mage from "../assets/characters/mage.png";
import paladin from "../assets/characters/paladin.png";
import pouch from "../assets/characters/poison-pouch.png";
import rogue from "../assets/characters/rogue.png";
import runedStaff from "../assets/characters/runed-staff.png";
import steelDagger from "../assets/characters/steel-dagger.png";
import farBoot from "../assets/characters/training-boots-far.png";
import boot from "../assets/characters/training-boots.png";
import trainingBow from "../assets/characters/training-bow.png";
import trainingDagger from "../assets/characters/training-dagger.png";
import sword from "../assets/characters/training-sword.png";
import warrior from "../assets/characters/warrior.png";
import shield from "../assets/characters/wooden-shield.png";

export const spriteFrame = { width: 80, height: 64, anchorX: 35 };

export const characterTextures = {
  warrior, mage, cleric, archer, rogue, paladin,
  "training-sword": sword,
  "apprentice-staff": staff,
  "acolyte-mace": mace,
  "initiate-mace": initiateMace,
  "training-bow": trainingBow,
  "hunter-bow": hunterBow,
  "training-dagger": trainingDagger,
  "steel-dagger": steelDagger,
  "leather-quiver": quiver,
  "poison-pouch": pouch,
  "iron-axe": axe,
  "iron-longsword": longsword,
  "runed-staff": runedStaff,
  "iron-mace": ironMace,
  "wooden-shield": shield,
  "enchanted-grimoire": grimoire,
  "training-boots": boot,
  "training-boots-far": farBoot,
};

type TextureId = keyof typeof characterTextures;
type Point = readonly [x: number, y: number];
type Layer = { texture: TextureId; x: number; y: number };

// Coordenadas inteiras no quadro comum. A arma passa atrás dos dedos do sprite-base; a mão secundária
// fica à frente do corpo, centrada na mão traseira (`offHand`), ou atrás dele, nas costas (`back`).
type Body = { texture: TextureId; body: Point; hand: Point; offHand: Point; back: Point; farFoot: Point; nearFoot: Point };
// Paladino, Arqueiro e Ladino derivam do corpo do Guerreiro e compartilham a geometria.
const fighter = { body: [17, 8], hand: [55, 37], offHand: [29, 43], back: [26, 28], farFoot: [22, 54], nearFoot: [44, 52] } as const;
const bodies = new Map<ClassId, Body>([
  ["warrior", { texture: "warrior", ...fighter }],
  ["paladin", { texture: "paladin", ...fighter }],
  ["archer", { texture: "archer", ...fighter }],
  ["rogue", { texture: "rogue", ...fighter }],
  ["mage", { texture: "mage", body: [18, 8], hand: [53, 37], offHand: [28, 41], back: [26, 28], farFoot: [21, 54], nearFoot: [42, 52] }],
  ["cleric", { texture: "cleric", body: [18, 8], hand: [52, 37], offHand: [28, 41], back: [26, 28], farFoot: [20, 54], nearFoot: [42, 52] }],
]);

const grips = new Map<string, { texture: TextureId; grip: Point }>([
  ["training-sword", { texture: "training-sword", grip: [7, 26] }],
  ["apprentice-staff", { texture: "apprentice-staff", grip: [12, 30] }],
  ["acolyte-mace", { texture: "acolyte-mace", grip: [8, 26] }],
  ["initiate-mace", { texture: "initiate-mace", grip: [8, 26] }],
  ["training-bow", { texture: "training-bow", grip: [10, 16] }],
  ["hunter-bow", { texture: "hunter-bow", grip: [10, 16] }],
  ["training-dagger", { texture: "training-dagger", grip: [7, 15] }],
  ["steel-dagger", { texture: "steel-dagger", grip: [7, 15] }],
  ["iron-axe", { texture: "iron-axe", grip: [8, 26] }],
  ["iron-longsword", { texture: "iron-longsword", grip: [7, 26] }],
  ["runed-staff", { texture: "runed-staff", grip: [12, 30] }],
  ["iron-mace", { texture: "iron-mace", grip: [8, 26] }],
]);

/** Centro de cada mão secundária desenhada e onde ela fica: na mão traseira ou nas costas. */
const offHands = new Map<string, { texture: TextureId; center: Point; anchor: "offHand" | "back" }>([
  ["wooden-shield", { texture: "wooden-shield", center: [6, 7], anchor: "offHand" }],
  ["enchanted-grimoire", { texture: "enchanted-grimoire", center: [5, 6], anchor: "offHand" }],
  ["poison-pouch", { texture: "poison-pouch", center: [4, 5], anchor: "offHand" }],
  ["leather-quiver", { texture: "leather-quiver", center: [4, 7], anchor: "back" }],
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
  const offHand = offHands.get(equipment.find(({ slot }) => slot === "off-hand")?.definitionId ?? "");
  if (offHand !== undefined) {
    const [x, y] = body[offHand.anchor];
    const drawn = layer(offHand.texture, [x - offHand.center[0], y - offHand.center[1]]);
    if (offHand.anchor === "back") layers.unshift(drawn);
    else layers.push(drawn);
  }
  if (equipment.some(({ slot, definitionId }) => slot === "feet" && definitionId === "training-boots")) {
    layers.push(layer("training-boots-far", body.farFoot), layer("training-boots", body.nearFoot));
  }
  return layers;
}
