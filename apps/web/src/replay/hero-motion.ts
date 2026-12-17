import type { ClassId, ReplayCast } from "@medieval-rpg/contracts";
import { attackLeadMs, attackRecoveryMs } from "./choreography";
import { spriteMotionFrame } from "./sprite-motion";
import { walkFrame } from "./walk-pose";

// Graus no espaço local da arte. A arma gira no punho, independente do
// braço. O tronco gira na cintura, junto com ombro, cabeça e mão de apoio.
type Key = readonly [torso: number, arm: number, weapon: number, guard?: number];
type Sequence = {
  attack: readonly [Key, Key, Key, Key, Key, Key, Key];
  cast: readonly [Key, Key, Key, Key, Key, Key];
  hit: readonly [Key, Key, Key];
};

const keys: Record<ClassId, Sequence> = {
  warrior: {
    // Machado alto, corte pesado e continuação abaixo da guarda.
    attack: [[-3,-10,-9],[-7,-27,-28],[-5,-19,-12],[10,18,57],[12,32,75],[6,19,42],[2,6,15]],
    cast: [[-3,-9,-12,-6],[-6,-25,-25,-12],[-6,-24,-24,-15],[7,8,28,-19],[5,5,16,-10],[2,2,5]],
    hit: [[-9,24,35,-18],[-6,15,21,-12],[-2,5,6,-4]],
  },
  paladin: {
    // A maça fica na mão de trás, à esquerda do ombro.
    attack: [[-2,12,10,-5],[-6,22,10,-10],[-4,15,19,-8],[8,-82,-118],[9,-70,-131],[5,-42,-97],[2,-15,-35]],
    cast: [[-2,-10,-6,-8],[-4,-26,-14,-18],[-5,-32,-18,-24],[5,-41,-10,-28],[4,-28,-8,-20],[2,-15,-9,-10]],
    hit: [[-7,14,7,-27],[-5,10,14,-19],[-2,4,6,-8]],
  },
  rogue: {
    // Estocada curta, com a lâmina alinhada ao antebraço.
    attack: [[-2,12,9],[-7,29,21],[1,-12,43],[13,-47,76],[9,-39,71],[3,-12,48],[-1,6,15]],
    cast: [[3,9,10],[6,23,21],[7,31,32],[11,-40,54],[5,-24,38],[2,-13,17]],
    hit: [[-12,32,53],[-6,22,37],[-3,9,12]],
  },
  archer: {
    attack: [[-2,-14,14],[-4,-36,7],[-7,-54,2],[3,-58,-2],[1,-50,1],[-2,-35,6],[-1,-15,10]],
    cast: [[-2,-19,12],[-5,-41,6],[-8,-60,1],[4,-62,-3],[2,-48,2],[1,-21,8]],
    hit: [[-10,17,29],[-6,11,18],[-3,4,8]],
  },
  mage: {
    attack: [[-2,-8,-6],[-6,-26,-15],[-7,-34,-18],[7,-8,33],[6,4,38],[3,6,22],[1,3,8]],
    cast: [[-3,-14,-8],[-6,-30,-16],[-8,-42,-20],[8,-12,37],[5,-6,24],[2,-2,10]],
    hit: [[-11,31,18],[-7,18,12],[-3,8,5]],
  },
  cleric: {
    attack: [[-1,-8,-4],[-4,-23,-13],[-3,-31,-10],[6,13,42],[8,25,52],[4,14,29],[2,6,10]],
    cast: [[-1,-14,-5],[-3,-32,-9],[-4,-46,-12],[2,-54,5],[3,-31,11],[1,-12,5]],
    hit: [[-8,28,26],[-4,17,17],[-1,7,6]],
  },
};

export function heroPose(classId: ClassId, frame: number) {
  const sequence = keys[classId];
  const key = frame >= 22 ? sequence.hit[frame - 22] : frame >= 16 ? sequence.cast[frame - 16] : sequence.attack[frame - 9];
  if (!key) return undefined;
  const [torsoAngle, armAngle, weaponAngle, guardAngle = 0] = key;
  return { torsoAngle, armAngle, weaponAngle, guardAngle };
}

export const projectileLeadMs = 270;

export function heroFrame(distance: number | null, attackAge: number, ranged: boolean,
  stage: ReplayCast["stage"] | undefined, castAge: number, hitAge: number): number {
  // O disparo acompanha a saída do projétil. O contato corpo a corpo
  // permanece no instante do evento, inclusive ao receber um golpe junto.
  const age = ranged ? attackAge + projectileLeadMs : attackAge;
  const attacking = attackAge >= -attackLeadMs && age < attackRecoveryMs;
  if (attacking && age >= 0 && age < 82) return 12;
  if (hitAge < 210) return hitAge < 60 ? 22 : hitAge < 135 ? 23 : 24;
  if (attacking) {
    if (ranged && age < 0) return age < -100 ? 9 : age < -50 ? 10 : 11;
    if (distance === null || (age >= -120 && age < 172)) return spriteMotionFrame(null, age);
  } else if (stage === "start") {
    return castAge < 110 ? 16 : castAge < 220 ? 17 : 18;
  } else if (stage === "complete" && castAge < 360 && attackAge === Infinity) {
    return castAge < 100 ? 19 : castAge < 230 ? 20 : 21;
  }
  return distance === null ? 0 : 1 + walkFrame(distance);
}
