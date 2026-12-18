import type { Page } from "@playwright/test";

/**
 * Atualiza a atividade na hora. Desde o redesign da interface não há botão Sincronizar: o polling e a presença são a
 * fonte principal e o indicador "Atualizado…" (`SyncStamp.vue`) também pede a leitura ao servidor.
 */
export async function syncNow(page: Page): Promise<void> {
  await page.getByTestId("sync-stamp").filter({ visible: true }).first().click();
}

/** Janela do limite de cadastro e login da API (`ThrottlerModule`: 10 por minuto por IP), com folga. */
const authThrottleWindowMs = 61_000;

/**
 * Envia o login já preenchido. A suíte completa cria mais de dez contas por minuto a partir do mesmo IP, e o limite
 * intencional da API responde 429 ("Muitas tentativas seguidas"). Nesse caso, espera a janela e envia de novo uma vez.
 * Qualquer outro status falha na hora.
 */
export async function submitLogin(page: Page): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = page.waitForResponse((candidate) =>
      candidate.url().endsWith("/api/auth/login") && candidate.request().method() === "POST");
    await page.getByRole("button", { name: "Entrar" }).last().click();
    const status = (await response).status();
    if (status !== 429) {
      if (status >= 400) throw new Error(`Login recusado com status ${status}.`);
      return;
    }
    await page.waitForTimeout(authThrottleWindowMs);
  }
  throw new Error("Login recusado pelo limite de tentativas mesmo após esperar a janela.");
}
