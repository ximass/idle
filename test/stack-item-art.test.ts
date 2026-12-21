import { readFileSync, readdirSync } from "node:fs";
import { expect, test } from "vitest";
import { currentInventoryContent } from "../packages/game-content/src/index.js";

const assets = new URL("../apps/web/src/assets/items/stack-v2/", import.meta.url);

test("cada empilhável vigente tem um PNG RGBA próprio de 24 × 24", () => {
  const ids = currentInventoryContent.stackIds;
  expect(readdirSync(assets).filter(name => name.endsWith(".png")).sort())
    .toEqual(ids.map(id => `${id}.png`).sort());
  const art = ids.map((id) => {
    const png = readFileSync(new URL(`${id}.png`, assets));
    expect(png.subarray(0, 8), id).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect([png.readUInt32BE(16), png.readUInt32BE(20), png[24], png[25]], id).toEqual([24, 24, 8, 6]);
    return png.toString("base64");
  });
  expect(new Set(art).size).toBe(ids.length);
});
