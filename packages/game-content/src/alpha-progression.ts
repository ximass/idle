import { freezeFixture } from "./experimental.js";

// D-351 mantém o ponto inicial. Os preços de redefinição (D-045) são experimentais.
export const alphaProgression = freezeFixture({
	initialSkillPoints: 1,
	reset: {
		attributes: { baseGold: 20n, goldPerPoint: 2n },
		skills: { baseGold: 20n, goldPerPoint: 5n },
	},
} as const);
