import {
	type ActionSkillDefinition,
	type CombatContent,
	type CombatReduction,
	type DamageTag,
	type DirectEffect,
	type EffectDefinition,
	type GameRules,
	MAX_SKILL_RANK,
	type PassiveRule,
	type PassiveSkillDefinition,
	type PveActivityRules,
	type SkillDefinition,
	type StatName,
	type TimedEffect,
} from "@medieval-rpg/game-types";
import { freezeFixture } from "./experimental.js";
import { legacySkillCatalog } from "./mvp-skills.js";
import {
	soloReferenceActivityRules,
	soloReferenceBuilds,
	soloReferenceContent,
	soloReferenceRules,
} from "./solo-reference.js";

function ranks<T>(define: (rank: number) => T): readonly T[] {
	return Array.from({ length: MAX_SKILL_RANK }, (_, index) =>
		define(index + 1),
	);
}

function identity(id: string, kind: SkillDefinition["kind"]) {
	const entry = legacySkillCatalog.skills.find(
		(skill) => skill.id === id && skill.kind === kind,
	);
	if (entry === undefined)
		throw new RangeError(`Habilidade fora do catálogo MVP: ${id}.`);
	return entry.owner;
}

function passive(
	id: string,
	rule: (rank: number) => PassiveRule,
): PassiveSkillDefinition {
	return {
		id,
		owner: identity(id, "passive"),
		kind: "passive",
		requiredLevel: 1,
		ranks: ranks((rank) => ({ rules: [rule(rank)] })),
	};
}

interface ActionTiming {
	readonly mana: number;
	readonly cooldownMs: number;
	readonly castTimeMs?: number;
	readonly weaponId?: string;
}

function action(
	kind: "active" | "ultimate",
	id: string,
	target: ActionSkillDefinition["target"],
	timing: ActionTiming,
	effects: (rank: number) => readonly EffectDefinition[],
): ActionSkillDefinition {
	const ultimate = kind === "ultimate";
	return {
		id,
		kind,
		owner: identity(id, kind),
		target,
		requiredLevel: ultimate ? 7 : 1,
		...(timing.weaponId === undefined
			? {}
			: { allowedWeaponIds: [timing.weaponId] }),
		ranks: ranks((rank) => ({
			manaCost: { flat: timing.mana, maxMpCostBps: ultimate ? 1_500 : 0 },
			cooldownMs: timing.cooldownMs,
			castTimeMs: timing.castTimeMs ?? 0,
			effects: effects(rank),
		})),
	};
}

function stat(stat: StatName, amount: number) {
	return { kind: "flat", stat, amount } as const;
}

export function modifier(
	statName: StatName,
	amount: number,
	durationMs: number,
): TimedEffect {
	return {
		kind: "modifier",
		modifier: stat(statName, amount),
		durationMs,
		polarity: amount > 0 ? "beneficial" : "harmful",
	};
}

export function reduction(
	appliesTo: CombatReduction["appliesTo"],
	reductionBps: number,
): CombatReduction {
	return { appliesTo, reductionBps };
}

export function damage(
	damageType: "physical" | "magic",
	flatDamage: number,
	powerMultiplierBps: number,
	tag?: DamageTag,
): DirectEffect {
	return {
		kind: "damage",
		damageType,
		flatDamage,
		powerMultiplierBps,
		...(tag === undefined ? {} : { tag }),
	};
}

export function periodic(effect: DirectEffect, ticks: number): TimedEffect {
	return {
		kind: "periodic",
		effect,
		tickEveryMs: 1_000,
		durationMs: ticks * 1_000 + 100,
	};
}

const bow = soloReferenceBuilds.archer.weaponId;
const dagger = soloReferenceBuilds.rogue.weaponId;

function ultimate(
	id: string,
	target: ActionSkillDefinition["target"],
	timing: ActionTiming,
	effects: (rank: number) => readonly EffectDefinition[],
): ActionSkillDefinition {
	return action("ultimate", id, target, timing, effects);
}

