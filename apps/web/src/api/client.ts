import { apiError } from "@medieval-rpg/contracts";
import type { ZodType } from "zod";

/** A API é servida sob `/api` pelo proxy do Vite e, em produção, pelo proxy reverso. */
const baseUrl = "/api";

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

interface RequestOptions {
  readonly signal?: AbortSignal;
  readonly method?: "GET" | "POST" | "PUT" | "DELETE";
  readonly body?: unknown;
  readonly token?: string | null;
  readonly idempotencyKey?: string;
}

const sessionEnded = "Sua sessão terminou. Entre novamente.";
const statusMessages: Readonly<Record<number, string>> = {
  429: "Muitas tentativas seguidas. Aguarde um minuto e tente de novo.",
  500: "O servidor falhou ao concluir a ação. Tente de novo em instantes.",
  503: "O servidor está indisponível. Tente de novo em instantes.",
};

let unauthorizedHandler: (() => void) | undefined;

/** Chamado quando o servidor recusa o token enviado, por expiração ou revogação. */
export function onUnauthorized(handler: () => void): void {
  unauthorizedHandler = handler;
}

function errorMessage(status: number, payload: unknown, authenticated: boolean): string {
  if (status === 401 && authenticated) return sessionEnded;
  const parsed = apiError.safeParse(payload);
  if (parsed.success && status < 500 && status !== 429) {
    const { message } = parsed.data;
    return Array.isArray(message) ? message.join(" ") : message;
  }
  return statusMessages[status] ?? "Não foi possível concluir a ação.";
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text === "") return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * Envia uma requisição e valida a resposta pelo contrato público. Uma resposta fora do contrato
 * é tratada como falha, para não exibir um estado não confirmado pelo servidor.
 */
export async function request<T>(path: string, schema: ZodType<T>, options?: RequestOptions): Promise<T>;
export async function request(path: string, schema: null, options?: RequestOptions): Promise<void>;
export async function request<T>(path: string, schema: ZodType<T> | null, options: RequestOptions = {}) {
  const headers = new Headers({ accept: "application/json" });
  if (options.body !== undefined) headers.set("content-type", "application/json");
  if (options.token) headers.set("authorization", `Bearer ${options.token}`);
  if (options.idempotencyKey !== undefined) headers.set("idempotency-key", options.idempotencyKey);

  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method: options.method ?? "GET",
      headers,
      signal: options.signal ?? null,
      body: options.body === undefined ? null : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiRequestError(0, "Sem conexão com o servidor. Verifique a rede e tente de novo.");
  }

  const payload = await readJson(response);
  const authenticated = Boolean(options.token);
  if (response.status === 401 && authenticated) unauthorizedHandler?.();
  if (!response.ok) throw new ApiRequestError(response.status, errorMessage(response.status, payload, authenticated));
  if (schema === null) return undefined;

  const parsed = schema.safeParse(payload);
  if (!parsed.success) throw new ApiRequestError(response.status, "O servidor respondeu num formato inesperado.");
  return parsed.data;
}

export function describeError(error: unknown): string {
  return error instanceof ApiRequestError ? error.message : "Algo deu errado. Tente de novo.";
}
