import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  economyFlowClasses, economyFlowOf, economyFlows, isKnownEconomyOperation, neutralEconomyOperations, settlementEconomyOperations,
} from "@medieval-rpg/game-content";
import { expect, test } from "vitest";
import { economyOperationKind } from "../src/db/schema.js";

const sourceRoot = fileURLToPath(new URL("../src/", import.meta.url));

async function sourceFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return Promise.resolve(entry.name.endsWith(".ts") ? [path] : []);
  }));
  return nested.flat();
}

/**
 * Pares `kind`/`reason` literais das chamadas que abrem operações econômicas na API. `applyAssetChanges` sempre grava
 * `assets`. Literais comparados (`=== "x"`) não são motivos.
 */
async function operationsInSource() {
  const found: { kind: string; reason: string; file: string }[] = [];
  for (const file of await sourceFiles(sourceRoot)) {
    const source = await readFile(file, "utf8");
    for (const call of source.matchAll(/(claimEconomyOperation|applyAssetChanges)\(/g)) {
      const body = source.slice(call.index, call.index + 500);
      const kind = call[1] === "applyAssetChanges" ? "assets" : /kind: "([a-z-]+)"/.exec(body)?.[1];
      const reason = /reason: ([^,\n]+)/.exec(body)?.[1];
      if (kind === undefined || reason === undefined) continue;
      for (const literal of reason.matchAll(/(?<!=== )"([a-z-]+)"/g)) found.push({ kind, reason: literal[1] ?? "", file });
    }
  }
  return found;
}

test("os fluxos têm IDs únicos, classes válidas e cada operação do histórico tem um só destino", () => {
  expect(new Set(economyFlows.map(({ id }) => id)).size).toBe(economyFlows.length);
  for (const flow of economyFlows) {
    expect(Object.keys(flow.classes).length, flow.id).toBeGreaterThan(0);
    for (const value of Object.values(flow.classes)) expect(economyFlowClasses).toContain(value);
  }
  const ledger = economyFlows.flatMap(({ origin }) => (origin.kind === "ledger" ? origin.operations : []));
  const all = [...ledger, ...neutralEconomyOperations, ...settlementEconomyOperations].map(({ kind, reason }) => `${kind}/${reason}`);
  expect(new Set(all).size).toBe(all.length);
  expect(economyFlowOf("npc-sell", "merchant-sale")?.id).toBe("merchant-sale");
  expect(economyFlowOf("assets", "activity-settlement")).toBeUndefined();
  expect(isKnownEconomyOperation("assets", "activity-settlement")).toBe(true);
  expect(isKnownEconomyOperation("assets", "test-grant")).toBe(false);
});

test("toda operação aberta pela API tem classe, é neutra ou é lida pelas liquidações", async () => {
  const found = await operationsInSource();
  expect(found.length).toBeGreaterThanOrEqual(20);
  for (const { kind, reason, file } of found) expect(isKnownEconomyOperation(kind, reason), `${kind}/${reason} em ${file}`).toBe(true);
  const reasons = new Set(found.map(({ kind, reason }) => `${kind}/${reason}`));
  expect(reasons).toContain("character-reset/skill-reset");
  expect(reasons).toContain("character-reset/attribute-reset");
  expect(reasons).toContain("assets/activity-reserve");
});

test("todo tipo de operação do banco aparece na classificação, exceto a compra do Mercador (sem uso desde D-340)", () => {
  const known = new Set([
    ...economyFlows.flatMap(({ origin }) => (origin.kind === "ledger" ? origin.operations.map(({ kind }) => kind) : [])),
    ...neutralEconomyOperations.map(({ kind }) => kind), ...settlementEconomyOperations.map(({ kind }) => kind),
  ]);
  expect(economyOperationKind.enumValues.filter((kind) => !known.has(kind))).toEqual(["npc-buy"]);
});
