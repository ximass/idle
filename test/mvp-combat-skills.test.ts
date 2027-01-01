import { expect, test } from "vitest";
import {
	createScenario,
	mvpBuildScenarioIds,
	mvpStarterScenarioIds,
} from "../apps/simulator/src/scenarios.js";
import {
	alphaProgression,
	mvpAlphaContent,
	mvpAlphaRules,
	mvpCombatContent,
	mvpCombatRules,
	legacySkillCatalog,
	soloReferenceRules,
} from "../packages/game-content/src/index.js";
import {
	advanceCombat,
	availableSkillPoints,
	calculateManaCost,
	resumeCombat,
	simulate,
	validateCombatBuild,
	validateCombatContent,
} from "../packages/game-engine/src/index.js";
import type {
	CharacterSnapshot,
	ClassId,
	EquippedAction,
	GameRules,
	PveSoloInput,
	PveTrioInput,
	SimulationInput,
} from "../packages/game-types/src/index.js";

function encounter(classId: ClassId, variant = 1): PveSoloInput {
	const { input } = createScenario(`pve-mvp-build-${classId}-${variant}`);
	if (!("mode" in input) || input.mode !== "pve-solo")
		throw new Error("Cenário solo ausente.");
	return input;
}

function action(skillId: string, rank = 1): EquippedAction {
	return { skillId, rank, condition: { kind: "always" } };
}

function player(
	classId: ClassId,
	actions: readonly EquippedAction[],
	passives: readonly string[] = [],
): CharacterSnapshot {
	const [player] = encounter(classId).players;
	return {
		...player,
		build: {
			...player.build,
			actions,
			passives: passives.map((skillId) => ({ skillId, rank: 5 })),
		},
	};
}

const rules: GameRules = {
	...mvpCombatRules,
	hit: { baseChanceBps: 10_000, minChanceBps: 10_000, maxChanceBps: 10_000 },
	critical: { baseChanceBps: 0, maxChanceBps: 0, damageMultiplierBps: 10_000 },
};
const [wolf] = encounter("warrior").enemies;
const target = {
	...wolf,
	build: { ...wolf.build, actions: [] },
	secondaryStats: {
		...wolf.secondaryStats,
		maxHp: 10_000,
		physicalAttack: 0,
		blockChanceBps: 0,
	},
	resources: { ...wolf.resources, hp: 10_000 },
};
const options = { trace: true } as const;

test.each(mvpStarterScenarioIds)("usa o ponto inicial da Alpha em %s", (id) => {
	const { input, rules, content } = createScenario(id);
	if (!("mode" in input) || input.mode !== "pve-solo")
		throw new Error("Referência inicial ausente.");
	const [starter] = input.players;
	expect(starter.level).toBe(1);
	expect(starter.build.actions).toHaveLength(1);
	expect(
		availableSkillPoints(
			starter.level,
			starter.build.actions,
			alphaProgression.initialSkillPoints,
		),
	).toBe(0);
	validateCombatBuild(starter.build, content, starter.level, starter.classId);
	expect(simulate(input, rules, content).status).toBe("completed");
});

test("a calibração do Clérigo usa conteúdo novo e preserva o custo do cenário histórico", () => {
	const id = "pve-mvp-build-cleric-2";
	const baseline = createScenario(id);
	const current = createScenario(id, {
		contentVersion: mvpAlphaContent.contentVersion,
	});
	expect(baseline.content.contentVersion).toBe(mvpCombatContent.contentVersion);
	expect(current.rules.versions).toEqual(mvpAlphaRules.versions);
	const definitionAtRankOne = (
		content: typeof mvpCombatContent,
		skillId: string,
	) => {
		const definition = content.skills.find(({ id }) => id === skillId);
		if (
			definition === undefined ||
			definition.kind === "passive" ||
			definition.ranks[0] === undefined
		)
			throw new Error("Definição de rank ausente.");
		return definition.ranks[0];
	};
	expect(
		calculateManaCost(
			definitionAtRankOne(current.content, "celestial-wrath").manaCost,
			125,
		),
	).toBe(27);
	expect(
		calculateManaCost(
			definitionAtRankOne(baseline.content, "celestial-wrath").manaCost,
			125,
		),
	).toBe(33);
	expect(
		definitionAtRankOne(current.content, "holy-judgment").effects[0],
	).toMatchObject({
		powerMultiplierBps: 13_000,
	});
	expect(
		definitionAtRankOne(baseline.content, "holy-judgment").effects[0],
	).toMatchObject({
		powerMultiplierBps: 11_000,
	});
});

