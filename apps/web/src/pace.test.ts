import { describe, expect, it } from "vitest";
import { paceOptions, resolvePace } from "./pace";

const location = { paces: [{ id: "aggressive" as const, minimumLevel: 7 }, { id: "cautious" as const, minimumLevel: 1 },
  { id: "normal" as const, minimumLevel: 1 }] };

describe("ritmo da expedição", () => {
  it("lista na ordem fixa e marca o que o nível ainda não abre", () => {
    expect(paceOptions(location, 6).map(({ id, open }) => [id, open]))
      .toEqual([["cautious", true], ["normal", true], ["aggressive", false]]);
    expect(paceOptions(location, 7).every(({ open }) => open)).toBe(true);
    expect(paceOptions({}, 30)).toEqual([]);
  });

  it("envia o preferido quando a localidade e o nível permitem; sem preferência, o Normal", () => {
    expect(resolvePace(location, 7, "aggressive")).toEqual({ pace: "aggressive", note: null });
    expect(resolvePace(location, 1, undefined)).toEqual({ pace: "normal", note: null });
  });

  it("volta ao Normal e avisa quando o preferido está bloqueado", () => {
    expect(resolvePace(location, 6, "aggressive"))
      .toEqual({ pace: "normal", note: "O ritmo Agressivo exige o nível 7 aqui: a expedição sai no Normal." });
  });

  it("não envia ritmo para um local sem ritmos, e só avisa se havia preferência", () => {
    expect(resolvePace({}, 30, "cautious")).toEqual({ pace: undefined, note: "Este local é um combate único, sem escolha de ritmo." });
    expect(resolvePace({}, 30, "normal")).toEqual({ pace: undefined, note: null });
  });
});
