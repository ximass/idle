import { z } from "zod";

export const passwordLength = Object.freeze({ min: 15, max: 128 });

/** Username público e imutável (D-327). A recusa de nomes reservados é feita só no servidor. */
export const usernameLength = Object.freeze({ min: 3, max: 16 });
export const usernamePattern = /^[A-Za-z0-9_]+$/;

const username = z.string().min(usernameLength.min).max(usernameLength.max).regex(usernamePattern);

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
  username,
  password: password.refine((value) => characterCount(value) >= passwordLength.min),
});

export const account = z.object({
  id: z.uuidv7(),
  email: z.string(),
  username,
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