function simulateTrace(input: SimulationInput, content = mvpCombatContent) {
	const result = simulate(input, rules, content, options);
	if (result.status !== "completed") throw new Error(result.message);
	return result.trace ?? [];
}

test("executa as 60 identidades aprovadas somente no novo conjunto de versões", () => {
	const definitions = mvpCombatContent.skills.filter(
		({ owner }) => owner.kind === "class",
	);
	expect(definitions).toHaveLength(60);
	for (const { id, kind, owner } of legacySkillCatalog.skills) {
		expect(
			definitions.find((definition) => definition.id === id),
		).toMatchObject({ kind, owner });
	}
	expect(() =>
		validateCombatContent(mvpCombatContent, mvpCombatRules),
	).not.toThrow();
	expect(() =>
		validateCombatContent(mvpCombatContent, {
			...soloReferenceRules,
			versions: {
				...soloReferenceRules.versions,
				contentVersion: mvpCombatContent.contentVersion,
			},
		}),
	).toThrow(/incompatível com a versão|alvo desconhecido/);
});

test.each(mvpBuildScenarioIds)(
	"valida a build histórica com o orçamento atual do nível 25 em %s",
	(id) => {
		const { input } = createScenario(id);
		if (!("mode" in input) || input.mode !== "pve-solo")
			throw new Error("Cenário solo ausente.");
		const [character] = input.players;
		const { build, level, classId } = character;
		expect(build.passives).toHaveLength(2);
		expect(build.actions).toHaveLength(4);
		expect(
			availableSkillPoints(25, [...build.actions, ...build.passives], alphaProgression.initialSkillPoints),
		).toBe(0);
		validateCombatBuild(build, mvpCombatContent, level, classId);
		const equipped = build.actions[0];
		const ultimate = mvpCombatContent.skills.find(
			({ id }) => id === equipped?.skillId,
		);
		if (ultimate?.kind !== "ultimate")
			throw new Error("Suprema de referência ausente.");
		expect(() =>
			validateCombatBuild(build, mvpCombatContent, 6, classId),
		).toThrow(/nível insuficiente/);
		const [rank] = ultimate.ranks;
		if (rank === undefined) throw new Error("Rank de referência ausente.");
		const withUltimate = {
			...character,
			build: { ...build, actions: [action(ultimate.id)] },
		};
		const duel: PveSoloInput = {
			...input,
			players: [withUltimate],
			enemies: [target],
			maxDurationMs: 42_000,
		};
		const trace = simulateTrace(duel);
		const starts = trace.filter(
			(event) =>
				event.kind === "skill" &&
				event.stage === "start" &&
				event.skillId === ultimate.id,
		);
		expect(starts[0]).toMatchObject({
			manaCost:
				rank.manaCost.flat + Math.ceil(character.secondaryStats.maxMp * 0.15),
		});
		expect(trace).toContainEqual(
			expect.objectContaining({
				kind: "skill",
				stage: "complete",
				skillId: ultimate.id,
			}),
		);
		const first = starts[0];
		if (first === undefined) throw new Error("Suprema não iniciada.");
		expect(starts).toHaveLength(2);
		expect(
			starts.slice(1).every(({ atMs }) => atMs >= first.atMs + rank.cooldownMs),
		).toBe(true);
		const withoutMana = {
			...withUltimate,
			secondaryStats: { ...character.secondaryStats, manaRegenBpsPerSecond: 0 },
			resources: { ...character.resources, mp: 0 },
		};
		const fallback = simulateTrace({
			...duel,
			players: [withoutMana] as const,
			maxDurationMs: first.atMs + 1,
		});
		expect(fallback).toContainEqual(
			expect.objectContaining({
				kind: "basic-attack",
				attackerId: character.id,
			}),
		);
	},
);

