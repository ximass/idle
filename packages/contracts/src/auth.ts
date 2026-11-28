import { z } from "zod";

export const passwordLength = Object.freeze({ min: 15, max: 128 });

function characterCount(value: string): number {
  return Array.from(value).length;
}

const password = z.string().min(1).max(256).refine((value) => value.isWellFormed())
  .transform((value) => value.normalize("NFC"))
  .refine((value) => characterCount(value) <= passwordLength.max);

export const loginRequest = z.strictObject({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password,
});

export const registerRequest = loginRequest.extend({
  password: password.refine((value) => characterCount(value) >= passwordLength.min),
});

export const account = z.object({
  id: z.uuidv7(),
  email: z.string(),
  createdAt: z.iso.datetime(),
});

export const session = z.object({
  accessToken: z.string().min(1),
  tokenType: z.literal("Bearer"),
  expiresAt: z.iso.datetime(),
});

export type LoginRequest = z.input<typeof loginRequest>;
export type RegisterRequest = z.input<typeof registerRequest>;
export type Account = z.infer<typeof account>;
export type Session = z.infer<typeof session>;
