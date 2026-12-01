import { encounterScene, trainingReplay } from "../packages/contracts/src/index.js";
import { expect, test } from "vitest";
import { publicTrace } from "../apps/api/src/activities/pve-runner.js";
import { sacredBarriersAt } from "../apps/web/src/replay/timeline.js";

test("a cena pública preserva os beneficiários e o término de cada barreira, inclusive no mesmo instante", () => {
  const barrier = { kind: "status", effect: "barrier", sourceId: "paladin", targetId: "mage", skillId: "holy-bastion" } as const;
  const single = { ...barrier, skillId: "holy-shield" };
  const { barriers, events } = publicTrace([
    { ...single, atMs: 20, change: "applied" },
    { ...barrier, atMs: 40, change: "applied" },
    { ...barrier, atMs: 40, change: "applied", targetId: "paladin" },
    { ...barrier, atMs: 40, change: "resisted", targetId: "cleric" },
    { ...barrier, atMs: 60, change: "depleted" },
    { kind: "basic-attack", atMs: 60, attackerId: "wolf", targetId: "mage", damageType: "physical",
      hit: true, blocked: false, critical: false, resolvedDamage: 20, effectiveDamage: 8, absorbedDamage: 12 },
    { ...single, atMs: 80, change: "replaced" },
    { ...single, atMs: 80, change: "applied" },
    { ...single, atMs: 90, change: "dispelled" },
    { ...barrier, atMs: 100, change: "expired", targetId: "paladin" },
  ]);
  const timeline = barriers ?? [];
  expect(encounterScene.shape.barriers.parse(barriers)).toEqual(timeline);
  expect(trainingReplay.shape.barriers.parse(barriers)).toEqual(timeline);
  expect(events[0]).toMatchObject({ damage: 8, absorbedDamage: 12 });
  expect(sacredBarriersAt(timeline, 100).size).toBe(0);
  expect([...sacredBarriersAt(timeline, 40).keys()]).toEqual(["mage", "paladin"]);
  expect(sacredBarriersAt(timeline, 60).get("mage")?.skillId).toBe("holy-shield");
  expect(sacredBarriersAt(timeline, 80).get("mage")?.atMs).toBe(80);
  expect(sacredBarriersAt(timeline, 90).has("mage")).toBe(false);
  expect(sacredBarriersAt(timeline, 19).size).toBe(0);
});