test.each(["divine-miracle", "consecration", "holy-bastion", "redemption"])(
	"%s inclui o conjurador em solo e somente aliados vivos em trio",
	(skillId) => {
		const classId =
			skillId === "divine-miracle" || skillId === "consecration"
				? "cleric"
				: "paladin";
		const caster = player(classId, [action(skillId)]);
		const warrior = player("warrior", []);
		const dead = player("rogue", []);
		const living = { ...warrior, resources: { ...warrior.resources, hp: 50 } };
		const defeated = { ...dead, resources: { ...dead.resources, hp: 0 } };
		const solo: PveSoloInput = {
			...encounter(classId),
			players: [caster],
			enemies: [target],
			maxDurationMs: 2_000,
		};
		const trio: PveTrioInput = {
			...solo,
			mode: "pve-trio",
			players: [caster, living, defeated],
		};
		const recipients = (input: PveSoloInput | PveTrioInput) =>
			new Set(
				simulateTrace(input).flatMap((event) =>
					(event.kind === "heal" || event.kind === "status") &&
					event.skillId === skillId
						? [event.targetId]
						: [],
				),
			);
		expect(recipients(solo)).toEqual(new Set([caster.id]));
		expect(recipients(trio)).toEqual(new Set([caster.id, living.id]));
	},
);

test("aplica Comandante até o nocaute da origem e restaura o trio nesse estado", () => {
	const warrior = player("warrior", [], ["commander"]);
	const mage = player("mage", []);
	const cleric = player("cleric", []);
	const foe = {
		...target,
		secondaryStats: { ...target.secondaryStats, physicalAttack: 50 },
	};
	const input: PveTrioInput = {
		...encounter("warrior"),
		mode: "pve-trio",
		enemies: [foe],
		maxDurationMs: 8_000,
		players: [
			{ ...warrior, resources: { ...warrior.resources, hp: 1 } },
			{ ...mage, position: "middle" },
			{ ...cleric, position: "rear" },
		],
	};
	const trace = simulateTrace(input);
	const plain = simulateTrace({
		...input,
		players: [
			{ ...input.players[0], build: { ...warrior.build, passives: [] } },
			input.players[1],
			input.players[2],
		] as const,
	});
	const hits = (events: typeof trace) =>
		events.flatMap((event) =>
			event.kind === "basic-attack" && event.attackerId === foe.id
				? [event]
				: [],
		);
	const originalHits = hits(trace);
	const plainHits = hits(plain);
	expect(originalHits[0]?.resolvedDamage).toBeLessThan(
		plainHits[0]?.resolvedDamage ?? 0,
	);
	expect(originalHits[1]).toMatchObject({ targetId: mage.id });
	expect(originalHits[1]?.resolvedDamage).toBe(plainHits[1]?.resolvedDamage);
	assertResumes(input, (originalHits[0]?.atMs ?? 0) + 1);
});

test("fortalece queimaduras e preserva resíduos e efeitos no checkpoint", () => {
	const mage = player(
		"mage",
		[action("meteor"), action("fireball")],
		["combustion"],
	);
	const input = {
		...encounter("mage"),
		players: [mage] as const,
		enemies: [target] as const,
		maxDurationMs: 10_000,
	};
	const firstDamage = (snapshot: CharacterSnapshot) =>
		simulateTrace({ ...input, players: [snapshot] as const }).flatMap(
			(event) =>
				event.kind === "skill-damage" && event.skillId === "meteor"
					? [event.resolvedDamage]
					: [],
		);
	const [impact, firstTick] = firstDamage(mage);
	const [plainImpact, plainTick] = firstDamage({
		...mage,
		build: { ...mage.build, passives: [] },
	});
	expect(impact).toBe(plainImpact);
	expect(firstTick).toBeGreaterThan(plainTick ?? 0);
	assertResumes(input, 4_100);
});

