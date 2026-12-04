import { randomBytes } from "node:crypto";

/** Username único para fixtures: `u` mais 14 caracteres hexadecimais (15 de 16 permitidos). */
export function uniqueUsername(): string {
  return `u${randomBytes(7).toString("hex")}`;
}

/** O login aceita só e-mail e senha (corpo estrito); fixtures de cadastro também carregam o username. */
export function loginCredentials({ email, password }: { readonly email: string; readonly password: string }) {
  return { email, password };
}
