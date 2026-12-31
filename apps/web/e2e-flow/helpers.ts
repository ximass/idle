import { type Page, type Response, test } from "@playwright/test";

/**
 * Atualiza a atividade na hora. Desde o redesign da interface não há botão Sincronizar: o polling e a presença são a
 * fonte principal e o indicador "Atualizado…" (`SyncStamp.vue`) também pede a leitura ao servidor.
 */
export async function syncNow(page: Page): Promise<void> {
  await page.getByTestId("sync-stamp").filter({ visible: true }).first().click();
}

/** Janela do limite de cadastro e login da API (`ThrottlerModule`: 10 por minuto por IP), com folga. */
const authThrottleWindowMs = 61_000;

/** Aguarda a janela do limite; o prazo do teste cresce o mesmo tanto, sem mexer no limite da API. */
async function waitThrottleWindow(page: Page): Promise<void> {
  test.setTimeout(test.info().timeout + authThrottleWindowMs);
  await page.waitForTimeout(authThrottleWindowMs);
}

const posted = (page: Page, path: string): Promise<Response> => page.waitForResponse((response) =>
  response.url().endsWith(path) && response.request().method() === "POST");

/**
 * Envia o login já preenchido. A suíte completa cria mais de dez contas por minuto a partir do mesmo IP, e o limite
 * intencional da API responde 429 ("Muitas tentativas seguidas"). Nesse caso, espera a janela e envia de novo uma vez.
 * Qualquer outro status falha na hora.
 */
export async function submitLogin(page: Page): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = posted(page, "/api/auth/login");
    await page.getByRole("button", { name: "Entrar" }).last().click();
    const status = (await response).status();
    if (status !== 429) {
      if (status >= 400) throw new Error(`Login recusado com status ${status}.`);
      return;
    }
    await waitThrottleWindow(page);
  }
  throw new Error("Login recusado pelo limite de tentativas mesmo após esperar a janela.");
}

/**
 * Envia o cadastro já preenchido, com a mesma espera do login. O cadastro entra na conta em seguida: se só essa
 * entrada for limitada, a conta já existe e o acesso é pela aba Entrar, com os mesmos dados.
 */
export async function submitRegister(page: Page): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const registered = posted(page, "/api/auth/register");
    // Sem cadastro aceito não há login: a espera abandonada não pode falhar o teste.
    const entered = posted(page, "/api/auth/login");
    entered.catch(() => undefined);
    await page.getByRole("button", { name: "Criar conta" }).last().click();
    const status = (await registered).status();
    if (status === 429) {
      await waitThrottleWindow(page);
      continue;
    }
    if (status >= 400) throw new Error(`Cadastro recusado com status ${status}.`);
    if ((await entered).status() !== 429) return;
    await waitThrottleWindow(page);
    await page.getByRole("tab", { name: "Entrar" }).click();
    await submitLogin(page);
    return;
  }
  throw new Error("Cadastro recusado pelo limite de tentativas mesmo após esperar a janela.");
}
