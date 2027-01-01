import type {
  ActionSkillDefinition, ClassId, CombatContent, EffectDefinition, GameRules, SkillDefinition, SkillLoadout, WeaponFamily,
} from "@medieval-rpg/game-types";
import { MAX_SKILL_RANK } from "@medieval-rpg/game-types";
import { freezeFixture } from "./experimental.js";
import { damage, modifier, periodic, reduction } from "./mvp-combat-skills.js";
import { type MvpSkillIdentity, mvpSkillCatalog } from "./mvp-skills.js";
import { soloReferenceBuilds } from "./solo-reference.js";
import { unifiedContent, unifiedRules } from "./unified-skills.js";

// Reformulação experimental das habilidades (`docs/habilidades-em-area.md`): toda classe tem uma ativa com dano em
// área. Só o simulador usa estas definições; a API usa um catálogo próprio.
const contentVersion = "0.1.0-experimental.17";

/** Habilidades que saem de `mvp-skills-3` e as que ocupam o lugar delas, no mesmo tipo. */
const replacements: Readonly<Record<string, { readonly id: string; readonly name: string; readonly specializationId?: string }>> = {
  "double-shot": { id: "arrow-rain", name: "Chuva de Flechas" },
  "trap-field": { id: "deadly-trap", name: "Armadilha Mortal" },
  "ice-prison": { id: "flame-burst", name: "Explosão Flamejante", specializationId: "fire" },
  blizzard: { id: "absolute-zero", name: "Zero Absoluto" },
  "weakening-toxin": { id: "toxic-cloud", name: "Nuvem Tóxica" },
  epidemic: { id: "fatal-venom", name: "Peçonha Fatal" },
};

export function areaVariantId(id: string): string {
  return replacements[id]?.id ?? id;
}

function replaceIdentity(skill: MvpSkillIdentity): MvpSkillIdentity {
  const next = replacements[skill.id];
  if (next === undefined) return skill;
  const { id, name, specializationId = skill.owner.specializationId } = next;
  return { ...skill, id, name, owner: { ...skill.owner, specializationId } };
}

export const areaSkillCatalog = freezeFixture({
  version: "mvp-skills-4",
  skills: mvpSkillCatalog.skills.map(replaceIdentity),
});

interface ActionSetup {
  readonly target: ActionSkillDefinition["target"];
  readonly mana: number;
  readonly maxMpCostBps?: number;
  readonly cooldownMs: number;
  readonly castTimeMs?: number;
  readonly weapon?: WeaponFamily;
}

function action(
  id: string, setup: ActionSetup, effects: (rank: number) => readonly EffectDefinition[],
): ActionSkillDefinition {
  const entry = areaSkillCatalog.skills.find((skill) => skill.id === id && skill.kind === "active");
  if (entry === undefined) throw new RangeError(`Habilidade fora do catálogo: ${id}.`);
  return {
    id, kind: "active", owner: entry.owner, target: setup.target, requiredLevel: 1,
    ...(setup.weapon === undefined ? {} : { allowedWeaponFamilies: [setup.weapon] }),
    ranks: Array.from({ length: MAX_SKILL_RANK }, (_, index) => ({
      manaCost: { flat: setup.mana, maxMpCostBps: setup.maxMpCostBps ?? 0 },
      cooldownMs: setup.cooldownMs,
      castTimeMs: setup.castTimeMs ?? 0,
      effects: effects(index + 1),
    })),
  };
}

const stun = (durationMs: number): EffectDefinition => ({ kind: "control", control: "stun", durationMs });
const weakenHealing = (reductionBps: number, durationMs: number): EffectDefinition =>
  ({ kind: "reduction", reduction: reduction("healing-received", reductionBps), durationMs });

/**
 * Dano em área: sempre há uma parte imediata, para que o golpe não se perca quando o alvo cai antes do fim do efeito
 * periódico. O dano por alvo é menor que o de uma ativa de um alvo; o ganho vem da quantidade de inimigos.
 */
const areaActives = [
  action("whirlwind", { target: "all-enemies", mana: 7, cooldownMs: 7_000 }, (rank) => [
    damage("physical", 2 * rank, 10_000),
  ]),
  action("arrow-rain", { target: "all-enemies", mana: 7, cooldownMs: 7_000, weapon: "bow" }, (rank) => [
    damage("physical", rank, 3_500), damage("physical", rank, 3_500), damage("physical", rank, 3_500),
  ]),
  action("flame-burst", { target: "all-enemies", mana: 8, cooldownMs: 7_000, castTimeMs: 300, weapon: "staff" }, (rank) => [
    damage("magic", 2 * rank, 6_000), periodic(damage("magic", 1, 700, "burn"), 3),
  ]),
  action("toxic-cloud", { target: "all-enemies", mana: 7, cooldownMs: 7_000, weapon: "dagger" }, (rank) => [
    damage("physical", 2 * rank, 7_500, "poison"), periodic(damage("physical", 1, 1_000, "poison"), 4),
    weakenHealing(1_000 + 200 * rank, 4_000),
  ]),
  action("divine-flame", { target: "all-enemies", mana: 7, cooldownMs: 7_000 }, (rank) => [
    damage("magic", 2 * rank, 4_500, "holy"), periodic(damage("magic", 1, 500, "holy"), 3),
  ]),
  action("divine-hammer", { target: "all-enemies", mana: 8, cooldownMs: 7_000 }, (rank) => [
    damage("magic", 3 * rank, 8_000, "holy"),
  ]),
];

