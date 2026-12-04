import {
  account as accountSchema, type Account, type LoginRequest, type RegisterRequest, session as sessionSchema,
} from "@medieval-rpg/contracts";
import { defineStore } from "pinia";
import { ref } from "vue";
import { ApiRequestError, onUnauthorized, request } from "../api/client";

const tokenKey = "medieval-rpg.session";

// O armazenamento pode estar bloqueado (janela privada, política do navegador).
function readStoredToken(): string | null {
  try {
    return localStorage.getItem(tokenKey);
  } catch {
    return null;
  }
}

function writeStoredToken(token: string | null): void {
  try {
    if (token === null) localStorage.removeItem(tokenKey);
    else localStorage.setItem(tokenKey, token);
  } catch {
    // A sessão continua válida enquanto a página estiver aberta.
  }
}

export type SessionStatus = "restoring" | "anonymous" | "authenticated";

export const useSessionStore = defineStore("session", () => {
  const token = ref<string | null>(readStoredToken());
  const account = ref<Account | null>(null);
  const status = ref<SessionStatus>(token.value === null ? "anonymous" : "restoring");
  const notice = ref<string | null>(null);

  function clear(message: string | null = null): void {
    token.value = null;
    account.value = null;
    status.value = "anonymous";
    notice.value = message;
    writeStoredToken(null);
  }

  onUnauthorized(() => clear("Sua sessão terminou. Entre novamente."));

  async function loadAccount(): Promise<void> {
    account.value = await request("/auth/me", accountSchema, { token: token.value });
    status.value = "authenticated";
  }

  /** Confirma o token salvo. Falhas de rede mantêm o token para uma nova tentativa. */
  async function restore(): Promise<void> {
    if (token.value === null) {
      status.value = "anonymous";
      return;
    }
    status.value = "restoring";
    try {
      await loadAccount();
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 401) return;
      throw error;
    }
  }

  async function login(credentials: LoginRequest): Promise<void> {
    const session = await request("/auth/login", sessionSchema, { method: "POST", body: credentials });
    token.value = session.accessToken;
    writeStoredToken(session.accessToken);
    notice.value = null;
    await loadAccount();
  }

  async function register(credentials: RegisterRequest): Promise<void> {
    await request("/auth/register", accountSchema, { method: "POST", body: credentials });
    await login({ email: credentials.email, password: credentials.password });
  }

  async function logout(): Promise<void> {
    const current = token.value;
    clear();
    if (current === null) return;
    try {
      await request("/auth/logout", null, { method: "POST", token: current });
    } catch {
      // O token já foi descartado localmente; a sessão expira no servidor em até 24 horas.
    }
  }

  return { token, account, status, notice, restore, login, register, logout, clear };
});
