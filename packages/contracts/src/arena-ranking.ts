import { z } from "zod";
import { classId } from "./characters.js";

const divisionId = z.enum(["bronze", "silver", "gold", "platinum", "diamond", "master", "legendary"]);
const division = z.object({
  id: divisionId,
  name: z.string(),
  minimumRating: z.int().nonnegative(),
  title: z.string(),
});

export const arenaRankingPage = z.string().regex(/^[1-9]\d{0,8}$/).transform(Number).default(1);

export const arenaRanking = z.object({
  page: z.int().positive(),
  hasNextPage: z.boolean(),
  qualificationChallenges: z.int().positive(),
  divisions: z.array(division),
  viewer: z.object({
    completedChallenges: z.int().nonnegative(),
    position: z.int().positive().nullable(),
    rating: z.int().nonnegative(),
    divisionId: divisionId.nullable(),
    highestDivisionId: divisionId.nullable(),
  }),
  entries: z.array(z.object({
    position: z.int().positive(),
    rating: z.int().nonnegative(),
    divisionId,
    isViewer: z.boolean(),
    trio: z.array(z.object({ classId, level: z.int().positive() })),
  })),
});

export type ArenaRanking = z.infer<typeof arenaRanking>;
export type ArenaDivisionId = z.infer<typeof divisionId>;
