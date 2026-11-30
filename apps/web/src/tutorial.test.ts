import { describe, expect, it } from "vitest";
import { completedSteps, nextStep, parseMemory, type TutorialFacts } from "./tutorial";

const fresh: TutorialFacts = {
  characters: 0, startedActivity: false, allocatedAttributes: false, learnedSkill: false, enteredDungeon: false, trainedInArena: false,
};

describe("tutorial inicial", () => {
  it("começa pelo recrutamento e segue a ordem do guia", () => {
    expect(nextStep(completedSteps(fresh, { done: [], hidden: false }))).toBe("recruit");
    const done = completedSteps({ ...fresh, characters: 1, learnedSkill: true }, { done: [], hidden: false });
    expect([...done]).toEqual(["recruit", "skill"]);
    expect(nextStep(done)).toBe("expedition");
  });

  it("mantém passos já concluídos quando o estado atual deixa de mostrá-los", () => {
    const done = completedSteps({ ...fresh, characters: 2 }, { done: ["trio", "dungeon"], hidden: false });
    expect(done.has("trio")).toBe(true);
    expect(done.has("dungeon")).toBe(true);
  });

  it("conclui o guia com todos os passos", () => {
    const facts: TutorialFacts = {
      characters: 3, startedActivity: true, allocatedAttributes: true, learnedSkill: true, enteredDungeon: true, trainedInArena: true,
    };
    expect(nextStep(completedSteps(facts, { done: [], hidden: false }))).toBeNull();
  });

  it("ignora memória local inválida ou desconhecida", () => {
    expect(parseMemory(null)).toEqual({ done: [], hidden: false });
    expect(parseMemory("{")).toEqual({ done: [], hidden: false });
    expect(parseMemory("[1]")).toEqual({ done: [], hidden: false });
    expect(parseMemory(JSON.stringify({ done: ["arena", "x", 3], hidden: "yes" }))).toEqual({ done: ["arena"], hidden: false });
    expect(parseMemory(JSON.stringify({ done: ["recruit"], hidden: true }))).toEqual({ done: ["recruit"], hidden: true });
  });
});
