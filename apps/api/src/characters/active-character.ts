import { and, eq, isNull } from "drizzle-orm";
import { characters } from "../db/schema.js";

export function activeCharacter(accountId: string, id: string) {
  return and(eq(characters.id, id), eq(characters.accountId, accountId), isNull(characters.deletedAt));
}
