import { z } from "zod";

/** Identificador persistente gerado pelo servidor. */
export const entityId = z.uuidv7().transform((value) => value.toLowerCase());

/** Inteiro não negativo serializado como string decimal canônica. */
export const decimalString = z.string().regex(/^(0|[1-9][0-9]*)$/);

/** Chave idempotente gerada pelo cliente para cada intenção de mutação. */
export const idempotencyKey = z.uuid().transform((value) => value.toLowerCase());

export const apiError = z.object({
  statusCode: z.int(),
  message: z.union([z.string(), z.array(z.string())]),
});

export type ApiError = z.infer<typeof apiError>;