// Parâmetros experimentais da Alpha. As escolhas de D-289 estão em mvp-skills.ts.
const additions = [
	passive("fury", (rank) => ({
		kind: "stat-modifier",
		modifier: stat("physicalAttack", 2 * rank),
	})),
	passive("commander", (rank) => ({
		kind: "ally-stat-modifier",
		modifier: stat("physicalDefense", 2 * rank),
	})),
	ultimate(
		"unbreakable-fortress",
		"self",
		{ mana: 10, cooldownMs: 36_000 },
		(rank) => [
			{
				kind: "reduction",
				reduction: reduction("damage-taken", 2_500 + 500 * rank),
				durationMs: 5_000,
			},
		],
	),
	ultimate(
		"berserker-rage",
		"self",
		{ mana: 11, cooldownMs: 35_000 },
		(rank) => [
			modifier("physicalAttack", 5 + 3 * rank, 6_000),
			modifier("attackSpeedBonusBps", 1_500 + 300 * rank, 6_000),
		],
	),
	ultimate(
		"devastating-charge",
		"all-enemies",
		{ mana: 14, cooldownMs: 38_000 },
		(rank) => [damage("physical", 4 * rank, 14_000), { kind: "interrupt" }],
	),

	action(
		"active",
		"snaring-trap",
		"enemy",
		{ mana: 6, cooldownMs: 8_000 },
		(rank) => [modifier("attackSpeedBonusBps", -600 - 300 * rank, 4_000)],
	),
	passive("expert-marksman", (rank) => ({
		kind: "stat-modifier",
		modifier: stat("criticalChanceBps", 400 * rank),
	})),
	passive("cadence", (rank) => ({
		kind: "stat-modifier",
		modifier: stat("attackSpeedBonusBps", 400 * rank),
	})),
	passive("survivor", (rank) => ({
		kind: "reduction",
		belowHpBps: 4_000,
		reduction: reduction("damage-taken", 700 + 300 * rank),
	})),
	ultimate(
		"ruin-arrow",
		"enemy",
		{ mana: 13, cooldownMs: 32_000, weaponId: bow },
		(rank) => [damage("physical", 8 * rank, 24_000)],
	),
	ultimate(
		"relentless-barrage",
		"self",
		{ mana: 10, cooldownMs: 34_000, weaponId: bow },
		(rank) => [modifier("attackSpeedBonusBps", 3_000 + 500 * rank, 6_000)],
	),
	ultimate(
		"trap-field",
		"all-enemies",
		{ mana: 13, cooldownMs: 38_000 },
		(rank) => [
			periodic(damage("physical", 2 * rank, 3_500), 4),
			modifier("attackSpeedBonusBps", -1_000 - 400 * rank, 4_100),
		],
	),

	passive("combustion", (rank) => ({
		kind: "damage-bonus",
		tag: "burn",
		bonusBps: 1_200 * rank,
	})),
	passive("ice-armor", (rank) => ({
		kind: "stat-modifier",
		modifier: stat("physicalDefense", 3 * rank),
	})),
	passive("arcane-flow", (rank) => ({
		kind: "stat-modifier",
		modifier: stat("manaRegenBpsPerSecond", 15 * rank),
	})),
	ultimate(
		"meteor",
		"all-enemies",
		{ mana: 15, cooldownMs: 38_000, castTimeMs: 1_000 },
		(rank) => [
			damage("magic", 5 * rank, 14_000),
			periodic(damage("magic", rank, 3_000, "burn"), 3),
		],
	),
	ultimate(
		"blizzard",
		"all-enemies",
		{ mana: 14, cooldownMs: 38_000, castTimeMs: 750 },
		(rank) => [
			periodic(damage("magic", rank, 3_000), 4),
			{ kind: "control", control: "stun", durationMs: 500 + 100 * rank },
		],
	),
	ultimate(
		"arcane-overload",
		"self",
		{ mana: 10, cooldownMs: 34_000 },
		(rank) => [modifier("magicAttack", 7 + 3 * rank, 6_000)],
	),

	action(
		"active",
		"weakening-toxin",
		"enemy",
		{ mana: 6, cooldownMs: 9_000, weaponId: dagger },
		(rank) => [
			{
				kind: "reduction",
				reduction: reduction("healing-received", 2_000 + 400 * rank),
				durationMs: 5_000,
			},
		],
	),
	passive("deadly-blade", (rank) => ({
		kind: "stat-modifier",
		modifier: stat("criticalChanceBps", 400 * rank),
	})),
	passive("toxicology", (rank) => ({
		kind: "damage-bonus",
		tag: "poison",
		bonusBps: 1_000 * rank,
	})),
	passive("survival-instinct", (rank) => ({
		kind: "reduction",
		belowHpBps: 3_500,
		reduction: reduction("damage-taken", 1_000 + 400 * rank),
	})),
	ultimate("blade-dance", "enemy", { mana: 13, cooldownMs: 32_000 }, (rank) => [
		damage("physical", 2 * rank, 7_500),
		damage("physical", 2 * rank, 7_500),
		damage("physical", 2 * rank, 7_500),
	]),
	ultimate(
		"epidemic",
		"all-enemies",
		{ mana: 14, cooldownMs: 38_000 },
		(rank) => [periodic(damage("physical", 2 * rank, 3_500, "poison"), 5)],
	),
	ultimate("shadow-veil", "self", { mana: 10, cooldownMs: 34_000 }, (rank) => [
		modifier("evasionChanceBps", 1_800 + 400 * rank, 5_000),
	]),

	passive("steadfast-faith", (rank) => ({
		kind: "stat-modifier",
		modifier: stat("healingPower", 3 * rank),
	})),
	passive("conviction", (rank) => ({
		kind: "damage-bonus",
		tag: "holy",
		bonusBps: 1_000 * rank,
	})),
	passive("harmony", (rank) => ({
		kind: "ally-stat-modifier",
		modifier: stat("manaRegenBpsPerSecond", 12 * rank),
	})),
	ultimate(
		"divine-miracle",
		"all-allies",
		{ mana: 14, cooldownMs: 38_000 },
		(rank) => [
			{ kind: "heal", flatHealing: 10 + 4 * rank, powerMultiplierBps: 13_000 },
		],
	),
	ultimate(
		"celestial-wrath",
		"all-enemies",
		{ mana: 14, cooldownMs: 36_000 },
		(rank) => [damage("magic", 6 * rank, 17_000, "holy")],
	),
	ultimate(
		"consecration",
		"all-allies",
		{ mana: 12, cooldownMs: 36_000 },
		(rank) => [
			modifier("physicalAttack", 3 + 2 * rank, 6_000),
			modifier("magicAttack", 3 + 2 * rank, 6_000),
		],
	),

	action(
		"active",
		"purify",
		"afflicted-ally",
		{ mana: 6, cooldownMs: 8_000 },
		(rank) => [{ kind: "dispel", polarity: "harmful", maxEffects: rank }],
	),
	passive("protective-aura", (rank) => ({
		kind: "ally-stat-modifier",
		modifier: stat("magicDefense", 2 * rank),
	})),
	passive("crusader", (rank) => ({
		kind: "stat-modifier",
		modifier: stat("physicalAttack", 2 * rank),
	})),
	passive("purity", (rank) => ({
		kind: "reduction",
		target: "all-allies",
		reduction: reduction("periodic-damage-taken", 600 + 300 * rank),
	})),
	ultimate(
		"holy-bastion",
		"all-allies",
		{ mana: 13, cooldownMs: 36_000 },
		(rank) => [{ kind: "barrier", amount: 20 + 6 * rank, durationMs: 5_000 }],
	),
	ultimate(
		"final-judgment",
		"enemy",
		{ mana: 14, cooldownMs: 34_000 },
		(rank) => [
			damage("physical", 4 * rank, 12_000),
			damage("magic", 4 * rank, 12_000, "holy"),
		],
	),
	ultimate(
		"redemption",
		"all-allies",
		{ mana: 12, cooldownMs: 38_000 },
		(rank) => [
			{ kind: "dispel", polarity: "harmful", maxEffects: 1 + rank },
			{
				kind: "reduction",
				reduction: reduction("control-duration", 2_500 + 500 * rank),
				durationMs: 6_000,
			},
		],
	),
] satisfies readonly SkillDefinition[];

