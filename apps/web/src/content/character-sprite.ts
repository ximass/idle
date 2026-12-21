import type { ClassId, EquipmentAppearance } from "@medieval-rpg/contracts";
import archer from "../assets/characters/hero-game/archer.png";
import cleric from "../assets/characters/hero-game/cleric.png";
import mage from "../assets/characters/hero-game/mage.png";
import paladin from "../assets/characters/hero-game/paladin.png";
import rogue from "../assets/characters/hero-game/rogue.png";
import warrior from "../assets/characters/hero-game/warrior.png";
import heroLayout from "./hero-art-layout.json";
import mace from "../assets/characters/equipment-v2/acolyte-mace.png";
import staff from "../assets/characters/equipment-v2/apprentice-staff.png";
import emberheartStaff from "../assets/characters/equipment-v2/emberheart-staff.png";
import grimoire from "../assets/characters/equipment-v2/enchanted-grimoire.png";
import fangStiletto from "../assets/characters/equipment-v2/fang-stiletto.png";
import hunterBow from "../assets/characters/equipment-v2/hunter-bow.png";
import initiateMace from "../assets/characters/equipment-v2/initiate-mace.png";
import axe from "../assets/characters/equipment-v2/iron-axe.png";
import longsword from "../assets/characters/equipment-v2/iron-longsword.png";
import ironMace from "../assets/characters/equipment-v2/iron-mace.png";
import quiver from "../assets/characters/equipment-v2/leather-quiver.png";
import oakheartLongbow from "../assets/characters/equipment-v2/oakheart-longbow.png";
import oathkeeperMace from "../assets/characters/equipment-v2/oathkeeper-mace.png";
import pilgrimStaff from "../assets/characters/equipment-v2/pilgrim-staff.png";
import pouch from "../assets/characters/equipment-v2/poison-pouch.png";
import runedStaff from "../assets/characters/equipment-v2/runed-staff.png";
import steelDagger from "../assets/characters/equipment-v2/steel-dagger.png";
import trainingBow from "../assets/characters/equipment-v2/training-bow.png";
import trainingDagger from "../assets/characters/equipment-v2/training-dagger.png";
import sword from "../assets/characters/equipment-v2/training-sword.png";
import tuskbreakerAxe from "../assets/characters/equipment-v2/tuskbreaker-axe.png";
import shield from "../assets/characters/equipment-v2/wooden-shield.png";

export const spriteFrame = { width: 80, height: 64, anchorX: 35 };

const handItemTextures = {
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
  "tuskbreaker-axe": tuskbreakerAxe,
  "oathkeeper-mace": oathkeeperMace,
  "oakheart-longbow": oakheartLongbow,
  "fang-stiletto": fangStiletto,
  "emberheart-staff": emberheartStaff,
  "pilgrim-staff": pilgrimStaff,
  "wooden-shield": shield,
  "enchanted-grimoire": grimoire,
};

const baseTextures = {
  warrior, mage, cleric, archer, rogue, paladin,
  ...handItemTextures,
};

/** O ícone e a camada de mão usam a mesma textura, independentemente da raridade. */
export function handItemSprite(definitionId: string): string | undefined {
  if (!Object.hasOwn(handItemTextures, definitionId)) return undefined;
  return handItemTextures[definitionId as keyof typeof handItemTextures];
}

const armorFiles = import.meta.glob<string>("../assets/characters/gear-game/*.png", { eager: true, import: "default" });
const movingArmor = import.meta.glob<string>("../assets/characters/gear-game/gait/*.png", { eager: true, import: "default" });
const movingBodies = import.meta.glob<string>("../assets/characters/hero-game/gait/*.png", { eager: true, import: "default" });
const swingFiles = import.meta.glob<string>("../assets/characters/hero-game/swing/*.png", { eager: true, import: "default" });
const gripsFiles = import.meta.glob<string>("../assets/characters/hero-game/grip/*.png", { eager: true, import: "default" });

function byName(prefix: string, files: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(files).map(([path, url]) => [`${prefix}/${path.slice(path.lastIndexOf("/") + 1, -".png".length)}`, url]));
}

type ArmorTexture = `armor/${string}`;
type TextureId = keyof typeof baseTextures | ArmorTexture | `swing/${string}` | `gait/${string}` | `gait-armor/${string}` | `grip/${string}`;

/**
 * Camadas de armadura (M4.06), pelo nome do arquivo: `<item>--<classe>` cobre o corpo na mesma origem; nos pés,
 * `<item>` e `<item>-far` ficam nas âncoras dos pés, como as botas de treino.
 */
const armorTextures = byName("armor", armorFiles);
export const characterTextures: Readonly<Record<string, string>> = {
  ...baseTextures, ...armorTextures, ...byName("swing", swingFiles), ...byName("gait", movingBodies),
  ...byName("gait-armor", movingArmor), ...byName("grip", gripsFiles),
};

type Point = readonly [x: number, y: number];
type Layer = {
  texture: TextureId; x: number; y: number; frame?: number; label?: string; scale?: number; steps?: boolean;
  rotation?: { pivot: Point; degrees: number }; mirror?: boolean; bowPull?: number;
};

