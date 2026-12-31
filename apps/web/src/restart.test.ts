import { describe, expect, it } from "vitest";
import {
  chooseSoloLocation, limitConfig, type LocationLimits, parseRemembered, rememberedKey, suggestedReserve, suggestsReserve,
} from "./restart";

const greenFields: LocationLimits = {
  id: "green-fields", mode: "solo", minimumLevel: 1, reservableItems: ["minor-health-potion"], potionThresholdPercent: 50,
};
const eldoria: LocationLimits = { ...greenFields, id: "eldoria-outskirts", minimumLevel: 10 };
const dungeon: LocationLimits = { ...greenFields, id: "fang-den", mode: "trio" };
const noThreshold: LocationLimits = { id: "no-threshold", mode: "solo", minimumLevel: 1, reservableItems: ["minor-health-potion"] };

const saved = JSON.stringify({
  locationId: "green-fields", reserved: [{ itemId: "minor-health-potion", quantity: "5" }], potionThresholdPercent: 35,
});

describe("configuração lembrada da expedição", () => {
  it("lê uma entrada válida", () => {
    expect(parseRemembered(saved)).toEqual({
      locationId: "green-fields", reserved: [{ itemId: "minor-health-potion", quantity: "5" }], potionThresholdPercent: 35,
    });
    expect(parseRemembered(JSON.stringify({ locationId: "green-fields", reserved: [], potionThresholdPercent: null }))?.reserved).toEqual([]);
  });

  it("ignora entradas ausentes, corrompidas, com campos extras ou fora dos limites", () => {
    expect(parseRemembered(null)).toBeNull();
    expect(parseRemembered("{")).toBeNull();
    expect(parseRemembered("[]")).toBeNull();
    expect(parseRemembered(JSON.stringify({ locationId: "", reserved: [], potionThresholdPercent: null }))).toBeNull();
    expect(parseRemembered(JSON.stringify({ locationId: "x", reserved: [], potionThresholdPercent: 0 }))).toBeNull();
    expect(parseRemembered(JSON.stringify({ locationId: "x", reserved: [], potionThresholdPercent: 101 }))).toBeNull();
    expect(parseRemembered(JSON.stringify({ locationId: "x", reserved: [], potionThresholdPercent: 1.5 }))).toBeNull();
    expect(parseRemembered(JSON.stringify({ locationId: "x", reserved: [], potionThresholdPercent: null, email: "a@b.c" }))).toBeNull();
    expect(parseRemembered(JSON.stringify({ locationId: "x", reserved: [{ itemId: "p", quantity: "0" }], potionThresholdPercent: null }))).toBeNull();
    expect(parseRemembered(JSON.stringify({ locationId: "x", reserved: [{ itemId: "p", quantity: "-3" }], potionThresholdPercent: null }))).toBeNull();
    expect(parseRemembered(JSON.stringify({ locationId: "x", reserved: [{ itemId: "p", quantity: 3 }], potionThresholdPercent: null }))).toBeNull();
    expect(parseRemembered(JSON.stringify({
      locationId: "x", reserved: [{ itemId: "p", quantity: "1" }, { itemId: "p", quantity: "2" }], potionThresholdPercent: null,
    }))).toBeNull();
  });

  it("guarda o ritmo preferido e recusa um que não existe", () => {
    const base = { locationId: "green-fields", reserved: [], potionThresholdPercent: null };
    expect(parseRemembered(JSON.stringify({ ...base, pace: "aggressive" }))?.pace).toBe("aggressive");
    expect(parseRemembered(JSON.stringify(base))?.pace).toBeUndefined();
    expect(parseRemembered(JSON.stringify({ ...base, pace: "frantic" }))).toBeNull();
  });

  it("separa a chave por conta e personagem", () => {
    expect(rememberedKey("a1", "c1")).not.toBe(rememberedKey("a1", "c2"));
    expect(rememberedKey("a1", "c1")).not.toBe(rememberedKey("a2", "c1"));
  });
});

