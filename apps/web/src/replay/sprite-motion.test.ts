import { expect, test } from "vitest";
import { attackLeadMs, attackRecoveryMs } from "./choreography";
import { paladinEquipmentPose, spriteMotionFrame } from "./sprite-motion";

test("a caminhada percorre os oito quadros e volta ao primeiro sem passar pela pose de repouso", () => {
  const steps = [0, 85, 160, 250, 330, 415, 490, 580, 660];
  expect(steps.map((time) => spriteMotionFrame(time, null))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 1]);
  expect(spriteMotionFrame(null, null)).toBe(0);
});

test("o ataque tem prioridade durante sua janela e muda para contato no instante do evento", () => {
  const ages = [-attackLeadMs - 1, -attackLeadMs, -310, -120, -1, 0, 81, 82, 172, 300, attackRecoveryMs];
  expect(ages.map((age) => spriteMotionFrame(0, age))).toEqual([1, 9, 10, 11, 11, 12, 12, 13, 14, 15, 1]);
  expect(spriteMotionFrame(null, attackRecoveryMs)).toBe(0);
  expect(paladinEquipmentPose(spriteMotionFrame(null, 0))).toMatchObject({ hand: [75, 29], weaponAngle: 67 });
});

test("cabeça e peito acompanham o tronco do Paladino em cada quadro", () => {
  expect(paladinEquipmentPose(0)).toMatchObject({ frame: 0, armor: { head: [29, 8], chest: [29, 8] } });
  expect(paladinEquipmentPose(12)).toMatchObject({ frame: 12, armor: { head: [36, 9], chest: [36, 9] } });
  expect(paladinEquipmentPose(99)).toMatchObject({ frame: 0, armor: { head: [29, 8] } });
});