// Coordenadas inteiras no quadro comum. A arma passa atrás dos dedos do sprite-base; a mão secundária
// fica à frente do corpo, centrada na mão traseira (`offHand`), ou atrás dele, nas costas (`back`).
type Body = { texture: TextureId; body: Point; hand: Point; offHand: Point; back: Point; farFoot: Point; nearFoot: Point };
export type PaladinEquipmentPose = Pick<Body, "hand" | "offHand" | "farFoot" | "nearFoot"> & {
  weaponAngle: number;
  frame: number;
  /** Origem da camada de cabeça e de peito no quadro, que acompanha o tronco. */
  armor: Readonly<Record<"head" | "chest", Point>>;
};
const originY = 3;
function tilePoint(classId: ClassId, point: ReadonlyArray<number>): Point {
  return [spriteFrame.anchorX - heroLayout[classId].center + (point[0] ?? 0), originY + (point[1] ?? 0)];
}
function bodyFor(classId: ClassId): Body {
  const art = heroLayout[classId];
  const foot = (point: ReadonlyArray<number> = []): Point => {
    const [x,y] = tilePoint(classId, point);
    return [x - 4, y - 7];
  };
  return { texture: classId, body: tilePoint(classId,[0,0]), hand: tilePoint(classId,art.hand),
    offHand: tilePoint(classId,art.offHand), back: tilePoint(classId,art.back),
    farFoot: foot(art.feet[0]), nearFoot: foot(art.feet[1]) };
}
export function professionGrip(classId: ClassId) {
  const art = heroLayout[classId];
  // O Paladino usa a mão direita na oficina, sem reaproveitar a posição do escudo.
  const hand = classId === "paladin" ? art.offHand : art.hand;
  return { hand: tilePoint(classId,hand), support: tilePoint(classId, classId === "paladin" ? art.hand : art.offHand),
    shoulder: tilePoint(classId, classId === "paladin" ? [36,32] : art.shoulder) };
}