/** IDs das ativas com dano em área, uma por classe. */
export const offensiveAreaSkillIds: readonly string[] = areaActives.map(({ id }) => id);

/** Ativas de um alvo recalibradas: rendiam menos que o básico (Lança de Gelo) ou deixavam a classe atrás no chefe. */
const singleTargetActives = [
  action("ice-lance", { target: "enemy", mana: 6, cooldownMs: 6_000 }, (rank) => [
    damage("magic", 2 * rank, 11_000), modifier("attackSpeedBonusBps", -300 * rank, 3_000),
  ]),
  action("righteous-strike", { target: "enemy", mana: 5, cooldownMs: 5_000 }, (rank) => [
    damage("physical", 2 * rank, 15_000),
  ]),
];

const singleTargetSpells = [
  action("devastating-charge", { maxMpCostBps: 1_500, target: "enemy", mana: 14, cooldownMs: 38_000 }, (rank) => [
    damage("physical", 6 * rank, 20_000), { kind: "interrupt" }, stun(700 + 100 * rank),
  ]),
  action("deadly-trap", { maxMpCostBps: 1_500, target: "enemy", mana: 13, cooldownMs: 38_000 }, (rank) => [
    periodic(damage("physical", 2 * rank, 5_500), 5), modifier("attackSpeedBonusBps", -1_000 - 400 * rank, 5_100),
  ]),
  action("meteor", { maxMpCostBps: 1_500, target: "enemy", mana: 15, cooldownMs: 38_000, castTimeMs: 500 }, (rank) => [
    damage("magic", 6 * rank, 20_000), periodic(damage("magic", rank, 2_500, "burn"), 4),
  ]),
  action("absolute-zero", { maxMpCostBps: 1_500, target: "enemy", mana: 14, cooldownMs: 38_000, castTimeMs: 750 }, (rank) => [
    damage("magic", 4 * rank, 16_000), stun(1_000 + 200 * rank),
  ]),
  action("fatal-venom", { maxMpCostBps: 1_500, target: "enemy", mana: 14, cooldownMs: 38_000 }, (rank) => [
    periodic(damage("physical", 2 * rank, 4_800, "poison"), 6), weakenHealing(3_000 + 500 * rank, 6_000),
  ]),
  action("celestial-wrath", { maxMpCostBps: 1_500, target: "enemy", mana: 8, cooldownMs: 36_000 }, (rank) => [
    damage("magic", 8 * rank, 24_000, "holy"),
  ]),
  // Recebe o atordoamento que era do Martelo Divino.
  action("final-judgment", { maxMpCostBps: 1_500, target: "enemy", mana: 14, cooldownMs: 34_000 }, (rank) => [
    damage("physical", 4 * rank, 10_000), damage("magic", 4 * rank, 10_000, "holy"), stun(300 + 100 * rank),
  ]),
];

const reworked = new Map<string, SkillDefinition>([...areaActives, ...singleTargetActives, ...singleTargetSpells].map((skill) => [skill.id, skill]));

export const areaSkillContent = freezeFixture<CombatContent>({
  ...unifiedContent,
  contentVersion,
  skills: unifiedContent.skills.map((skill) => {
    const next = reworked.get(areaVariantId(skill.id));
    return next ?? skill;
  }),
});

/** O motor com ondas, escala de dano da arena e a condição `enemies-at-least`. */
export const areaSkillRules = freezeFixture<GameRules>({
  ...unifiedRules,
  versions: { ...unifiedRules.versions, engineVersion: "0.1.0-experimental.9", contentVersion },
});

const area = (skillId: string): SkillLoadout["actions"][number] => ({ skillId, condition: { kind: "enemies-at-least", count: 2 } });

/** As builds de `soloReferenceBuilds` com a ativa em área só contra dois ou mais, em geral antes das outras ofensivas. */
export const areaSkillBuilds = freezeFixture({
  warrior: {
    weaponId: soloReferenceBuilds.warrior.weaponId, passives: [],
    actions: [area("whirlwind"), ...soloReferenceBuilds.warrior.actions.filter(({ skillId }) => skillId !== "whirlwind")],
  },
  archer: {
    weaponId: soloReferenceBuilds.archer.weaponId, passives: [],
    actions: [area("arrow-rain"), ...soloReferenceBuilds.archer.actions.filter(({ skillId }) => skillId !== "double-shot")],
  },
  mage: {
    weaponId: soloReferenceBuilds.mage.weaponId, passives: [],
    // A Bola de Fogo vem antes: derrubar um alvo por vez protege melhor o Mago que espalhar o dano.
    actions: [soloReferenceBuilds.mage.actions[0], soloReferenceBuilds.mage.actions[1], area("flame-burst")],
  },
  rogue: {
    weaponId: soloReferenceBuilds.rogue.weaponId, passives: [],
    actions: [soloReferenceBuilds.rogue.actions[0], area("toxic-cloud"), soloReferenceBuilds.rogue.actions[1]],
  },
  cleric: {
    weaponId: soloReferenceBuilds.cleric.weaponId, passives: [],
    actions: [soloReferenceBuilds.cleric.actions[0], area("divine-flame"), soloReferenceBuilds.cleric.actions[1]],
  },
  paladin: {
    weaponId: soloReferenceBuilds.paladin.weaponId, passives: [],
    actions: [soloReferenceBuilds.paladin.actions[0], area("divine-hammer"), soloReferenceBuilds.paladin.actions[1]],
  },
} satisfies Record<ClassId, SkillLoadout & { readonly weaponId: string }>);
