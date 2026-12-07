import { z } from "zod";
import { decimalString } from "./common.js";
import { equipmentRarity } from "./inventory.js";

const dropFields = {
  /** UUID do movimento de inventário liquidado; estável entre leituras e sessões. */
  id: z.uuidv7(),
  activityId: z.uuidv7(),
  locationId: z.string().nullable(),
  recordedAt: z.iso.datetime(),
  itemId: z.string().min(1),
  quantity: decimalString.refine((value) => value !== "0", "Uma queda sempre tem quantidade positiva."),
};

export const activityDrop = z.discriminatedUnion("kind", [
  z.object({ ...dropFields, kind: z.literal("stack") }),
  z.object({ ...dropFields, kind: z.literal("equipment"), equipmentId: z.uuidv7(), rarity: equipmentRarity.nullable() }),
]);

export const activityDropFeed = z.array(activityDrop).max(30);
export type ActivityDrop = z.infer<typeof activityDrop>;