describe("limites da configuração lembrada", () => {
  const config = parseRemembered(saved);
  const stock = (amount: bigint) => (itemId: string) => itemId === "minor-health-potion" ? amount : 0n;

  it("mantém reservas e limiar quando há estoque", () => {
    const limited = limitConfig(config, greenFields, stock(9n));
    expect(limited.reserved).toEqual([{ itemId: "minor-health-potion", quantity: "5" }]);
    expect(limited.potionThresholdPercent).toBe(35);
    expect(limited.shortfalls).toEqual([]);
  });

  it("reduz ao estoque atual e informa a falta", () => {
    const limited = limitConfig(config, greenFields, stock(2n));
    expect(limited.reserved).toEqual([{ itemId: "minor-health-potion", quantity: "2" }]);
    expect(limited.shortfalls).toEqual([{ itemId: "minor-health-potion", wanted: 5n, given: 2n }]);
  });

  it("sem estoque inicia sem reserva e sem limiar", () => {
    const limited = limitConfig(config, greenFields, stock(0n));
    expect(limited.reserved).toEqual([]);
    expect(limited.potionThresholdPercent).toBeUndefined();
    expect(limited.shortfalls).toEqual([{ itemId: "minor-health-potion", wanted: 5n, given: 0n }]);
  });

  it("descarta itens que a localidade não aceita reservar", () => {
    const other = parseRemembered(JSON.stringify({
      locationId: "green-fields", reserved: [{ itemId: "wolf-pelt", quantity: "3" }], potionThresholdPercent: 50,
    }));
    const limited = limitConfig(other, greenFields, () => 10n);
    expect(limited.reserved).toEqual([]);
    expect(limited.shortfalls).toEqual([]);
  });

  it("não envia limiar se a localidade não o aceita, nem sem configuração", () => {
    expect(limitConfig(config, noThreshold, stock(9n)).potionThresholdPercent).toBeUndefined();
    const empty = limitConfig(null, greenFields, stock(9n));
    expect(empty).toEqual({ reserved: [], potionThresholdPercent: undefined, shortfalls: [] });
  });

  it("usa o limiar padrão da localidade quando nenhum foi lembrado", () => {
    const noLimit = parseRemembered(JSON.stringify({
      locationId: "green-fields", reserved: [{ itemId: "minor-health-potion", quantity: "1" }], potionThresholdPercent: null,
    }));
    expect(limitConfig(noLimit, greenFields, stock(3n)).potionThresholdPercent).toBe(50);
  });

  it("suporta quantidades além do inteiro seguro", () => {
    const big = parseRemembered(JSON.stringify({
      locationId: "green-fields", reserved: [{ itemId: "minor-health-potion", quantity: "9007199254740993" }], potionThresholdPercent: null,
    }));
    expect(limitConfig(big, greenFields, stock(9007199254740992n)).reserved).toEqual([{ itemId: "minor-health-potion", quantity: "9007199254740992" }]);
  });
});

describe("localidade do reinício solo", () => {
  const all = [greenFields, eldoria, dungeon];

  it("prefere a última configuração e depois a última atividade, se liberadas", () => {
    expect(chooseSoloLocation(all, 12, ["eldoria-outskirts", "green-fields"])?.id).toBe("eldoria-outskirts");
    expect(chooseSoloLocation(all, 12, [null, "eldoria-outskirts"])?.id).toBe("eldoria-outskirts");
  });

  it("ignora localidades bloqueadas pelo nível, inexistentes ou de trio", () => {
    expect(chooseSoloLocation(all, 5, ["eldoria-outskirts", "green-fields"])?.id).toBe("green-fields");
    expect(chooseSoloLocation(all, 12, ["missing", "fang-den"])?.id).toBe("green-fields");
  });

  it("devolve nulo sem localidade solo liberada", () => {
    expect(chooseSoloLocation([eldoria, dungeon], 3, ["eldoria-outskirts"])).toBeNull();
    expect(chooseSoloLocation([], 3, [])).toBeNull();
  });
});

describe("sugestão de poções (D-348)", () => {
  const stock = (quantities: Record<string, bigint>) => (itemId: string) => quantities[itemId] ?? 0n;

  it("leva o que houver até 5 e nada quando não há estoque", () => {
    expect(suggestedReserve(greenFields, stock({ "minor-health-potion": 12n }))).toEqual([{ itemId: "minor-health-potion", quantity: "5" }]);
    expect(suggestedReserve(greenFields, stock({ "minor-health-potion": 2n }))).toEqual([{ itemId: "minor-health-potion", quantity: "2" }]);
    expect(suggestedReserve(greenFields, stock({}))).toEqual([]);
  });

  it("o total de 5 vale entre os tipos aceitos", () => {
    const two = { ...greenFields, reservableItems: ["a", "b"] };
    expect(suggestedReserve(two, stock({ a: 3n, b: 9n }))).toEqual([{ itemId: "a", quantity: "3" }, { itemId: "b", quantity: "2" }]);
  });

  it("uma escolha guardada, mesmo zero, não é substituída", () => {
    const zero = parseRemembered(JSON.stringify({ locationId: "green-fields", reserved: [], potionThresholdPercent: null }));
    expect(suggestsReserve(zero)).toBe(false);
    expect(suggestsReserve(null)).toBe(true);
    expect(suggestsReserve(parseRemembered(JSON.stringify({
      locationId: "green-fields", reserved: [], potionThresholdPercent: null, suggestReserve: true,
    })))).toBe(true);
  });
});
