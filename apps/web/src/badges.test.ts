import type { Activity } from "@medieval-rpg/contracts";
import { describe, expect, it } from "vitest";
import { formatAge } from "./age";
import { arenaAttemptsAtMax, finishedProfessions, heroesWithPoints, plural } from "./badges";

const hero = (id: string, availablePoints: number) => ({ id, attributes: { availablePoints } }) as Parameters<typeof heroesWithPoints>[0][number];

describe("avisos da dock", () => {
  it("conta heróis com pontos de atributo ou de habilidade", () => {
    const heroes = [hero("a", 3), hero("b", 0), hero("c", 0)];
    expect(heroesWithPoints(heroes, new Map())).toBe(1);
    expect(heroesWithPoints(heroes, new Map([["b", 1]]))).toBe(2);
    expect(heroesWithPoints(heroes, new Map([["a", 2], ["c", 0]]))).toBe(1);
    expect(heroesWithPoints([], new Map([["a", 4]]))).toBe(0);
  });

  it("avisa a arena só com as tentativas no máximo e sem partida em processamento", () => {
    const base = { remainingAttempts: 12, maxAttempts: 12, pendingMatchId: null };
    expect(arenaAttemptsAtMax(base)).toBe(12);
    expect(arenaAttemptsAtMax({ ...base, remainingAttempts: 11 })).toBe(0);
    expect(arenaAttemptsAtMax({ ...base, pendingMatchId: "019ad200-0000-7000-8000-000000000001" })).toBe(0);
    expect(arenaAttemptsAtMax(null)).toBe(0);
  });

  it("conta heróis cuja última atividade foi profissão encerrada", () => {
    const activity = (patch: Partial<Activity>) => patch as Activity;
    const byCharacter = new Map<string, Activity>([
      ["a", activity({ kind: "gathering", finishedAt: "2026-12-01T10:00:00.000Z" })],
      ["b", activity({ kind: "crafting", finishedAt: null })],
      ["c", activity({ kind: "expedition", finishedAt: "2026-12-01T10:00:00.000Z" })],
    ]);
    expect(finishedProfessions([{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }], byCharacter)).toBe(1);
  });

  it("flexiona o plural", () => {
    expect(plural(1, "herói", "heróis")).toBe("herói");
    expect(plural(2, "herói", "heróis")).toBe("heróis");
  });
});

describe("idade da última atualização", () => {
  it("usa agora, segundos, minutos e horas", () => {
    expect(formatAge(0)).toBe("agora");
    expect(formatAge(4_999)).toBe("agora");
    expect(formatAge(5_000)).toBe("há 5 s");
    expect(formatAge(59_999)).toBe("há 59 s");
    expect(formatAge(60_000)).toBe("há 1 min");
    expect(formatAge(3_599_000)).toBe("há 59 min");
    expect(formatAge(7_300_000)).toBe("há 2 h");
    expect(formatAge(-1_000)).toBe("agora");
  });
});
