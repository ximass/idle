import {
	BPS_SCALE,
	type CombatReduction,
	type DamageTag,
} from "@medieval-rpg/game-types";
import {
	combatAllies,
	type CombatantState,
	type CombatState,
} from "./combat-state.js";
import { bpsScale } from "./numeric.js";

export function damageBonusBps(
	source: CombatantState,
	tag: DamageTag | undefined,
): number {
	return source.damageBonuses.reduce(
		(sum, rule) => sum + (rule.tag === tag ? rule.bonusBps : 0),
		0,
	);
}

export function combatReductionBps(
	state: CombatState,
	target: CombatantState,
	appliesTo: CombatReduction["appliesTo"],
	periodic = false,
): number {
	const matches = (reduction: CombatReduction) =>
		reduction.appliesTo === appliesTo ||
		(periodic &&
			appliesTo === "damage-taken" &&
			reduction.appliesTo === "periodic-damage-taken");
	let total = 0;
	for (const source of combatAllies(state, target)) {
		if (source.hp === 0) continue;
		for (const { reduction, target: scope, belowHpBps } of source.reductions) {
			if (source !== target && scope !== "all-allies") continue;
			if (
				belowHpBps !== undefined &&
				BigInt(target.hp) * bpsScale >=
					BigInt(target.stats.maxHp) * BigInt(belowHpBps)
			)
				continue;
			if (matches(reduction)) total += reduction.reductionBps;
		}
	}
	for (const { effect } of target.statuses.values()) {
		if (effect.kind === "reduction" && matches(effect.reduction))
			total += effect.reduction.reductionBps;
	}
	return Math.min(BPS_SCALE, total);
}