const existingDamageTags = new Map<string, DamageTag>([
	["fireball", "burn"],
	["poisoned-blade", "poison"],
	["holy-judgment", "holy"],
	["divine-flame", "holy"],
	["divine-hammer", "holy"],
]);

function tagExistingDamage(skill: SkillDefinition): SkillDefinition {
	const tag = existingDamageTags.get(skill.id);
	if (tag === undefined || skill.kind === "passive") return skill;
	return {
		...skill,
		ranks: skill.ranks.map((rank) => ({
			...rank,
			effects: rank.effects.map((effect) => {
				if (effect.kind === "periodic" && effect.effect.kind === "damage") {
					return { ...effect, effect: { ...effect.effect, tag } };
				}
				if (tag === "holy" && effect.kind === "damage")
					return { ...effect, tag };
				return effect;
			}),
		})),
	};
}

const contentVersion = "0.1.0-experimental.8";

export const mvpCombatContent = freezeFixture<CombatContent>({
	...soloReferenceContent,
	contentVersion,
	skills: [...soloReferenceContent.skills.map(tagExistingDamage), ...additions],
});

export const mvpCombatRules = freezeFixture<GameRules>({
	...soloReferenceRules,
	versions: {
		...soloReferenceRules.versions,
		engineVersion: "0.1.0-experimental.6",
		contentVersion,
	},
});

export const mvpCombatActivityRules = freezeFixture<PveActivityRules>({
	...soloReferenceActivityRules,
	version: "pve-activity-0.1.0-experimental.5",
});