test("Toxina reduz a cura e Redenção dissipa a redução para os aliados vivos", () => {
	const rogue = player("rogue", [action("weakening-toxin")]);
	const protector = player("paladin", [action("redemption")]);
	const paladin = {
		...protector,
		secondaryStats: { ...protector.secondaryStats, maxHp: 450 },
	};
	const cleric = player("cleric", [action("heal")]);
	const archer = { ...player("archer", []), position: "rear" as const };
	const warrior = player("warrior", []);
	const mage = player("mage", []);
	const content = {
		...mvpCombatContent,
		weapons: mvpCombatContent.weapons.map((weapon) => ({
			...weapon,
			baseAttackIntervalMs:
				weapon.id === rogue.build.weaponId
					? 1_000
					: weapon.id === paladin.build.weaponId
						? 2_650
						: weapon.id === cleric.build.weaponId
							? 1_400
							: 1_300,
		})),
	};
	const input = {
		seed: "m3.02-toxin",
		versions: rules.versions,
		mode: "pvp-trio",
		maxDurationMs: 3_000,
		attackers: [rogue, mage, warrior],
		defenders: [paladin, { ...cleric, position: "middle" }, archer],
	} as const;
	const trace = simulateTrace(input, content);
	const plain = simulateTrace(
		{
			...input,
			attackers: [
				{ ...rogue, build: { ...rogue.build, actions: [] } },
				mage,
				warrior,
			],
		},
		content,
	);
	expect(trace).toContainEqual(
		expect.objectContaining({
			kind: "status",
			change: "applied",
			skillId: "weakening-toxin",
			targetId: paladin.id,
		}),
	);
	expect(trace).toContainEqual(
		expect.objectContaining({
			kind: "status",
			change: "dispelled",
			skillId: "weakening-toxin",
			targetId: paladin.id,
		}),
	);
	const healing = (events: typeof trace) =>
		events.flatMap((event) =>
			event.kind === "heal" && event.targetId === paladin.id
				? [event.effectiveHealing + event.overheal]
				: [],
		);
	expect(healing(trace)[0]).toBeLessThan(healing(plain)[0] ?? 0);
	expect(
		simulateTrace(
			{ ...input, attackers: input.defenders, defenders: input.attackers },
			content,
		),
	).toEqual(trace);
	assertResumes(input, 1_200, content);
});

test("Sobrevivente protege somente abaixo do limiar, e Pureza protege dos ticks", () => {
	const archer = player("archer", [], ["survivor"]);
	const safeHp = 200;
	const foe = {
		...target,
		secondaryStats: { ...target.secondaryStats, physicalAttack: 50 },
	};
	const firstHit = (hp: number) => {
		const snapshot = {
			...archer,
			secondaryStats: { ...archer.secondaryStats, maxHp: 500 },
			resources: { ...archer.resources, hp },
		};
		return simulateTrace({
			...encounter("archer"),
			players: [snapshot] as const,
			enemies: [foe] as const,
			maxDurationMs: 2_000,
		}).flatMap((event) =>
			event.kind === "basic-attack" && event.attackerId === foe.id
				? [event.resolvedDamage]
				: [],
		)[0];
	};
	expect(firstHit(safeHp - 1)).toBeLessThan(firstHit(safeHp) ?? 0);
	expect(firstHit(safeHp)).toBe(firstHit(safeHp + 1));

	const paladin = player("paladin", [], ["purity"]);
	const wolfWithRend = { ...foe, build: wolf.build };
	const base = encounter("paladin");
	const damage = (snapshot: CharacterSnapshot) =>
		simulateTrace({
			...base,
			players: [snapshot] as const,
			enemies: [wolfWithRend] as const,
			maxDurationMs: 6_000,
		});
	const withPurity = damage(paladin);
	const withoutPurity = damage({
		...paladin,
		build: { ...paladin.build, passives: [] },
	});
	const firstDamage = (
		trace: typeof withPurity,
		kind: "skill-damage" | "basic-attack",
	) =>
		trace.flatMap((event) =>
			event.kind === kind && event.attackerId === wolf.id
				? [event.resolvedDamage]
				: [],
		)[0];
	expect(firstDamage(withPurity, "skill-damage")).toBeLessThan(
		firstDamage(withoutPurity, "skill-damage") ?? 0,
	);
	expect(firstDamage(withPurity, "basic-attack")).toBe(
		firstDamage(withoutPurity, "basic-attack"),
	);
});

