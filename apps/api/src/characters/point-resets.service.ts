import { createHash } from "node:crypto";
import type { PointResetKind, PointResetQuote } from "@medieval-rpg/contracts";
import { alphaProgression } from "@medieval-rpg/game-content";
import {
	BadRequestException,
	ConflictException,
	Inject,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { eq, sql } from "drizzle-orm";
import { ActivitiesService } from "../activities/activities.service.js";
import {
	DatabaseService,
	type DatabaseTransaction,
} from "../db/database.service.js";
import {
	characterBuilds,
	characterResources,
	characterSkills,
	characters,
} from "../db/schema.js";
import { applyWalletDelta, readGoldBalance } from "../economy/asset-changes.js";
import { claimEconomyOperation } from "../economy/economy-operation.js";
import { activeCharacter } from "./active-character.js";
import { readLearnedSkills, readLoadout } from "./character-skill-loadout.js";
import {
	allocatedPoints,
	calculateAllocatedStats,
	readCombatProfile,
	totalAllocated,
} from "./combat-profile.js";

const zeroPoints = {
	strength: 0,
	intelligence: 0,
	vitality: 0,
	agility: 0,
	spirit: 0,
} as const;

async function readReset(
	tx: DatabaseTransaction,
	accountId: string,
	id: string,
	kind: PointResetKind,
) {
	const [character] = await tx
		.select()
		.from(characters)
		.where(activeCharacter(accountId, id));
	if (character === undefined)
		throw new NotFoundException("Personagem indisponível.");

	const allocated = allocatedPoints(character);
	let points = Number(totalAllocated(allocated));
	let affectsPve = points > 0;
	let state: object = allocated;
	if (kind === "skills") {
		const learned = await readLearnedSkills(tx, id);
		const builds = await tx
			.select()
			.from(characterBuilds)
			.where(eq(characterBuilds.characterId, id))
			.orderBy(characterBuilds.mode);
		const pve = builds.find(({ mode }) => mode === "pve");
		const loadout = pve === undefined ? undefined : readLoadout(pve);
		affectsPve =
			loadout !== undefined &&
			loadout.actions.length + loadout.passives.length > 0;
		points = learned.reduce((sum, { rank }) => sum + rank, 0);
		state = {
			learned: learned.toSorted((first, second) =>
				first.skillId.localeCompare(second.skillId, "en"),
			),
			revisions: builds.map(({ revision }) => revision),
		};
	}

	const price = alphaProgression.reset[kind];
	const cost =
		points === 0 ? 0n : price.baseGold + price.goldPerPoint * BigInt(points);
	// Liquidações mudam o nível e os recursos, mas não invalidam uma cotação de pontos já investidos.
	const quote = createHash("sha256")
		.update(
			JSON.stringify([
				id,
				character.resetRevision,
				kind,
				cost.toString(),
				state,
			]),
		)
		.digest("hex");
	return { character, points, affectsPve, cost, quote };
}

@Injectable()
export class PointResetsService {
	constructor(
		@Inject(DatabaseService) private readonly database: DatabaseService,
		@Inject(ActivitiesService) private readonly activities: ActivitiesService,
	) {}

	quote(
		accountId: string,
		id: string,
		kind: PointResetKind,
	): Promise<PointResetQuote> {
		return this.database.db.transaction(
			async (tx) => {
				const { points, affectsPve, cost, quote } = await readReset(
					tx,
					accountId,
					id,
					kind,
				);
				const balance = await readGoldBalance(tx, accountId);
				return {
					points,
					affectsPve,
					quote,
					goldCost: cost.toString(),
					goldBalance: balance.toString(),
				};
			},
			{ isolationLevel: "repeatable read", accessMode: "read only" },
		);
	}

	async reset(
		accountId: string,
		id: string,
		kind: PointResetKind,
		quote: string,
		operationKey: string,
	): Promise<void> {
		await this.activities.mutateCharacter(
			accountId,
			id,
			async (tx, requireInactive) => {
				const operation = await claimEconomyOperation(tx, {
					accountId,
					kind: "character-reset",
					operationKey,
					reason: kind === "skills" ? "skill-reset" : "attribute-reset",
					payload: { characterId: id, quote },
				});
				if (operation.repeated) return;
				const current = await readReset(tx, accountId, id, kind);
				if (current.quote !== quote)
					throw new ConflictException(
						"Os pontos mudaram. Revise a nova cotação.",
					);
				if (current.points === 0)
					throw new BadRequestException(
						"Não há pontos investidos para devolver.",
					);
				if ((await readGoldBalance(tx, accountId)) < current.cost) {
					throw new ConflictException(
						"Ouro insuficiente para redefinir os pontos.",
					);
				}
				if (current.affectsPve) await requireInactive();

				const resetRevision = current.character.resetRevision + 1;
				const updatedAt = sql`now()`;
				if (kind === "skills") {
					await tx
						.delete(characterSkills)
						.where(eq(characterSkills.characterId, id));
					await tx
						.update(characterBuilds)
						.set({
							skillLoadout: { actions: [], passives: [] },
							revision: sql`${characterBuilds.revision} + 1`,
							updatedAt,
						})
						.where(eq(characterBuilds.characterId, id));
					await tx
						.update(characters)
						.set({ resetRevision, updatedAt })
						.where(eq(characters.id, id));
				} else {
					const { classId, level } = current.character;
					const { modifiers } = await readCombatProfile(tx, id, classId);
					const {
						secondaryStats: { maxHp, maxMp },
					} = calculateAllocatedStats(classId, level, zeroPoints, modifiers);
					await tx
						.update(characters)
						.set({ ...zeroPoints, resetRevision, updatedAt })
						.where(eq(characters.id, id));
					await tx
						.update(characterResources)
						.set({
							hp: sql`least(${characterResources.hp}, ${maxHp})`,
							mp: sql`least(${characterResources.mp}, ${maxMp})`,
						})
						.where(eq(characterResources.characterId, id));
				}
				await applyWalletDelta(tx, accountId, operation.id, -current.cost);
			},
		);
	}
}
