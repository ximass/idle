import type { EquipmentAppearance } from "@medieval-rpg/contracts";
import { SpineGameObject, SpinePlugin } from "@esotericsoftware/spine-phaser-v4";
import type Phaser from "phaser";
import atlas from "../assets/combat/mage-rig.atlas?raw";
import rig from "../assets/combat/mage-rig.json";
import texture from "../assets/combat/mage-rig.png";

export { SpinePlugin };

const rigKey = "mage-rig";

export function preloadMage(scene: Phaser.Scene): void {
  scene.load.image(`${rigKey}!mage-rig.png`, texture);
}

export function createMage(scene: Phaser.Scene, x: number, y: number): SpineGameObject {
  if (!scene.cache.json.exists(rigKey)) {
    scene.cache.json.add(rigKey, rig);
    scene.cache.text.add(rigKey, atlas);
  }
  // O factory do Phaser é global e pode ser removido quando outra cena termina.
  const mage = new SpineGameObject(scene, scene.spine, { x, y, dataKey: rigKey, atlasKey: rigKey });
  scene.add.existing(mage);
  // O relógio do replay também controla a pose ao pausar, mudar a velocidade e saltar no tempo.
  mage.animationState.timeScale = 0;
  return mage;
}

export function equipMage(mage: SpineGameObject, equipment: EquipmentAppearance = []): void {
  const worn = (slot: string) => equipment.find((item) => item.slot === slot)?.definitionId;
  const weapon = worn("main-hand");
  const boots = worn("feet") === "training-boots";
  mage.skeleton.setAttachment("weapon", weapon === "apprentice-staff" ? "staff" : weapon === "runed-staff" ? "runed-staff" : null);
  mage.skeleton.setAttachment("off-hand", worn("off-hand") === "enchanted-grimoire" ? "enchanted-grimoire" : null);
  mage.skeleton.setAttachment("far-foot", boots ? "far-boot" : null);
  mage.skeleton.setAttachment("near-foot", boots ? "near-boot" : null);
}

export function poseMage(
  mage: SpineGameObject, name: "idle" | "walk" | "prepare" | "release" | "hit", elapsedMs: number,
): void {
  const active = mage.animationState.getTrack(0);
  const entry = active?.animation?.name === name ? active : mage.animationState.setAnimation(0, name, name === "idle" || name === "walk");
  entry.trackTime = elapsedMs / 1000;
  mage.updatePose(0);
}
