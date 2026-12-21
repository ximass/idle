import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { panelOf } from "../e2e/helpers";

test("a expedição contínua desenha a queda antes do próximo encontro, com a API real", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    const drawImage = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, image: CanvasImageSource, ...args: number[]) {
      const [sourceX = 0, , width = 0] = args;
      // O atlas animado de monstros tem 23 quadros. Do 19 ao 22, o inimigo está caindo.
      if (this.canvas.width === 512 && image instanceof HTMLImageElement && width > 0 && image.naturalWidth === width * 23) {
        const frame = sourceX / width;
        if (frame >= 19 && frame <= 22 && this.canvas.closest("figure")?.textContent?.includes("Encontro 1")) {
          const seen = new Set((this.canvas.dataset.firstFallFrames ?? "").split(",").filter(Boolean));
          seen.add(String(frame));
          this.canvas.dataset.firstFallFrames = [...seen].join(",");
        }
      }
      Reflect.apply(drawImage, this, [image, ...args]);
    } as typeof drawImage;
  });
  await page.goto("/");
  await page.getByRole("tab", { name: "Criar conta" }).click();
  await page.getByLabel("E-mail").fill(`golpe-final-${randomUUID()}@example.test`);
  await page.getByLabel("Nome de usuário").fill(`u${randomUUID().replaceAll("-", "").slice(0, 12)}`);
  await page.getByLabel("Senha", { exact: true }).fill("uma frase longa para testar o golpe final");
  await page.getByRole("button", { name: "Criar conta" }).last().click();
  await expect(page.getByRole("heading", { name: "Acampamento" })).toBeVisible();
  const world = page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Mundo" });
  await world.click();
  await panelOf(page).getByRole("button", { name: "Recrutar personagem", exact: true }).click();
  await page.getByRole("button", { name: "Recrutar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Guerreiro" })).toBeVisible();

  await world.click();
  await page.getByRole("button", { name: "Iniciar atividade de Guerreiro" }).click();
  const start = page.getByRole("dialog", { name: "Iniciar atividade" });
  await start.getByRole("combobox", { name: "Destino" }).selectOption("test-skills-fields");
  await start.getByRole("button", { name: "Iniciar atividade" }).click();
  await expect(start).toBeHidden();
  await page.getByRole("link", { name: "Ver expedição de Guerreiro" }).click();

  const field = page.getByRole("figure", { name: "Campo de batalha" });
  await expect(field.getByText("Encontro 1", { exact: true })).toBeVisible({ timeout: 15_000 });
  const canvas = field.locator("canvas");
  await expect.poll(async () => {
    const frames = (await canvas.getAttribute("data-first-fall-frames"))?.split(",") ?? [];
    return frames.length;
  }, { timeout: 8_000 }).toBeGreaterThan(1);
  await expect(canvas).toHaveAttribute("data-first-fall-frames", /22/);
  await expect(field.getByText("Encontro 2", { exact: true })).toBeVisible({ timeout: 8_000 });
});
