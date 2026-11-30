import { freezeFixture } from "./experimental.js";

// Hipóteses da Alpha. D-042 define um ponto por nível ganho, e D-045 prevê redefinição paga.
export const alphaProgression = freezeFixture({
	initialSkillPoints: 1,
	reset: {
		attributes: { baseGold: 20n, goldPerPoint: 2n },
		skills: { baseGold: 20n, goldPerPoint: 5n },
	},
} as const);
