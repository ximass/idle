import type { ClassId } from "@medieval-rpg/contracts";

// 0 é a base aprovada, 1–31 pertencem a passos, ataques e defesas.
const firstRest = 32;
export const isRestFrame = (frame: number) => Number.isInteger(frame) && frame >= firstRest && frame < firstRest + 3;
type Key = readonly [torso: number, arm: number, grip: number, guard: number];
type Cycle = readonly [period: number, inhale: Key, rise: Key, settle: Key];
const heroes: Record<ClassId, Cycle> = {
  // Tronco e capa giram da cintura; o braço ajusta a arma sem mover as botas.
  warrior: [2460, [-1,-2,-2,-1], [-2,-4,-5,-2], [1,2,3,1]],
  paladin: [3100, [-1,1,1,-2], [-2,2,3,-4], [1,-1,-2,1]],
  rogue:   [1890, [1,-2,2,0], [3,-4,5,0], [-1,2,-3,0]],
  archer:  [2750, [-1,-2,1,0], [-2,-5,2,0], [1,1,-2,0]],
  mage:    [3550, [-1,-3,-1,0], [-3,-6,-3,0], [1,2,1,0]],
  cleric:  [3280, [1,-2,-2,0], [2,-4,-4,0], [-1,1,2,0]],
};

// Reaplica-se no seek só com o relógio do replay. O ID quebra a sincronia
// de inimigos iguais sem depender de Math.random ou do tempo de parede.
function phaseOf(id: string, period: number, atMs: number): number {
  let seed = 0;
  for (let i = 0; i < id.length; i++) seed = Math.imul(seed, 31) + id.charCodeAt(i) | 0;
  const offset = (Math.imul(seed, 2654435761) >>> 0) % period;
  return ((Math.max(0, atMs) + offset) % period) / period;
}

function restFrame(phase: number) {
  if (phase < 0.15 || phase >= 0.90) return 0;
  if (phase < 0.28 || (phase >= 0.48 && phase < 0.61)) return firstRest;
  if (phase < 0.48) return firstRest + 1;
  if (phase < 0.69) return 0;
  return firstRest + 2;
}

export function heroRestFrame(id: ClassId, fighterId: string, atMs: number): number {
  return restFrame(phaseOf(fighterId, heroes[id][0], atMs));
}
export function heroRestPose(id: ClassId, frame: number) {
  if (!isRestFrame(frame)) return undefined;
  const [, breathe, rise, settle] = heroes[id];
  const [torsoAngle, armAngle, weaponAngle, guardAngle] = frame === firstRest ? breathe : frame === firstRest + 1 ? rise : settle;
  return { torsoAngle, armAngle, weaponAngle, guardAngle, guardPush: 0 };
}

export type RestAnatomy = "snout" | "guard" | "spider" | "spirit" | "tree";
const species: Readonly<Record<string, readonly [RestAnatomy, number] | undefined>> = {
  "wild-wolf": ["snout", 1870], "den-wolf": ["snout", 1870], "wild-boar": ["snout", 2270],
  "bristleback-boar": ["snout", 2140], "ancient-tusk": ["snout", 3120], "forest-bear": ["snout", 2940],
  "bandit-lurker": ["guard", 2180], "outlaw-captain": ["guard", 2840], "bone-warden": ["guard", 3780],
  "giant-spider": ["spider", 2460], "veiled-weaver": ["spider", 2640],
  "wandering-wisp": ["spirit", 2050], "grieving-banshee": ["spirit", 3700], "hollow-oak-guardian": ["tree", 4140],
};
export function monsterAnatomy(id: string): RestAnatomy | undefined {
  return species[id]?.[0];
}
export function monsterRestFrame(id: string | null, fighterId: string, atMs: number): number {
  const profile = id === null ? undefined : species[id];
  return profile ? restFrame(phaseOf(fighterId, profile[1], atMs)) : 0;
}

// Amostra a silhueta original em pixels inteiros; os apoios não sofrem
// translação. x e y são proporcionais à arte sem a margem da folha.
export function monsterRestOffset(anatomy: RestAnatomy, frame: number, x: number, y: number): readonly [number, number] {
  if (!isRestFrame(frame) || y >= 0.76) return [0, 0];
  const lift = Math.min(1, Math.max(0, (0.76 - y) / 0.47));
  const beat = frame === firstRest ? 0.48 : frame === firstRest + 1 ? 1 : -0.58;
  const n = (value: number) => Math.round(value * beat * lift) || 0;
  switch (anatomy) {
    case "snout": {
      // Fareja e torna a erguer o focinho sem arrastar a garupa.
      const snout = Math.min(1, Math.max(0, (0.63 - x) / 0.42));
      return [n(-2 * snout), n(2.5 * snout - 0.8)];
    }
    case "guard": return [n(1.8 * (0.95 - x)), n(-1.4)];
    case "spider": return [n((x - 0.5) * 4), n(-2.4)];
    case "spirit": return [n(2.5 * Math.cos(y * 3.3)), n(-2)];
    case "tree": return [n((0.42 - x) * 5), n(1.5 * Math.abs(2 * x - 1))];
  }
}
