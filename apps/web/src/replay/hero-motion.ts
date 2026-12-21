import type { ClassId, ReplayCast } from "@medieval-rpg/contracts";
import { attackLeadMs, attackRecoveryMs, type Strike } from "./choreography";
import { heroRestPose } from "./rest-motion";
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
    attack: [[-4,-11,-10,-4],[-11,-30,-30,-14],[-3,-12,12,-9],[14,17,56],[16,39,88],[8,25,54],[2,6,15]],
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
    attack: [[-2,-39,-4],[-2,-53,-2],[-2,-59,-3],[2,-61,-6],[1,-60,-2],[-2,-36,5],[-1,-15,10]],
    cast: [[-2,-19,12],[-5,-41,6],[-8,-60,1],[4,-62,-3],[2,-48,2],[1,-21,8]],
    hit: [[-10,17,29],[-6,11,18],[-3,4,8]],
  },
  mage: {
    attack: [[-3,-18,-10],[-7,-34,-19],[-10,-49,-22],[11,-24,32],[8,-7,38],[3,6,22],[1,3,8]],
    cast: [[-3,-18,-10],[-7,-34,-19],[-10,-49,-22],[11,-24,32],[7,-9,25],[2,-3,11]],
    hit: [[-11,31,18],[-7,18,12],[-3,8,5]],
  },
  cleric: {
    attack: [[-1,-8,-4],[-4,-23,-13],[-3,-31,-10],[6,13,42],[8,25,52],[4,14,29],[2,6,10]],
    cast: [[4,11,9],[1,-22,-6],[-4,-48,-13],[5,-38,10],[4,-23,17],[1,-8,6]],
    hit: [[-8,28,26],[-4,17,17],[-1,7,6]],
  },
};

// Os índices extras são próprios da classe e da textura equipada. A maça
// permanece atrás do ombro durante a investida com o escudo.
const shieldRush: readonly Key[] = [
  [-3,10,10,-9],[-6,16,12,-24],[8,20,14,-18],[16,25,12,-22],
  [11,19,12,-14],[6,12,9,-9],[2,6,4,-4],
];
const sidestep: readonly Key[] = [[-5,12,18],[-12,27,43],[-21,44,62]];
const specialFrame = 25;

export function heroPose(classId: ClassId, frame: number) {
  const resting = heroRestPose(classId, frame);
  if (resting) return resting;
  const sequence = keys[classId];
  const extra = classId === "paladin" ? shieldRush : classId === "rogue" ? sidestep : undefined;
  const key = frame >= specialFrame ? extra?.[frame - specialFrame]
    : frame >= 22 ? sequence.hit[frame - 22] : frame >= 16 ? sequence.cast[frame - 16] : sequence.attack[frame - 9];
  if (!key) return undefined;
  const [torsoAngle, armAngle, weaponAngle, guardAngle = 0] = key;
  const guardPush = classId === "paladin" && frame >= specialFrame
    ? [0, 1, 3, 5, 4, 2, 1][frame - specialFrame] ?? 0 : 0;
  const bowPull = classId === "archer" ? [2, 7, 12, -2, 0][frame - 9] : undefined;
  return { torsoAngle, armAngle, weaponAngle, guardAngle, guardPush, ...(bowPull === undefined ? {} : { bowPull }) };
}

export const projectileLeadMs = 270;

// A magia ofensiva sai antes do impacto. A confirmação no alvo não deve
// acender a arma outra vez. Curas e demais ações sem projétil usam o próprio evento.
export function spellCue(cast: Pick<ReplayCast, "atMs" | "stage" | "skillId"> | undefined,
  shot: { atMs: number; skillId?: string | undefined } | undefined, atMs: number) {
  if (shot?.skillId && (!cast || cast.atMs <= shot.atMs)) {
    const age = atMs - shot.atMs + projectileLeadMs;
    if (age >= 230 || atMs < shot.atMs - attackLeadMs) return undefined;
    if (age >= 0) return { skill: shot.skillId, age, releasing: true };
    const start = cast?.stage === "start" && cast.skillId === shot.skillId ? cast.atMs : shot.atMs - attackLeadMs;
    return { skill: shot.skillId, age: atMs - start, releasing: false };
  }
  if (!cast || cast.atMs > atMs) return undefined;
  const age = atMs - cast.atMs;
  if (cast.stage === "start" || (cast.stage === "complete" && age < 230)) {
    return { skill: cast.skillId, age, releasing: cast.stage === "complete" };
  }
}

// O cajado continua erguido quando um lançamento já preparado entra na
// janela de ataque. Os feitiços instantâneos fazem uma preparação curta.
export function spellFrame(attackAge: number, charging: boolean, hitAge: number) {
  const sinceLaunch = attackAge + projectileLeadMs;
  if (attackAge < -attackLeadMs || sinceLaunch >= 360) return undefined;
  if (sinceLaunch >= 0 && sinceLaunch < 82) return 19;
  if (hitAge < 210) return undefined;
  if (sinceLaunch < 0) return charging || sinceLaunch >= -80 ? 18 : 17;
  return sinceLaunch < 210 ? 20 : 21;
}

export function heroFrame(distance: number | null, attackAge: number, ranged: boolean,
  stage: ReplayCast["stage"] | undefined, castAge: number, hitAge: number, style?: Strike, dodge = 0): number {
  // O disparo acompanha a saída do projétil. O contato corpo a corpo
  // permanece no instante do evento, inclusive ao receber um golpe junto.
  const age = ranged ? attackAge + projectileLeadMs : attackAge;
  const attacking = attackAge >= -attackLeadMs && age < attackRecoveryMs;
  if (attacking && age >= 0 && age < 82) return style === "shield" ? specialFrame + 3 : 12;
  if (hitAge < 210) return hitAge < 60 ? 22 : hitAge < 135 ? 23 : 24;
  if (dodge > 0.1) return specialFrame + (dodge > 0.78 ? 2 : dodge > 0.4 ? 1 : 0);
  if (attacking) {
    if (style === "heavy") {
      if (age < 0) return age < -310 ? 9 : age < -72 ? 10 : 11;
      if (age < 240) return age < 118 ? 12 : 13;
    }
    if (style === "shield") {
      if (age < 0) return specialFrame + (age < -320 ? 0 : age < -165 ? 1 : 2);
      if (age < 220 || distance === null) return specialFrame + (age < 96 ? 3 : age < 190 ? 4 : age < 300 ? 5 : 6);
    }
    if (ranged && age < 0) return age < -100 ? 9 : age < -50 ? 10 : 11;
    if (distance === null || (age >= -120 && age < 172)) return spriteMotionFrame(null, age);
  } else if (stage === "start") {
    return castAge < 110 ? 16 : castAge < 220 ? 17 : 18;
  } else if (stage === "complete" && castAge < 360 && attackAge === Infinity) {
    return castAge < 100 ? 19 : castAge < 230 ? 20 : 21;
  }
  return distance === null ? 0 : 1 + walkFrame(distance);
}