test("Investida Devastadora interrompe todas as conjurações inimigas em curso", () => {
	const warrior = player("warrior", [action("devastating-charge")]);
	const caster = { ...target, build: wolf.build };
	const enemyRear = { ...caster, id: "rear-wolf", position: "rear" as const };
	const content = {
		...mvpCombatContent,
		weapons: mvpCombatContent.weapons.map((weapon) =>
			weapon.id === caster.build.weaponId
				? { ...weapon, baseAttackIntervalMs: 900 }
				: weapon,
		),
	};
	const trace = simulateTrace(
		{
			...encounter("warrior"),
			players: [warrior] as const,
			enemies: [caster, enemyRear] as const,
			maxDurationMs: 2_100,
		},
		content,
	);
	const interrupted = trace.flatMap((event) =>
		event.kind === "skill" && event.stage === "interrupted"
			? [event.actorId]
			: [],
	);
	expect(new Set(interrupted)).toEqual(new Set([caster.id, enemyRear.id]));
});

test("Redenção reduz a duração de um controle posterior e o status retoma após o corte", () => {
	const paladin = player("paladin", [action("redemption")]);
	const caster = { ...target, build: wolf.build };
	const content = {
		...mvpCombatContent,
		skills: mvpCombatContent.skills.map((skill) =>
			skill.id === "wolf-rend" && skill.kind === "active"
				? {
						...skill,
						ranks: skill.ranks.map((rank) => ({
							...rank,
							effects: [
								{ kind: "control", control: "stun", durationMs: 1_000 },
							] as const,
						})),
					}
				: skill,
		),
	};
	const input: PveSoloInput = {
		...encounter("paladin"),
		players: [paladin],
		enemies: [caster],
		maxDurationMs: 5_000,
	};
	const trace = simulateTrace(input, content);
	expect(trace).toContainEqual(
		expect.objectContaining({
			kind: "status",
			skillId: "wolf-rend",
			change: "applied",
			durationMs: 700,
		}),
	);
	assertResumes(input, 2_200, content);
});

function assertResumes(
	input: SimulationInput,
	atMs: number,
	content = mvpCombatContent,
) {
	const partial = advanceCombat(input, rules, content, atMs, options);
	if (partial.status !== "in-progress") throw new Error("Checkpoint ausente.");
	const resumed = resumeCombat(
		JSON.parse(JSON.stringify(partial.checkpoint)),
		rules,
		content,
		undefined,
		options,
	);
	if (resumed.status !== "completed") throw new Error("Retomada incompleta.");
	const whole = simulate(input, rules, content, options);
	expect({
		...resumed,
		trace: [...(partial.trace ?? []), ...(resumed.trace ?? [])],
	}).toEqual(whole);
	const { trace, ...withoutTrace } = resumed;
	expect(trace).toBeDefined();
	expect(simulate(input, rules, content)).toEqual(withoutTrace);
}
