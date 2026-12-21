import { expect, test } from "vitest";
import { defeatAnatomy, defeatParticles, defeatPose } from "./defeat-motion";
import { liveAftermathMs } from "./timeline";

test("a derrota usa ritmos distintos por anatomia e termina antes da próxima onda", () => {
  const ids = ["bandit-lurker", "den-wolf", "giant-spider", "grieving-banshee", "hollow-oak-guardian"];
  expect(ids.map(defeatAnatomy)).toEqual(["upright", "beast", "spider", "spirit", "guardian"]);
  expect(ids.map(id => defeatPose(id, 145, true).frame)).toEqual([21, 21, 22, 21, 21]);
  expect(ids.every(id => defeatPose(id, liveAftermathMs, true).frame === 22)).toBe(true);
  expect(defeatPose(null, null, true).degrees).toBe(0);
  expect(defeatPose(null, liveAftermathMs, true).degrees).toBe(68);
  expect(defeatPose("grieving-banshee", liveAftermathMs, true).alpha).toBe(0);
  expect(defeatPose("ancient-tusk", liveAftermathMs, true).alpha).toBeGreaterThan(0);
});

test("poeira depende do solo e do sentido, e os espíritos se dissipam sem poeira", () => {
  const den = defeatParticles("den-wolf", "fang-den", 150, 1, true);
  const field = defeatParticles("den-wolf", "fields", 150, 1, true);
  expect(den).toHaveLength(9);
  expect(den.map(p => p.color)).not.toEqual(field.map(p => p.color));
  expect(defeatParticles("den-wolf", "fang-den", 150, -1, true).map(p => p.x)).toEqual(den.map(p => -p.x));
  expect(defeatParticles("grieving-banshee", "mist-hollow", 150, 1, true))
    .toEqual(defeatParticles("grieving-banshee", "fields", 150, 1, true));
  expect(defeatParticles("hollow-oak-guardian", "fields", liveAftermathMs, 1, true)).toEqual([]);
});

test("movimento reduzido mantém o quadro final estático, sem partículas", () => {
  expect(defeatPose("wild-boar", 0, false)).toEqual(defeatPose("wild-boar", 300, false));
  expect(defeatPose("wild-boar", 0, false).frame).toBe(22);
  expect(defeatParticles("wild-boar", "fields", 150, 1, false)).toEqual([]);
  expect(defeatPose("wild-boar", 100, true)).toEqual(defeatPose("wild-boar", 100, true));
});
