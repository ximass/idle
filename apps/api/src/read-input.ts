import { BadRequestException } from "@nestjs/common";
import type { ZodType } from "zod";

export function readInput<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new BadRequestException("Dados inválidos.");
  return result.data;
}