const grips = new Map<string, { texture: TextureId; grip: Point; focus?: Point; bow?: boolean }>([
  ["training-sword", { texture: "training-sword", grip: [7, 26] }],
  ["apprentice-staff", { texture: "apprentice-staff", grip: [12, 30], focus: [5, -21] }],
  ["acolyte-mace", { texture: "acolyte-mace", grip: [8, 26], focus: [12, -15] }],
  ["initiate-mace", { texture: "initiate-mace", grip: [8, 26], focus: [12, -15] }],
  ["training-bow", { texture: "training-bow", grip: [10, 16], bow: true }],
  ["hunter-bow", { texture: "hunter-bow", grip: [10, 16], bow: true }],
  ["training-dagger", { texture: "training-dagger", grip: [7, 15] }],
  ["steel-dagger", { texture: "steel-dagger", grip: [7, 15] }],
  ["iron-axe", { texture: "iron-axe", grip: [8, 26] }],
  ["iron-longsword", { texture: "iron-longsword", grip: [7, 26] }],
  ["runed-staff", { texture: "runed-staff", grip: [12, 30], focus: [5, -21] }],
  ["iron-mace", { texture: "iron-mace", grip: [8, 26], focus: [12, -15] }],
  // Armas de classe (M4.06): mesmo quadro e empunhadura da arma-base da família.
  ["tuskbreaker-axe", { texture: "tuskbreaker-axe", grip: [8, 26] }],
  ["oathkeeper-mace", { texture: "oathkeeper-mace", grip: [8, 26], focus: [12, -15] }],
  ["oakheart-longbow", { texture: "oakheart-longbow", grip: [10, 16], bow: true }],
  ["fang-stiletto", { texture: "fang-stiletto", grip: [7, 15] }],
  ["emberheart-staff", { texture: "emberheart-staff", grip: [12, 30], focus: [5, -21] }],
  ["pilgrim-staff", { texture: "pilgrim-staff", grip: [12, 30], focus: [5, -21] }],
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

// Ordem de desenho sobre o corpo: o peito cobre a cintura e a cabeça fica por cima.
const armorSlots = ["legs", "feet", "chest", "head"] as const;

function armorLayers(classId: ClassId, equipment: EquipmentAppearance, body: Body, walking: boolean): Layer[] {
  const layers: Layer[] = [];
  for (const slot of armorSlots) {
    const id = equipment.find((item) => item.slot === slot)?.definitionId;
    if (id === undefined) continue;
    if (slot === "feet") {
      for (const part of [`${id}-far`, id]) {
        const label = id === "training-boots" ? part : `armor/${part}`;
        const texture: ArmorTexture = `armor/${part}--${classId}`;
        if (texture in characterTextures) layers.push({ ...layer(texture, body.body), label, steps: walking });
      }
      continue;
    }
    const texture: ArmorTexture = `armor/${id}--${classId}`;
    if (!(texture in characterTextures)) continue;
    if (walking && slot === "chest") {
      layers.push({ ...layer(`gait-armor/${id}--${classId}-lower`, body.body), steps: true },
        layer(`gait-armor/${id}--${classId}-upper`, body.body));
    } else layers.push({ ...layer(texture, body.body), steps: walking && slot === "legs" });
  }
  return layers;
}

type CharacterPose = {
  weaponAngle?: number; guardAngle?: number; guardPush?: number; armAngle?: number; torsoAngle?: number; walking?: boolean;
  bowPull?: number;
};

function rotatePoint(point: Point, pivot: Point, angle: number): Point {
  const dx = point[0] - pivot[0], dy = point[1] - pivot[1];
  const a = angle * Math.PI / 180;
  return [Math.round(pivot[0] + dx * Math.cos(a) - dy * Math.sin(a)), Math.round(pivot[1] + dx * Math.sin(a) + dy * Math.cos(a))];
}

// Mesmo ombro, punho e cintura usados na composição da textura. Os focos são
// relativos aos pés, antes do espelhamento para o lado adversário.
export function castingPoint(classId: "mage" | "cleric" | "archer", equipment: EquipmentAppearance = [], pose?: CharacterPose) {
  const shoulder = tilePoint(classId, heroLayout[classId].shoulder);
  const hand = rotatePoint(bodyFor(classId).hand, shoulder, pose?.armAngle ?? 0);
  const item = grips.get(equipment.find(item => item.slot === "main-hand")?.definitionId ?? "");
  const [dx, dy] = item?.focus ?? [0, 0];
  const tip = rotatePoint([hand[0] + dx, hand[1] + dy], hand, pose?.weaponAngle ?? 0);
  const [x, y] = rotatePoint(tip, [spriteFrame.anchorX, 48], pose?.torsoAngle ?? 0);
  return { x: x - spriteFrame.anchorX, y: y - spriteFrame.height };
}

export function characterLayers(classId: ClassId, equipment: EquipmentAppearance = [], pose?: CharacterPose): Layer[] {
  const body = bodyFor(classId);

  const weaponId = equipment.find(({ slot }) => slot === "main-hand")?.definitionId ?? "";
  const weapon = grips.get(weaponId);
  const angle = pose?.weaponAngle ?? 0;
  const shoulder = tilePoint(classId, heroLayout[classId].shoulder);
  const armAngle = pose?.armAngle ?? Math.round(angle * .7);
  const walking = pose?.walking === true;
  const articulated = pose?.torsoAngle !== undefined;
  const armor = armorLayers(classId, equipment, body, walking || articulated);
  const layers = walking || articulated ? [
    { ...layer(`gait/${classId}-lower`, body.body), steps: true },
    ...armor.filter((piece) => piece.steps),
    layer(articulated ? `swing/${classId}-body` : `gait/${classId}-upper`, body.body), ...armor.filter((piece) => !piece.steps),
  ] : [layer(armAngle ? `swing/${classId}-body` : body.texture, body.body), ...armor];
  let hand = body.hand;
  if (armAngle || articulated) {
    hand = rotatePoint(body.hand, shoulder, armAngle);
    layers.push({ ...layer(`swing/${classId}-arm`, body.body), rotation: { pivot: shoulder, degrees: armAngle } });
  }
  if (weapon !== undefined) {
    // Ajusta o tamanho em relação ao novo corpo, sem reaproveitar a origem do ícone.
    const scale = weapon.grip[1] >= 26 ? .85 : .94;
    // Nos arcos v2 a corda já fica à esquerda da empunhadura. Só a maça
    // do Paladino precisa ser virada para sair de trás da capa.
    const mirror = classId === "paladin";
    const drawn = { ...layer(weapon.texture, [hand[0] - weapon.grip[0] * scale, hand[1] - weapon.grip[1] * scale]), scale, mirror };
    if (angle || mirror) drawn.rotation = { pivot: hand, degrees: mirror ? -angle : angle };
    if (classId === "archer" && weapon.bow && pose?.bowPull !== undefined) {
      drawn.bowPull = pose.bowPull;
      drawn.rotation = { pivot: hand, degrees: angle };
    }
    layers.push(drawn, layer(`grip/${classId}`, [hand[0]-2, hand[1]-2]));
  }
  const offHand = offHands.get(equipment.find(({ slot }) => slot === "off-hand")?.definitionId ?? "");
  if (offHand !== undefined) {
    const [gripX, gripY] = offHand.texture === "poison-pouch"
      ? tilePoint(classId, [heroLayout[classId].center - 5, 42])
      : offHand.anchor === "back" ? [body.back[0] - 2, body.back[1]] as const : body[offHand.anchor];
    const push = offHand.texture === "wooden-shield" ? pose?.guardPush ?? 0 : 0;
    const x = gripX + push;
    const y = gripY - push;
    const scale = classId === "paladin" && offHand.texture === "wooden-shield" ? 1.18 : 1;
    const drawn = { ...layer(offHand.texture, [x - offHand.center[0] * scale, y - offHand.center[1] * scale]), scale };
    if (offHand.texture === "wooden-shield" && pose?.guardAngle) drawn.rotation = { pivot: [x,y], degrees: pose.guardAngle };
    if (offHand.anchor === "back") layers.unshift(drawn);
    else layers.push(drawn);
  }
  return layers;
}
