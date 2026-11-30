import type {
	CombatContent,
	GameRules,
	LocationDefinition,
	PveActivityRules,
	SkillDefinition,
} from "@medieval-rpg/game-types";
import { freezeFixture } from "./experimental.js";
import { greenFields } from "./experimental-vertical-slice.js";
import {
	mvpCombatActivityRules,
	mvpCombatContent,
	mvpCombatRules,
} from "./mvp-combat-skills.js";

function calibrateCleric(skill: SkillDefinition): SkillDefinition {
	if (skill.kind === "ultimate" && skill.id === "celestial-wrath") {
		return {
			...skill,
			ranks: skill.ranks.map((rank) => ({
				...rank,
				manaCost: { ...rank.manaCost, flat: 8 },
			})),
		};
	}
	if (skill.kind === "active" && skill.id === "holy-judgment") {
		return {
			...skill,
			ranks: skill.ranks.map((rank) => ({
				...rank,
				effects: rank.effects.map((effect) =>
					effect.kind === "damage"
						? { ...effect, powerMultiplierBps: 13_000 }
						: effect,
				),
			})),
		};
	}
	return skill;
}

const contentVersion = "0.1.0-experimental.9";

export const mvpAlphaContent = freezeFixture<CombatContent>({
	...mvpCombatContent,
	contentVersion,
	skills: mvpCombatContent.skills.map(calibrateCleric),
});

export const mvpAlphaRules = freezeFixture<GameRules>({
	...mvpCombatRules,
	versions: { ...mvpCombatRules.versions, contentVersion },
});

export const mvpAlphaActivityRules = freezeFixture<PveActivityRules>({
	...mvpCombatActivityRules,
	version: "pve-activity-0.1.0-experimental.6",
});

export const greenFieldsParty = freezeFixture<LocationDefinition>({
	...greenFields,
	id: "green-fields-trio",
	mode: "trio",
	encounters: [
		{ ...greenFields.encounters[0], allies: ["wild-wolf", "wild-wolf"] },
		{ ...greenFields.encounters[1], allies: ["wild-wolf", "wild-wolf"] },
	],
});

export const mvpAlphaPartyRules = freezeFixture<PveActivityRules>({
	...mvpAlphaActivityRules,
	version: "pve-activity-0.1.0-experimental.7",
	termination: "party-consecutive-failures",
});
