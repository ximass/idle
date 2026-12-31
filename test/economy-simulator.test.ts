import { beforeAll, describe, expect, test, vi } from "vitest";
import { economyFlows } from "../packages/game-content/src/index.js";
import { main } from "../apps/simulator/src/cli.js";
import {
  advanceEconomy, checkConservation, decodeEconomyState, type EconomyLedgerRow, type EconomyProfile, economyProfileIds,
  encodeEconomyState, findEconomyProfile, initialEconomyState, simulateEconomy, summarizeLedger, validateEconomyProfile,
} from "../apps/simulator/src/economy.js";

const hourMs = 3_600_000;

function run(args: readonly string[]) {
  const stdout = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  try {
    const code = main([...args]);
    return {
      code,
      out: stdout.mock.calls.map(([chunk]) => String(chunk)).join(""),
      err: stderr.mock.calls.map(([chunk]) => String(chunk)).join(""),
    };
  } finally {
    stdout.mockRestore();
    stderr.mockRestore();
  }
}

describe("simulador econômico (M4.07.c)", () => {
  let report: ReturnType<typeof simulateEconomy>;
  const days = new Map<string, ReturnType<typeof advanceEconomy>>();

  beforeAll(() => {
    report = simulateEconomy({ baseSeed: "m4.07-economy-test", days: 1 });
    for (const id of economyProfileIds) {
      const profile = findEconomyProfile(id);
      days.set(id, advanceEconomy(initialEconomyState(profile), profile, { baseSeed: "m4.07-economy-test", untilDay: 1 }));
    }
  }, 120_000);

  test("os quatro perfis de E-02 são válidos e fecham a conservação do ledger", () => {
    expect(economyProfileIds).toEqual(["hunter", "crafter", "mixed", "enhancer"]);
    for (const profile of report.profiles) expect(profile.conservation, profile.profileId).toEqual({ ok: true, differences: [] });
    const hunter = report.profiles.find(({ profileId }) => profileId === "hunter");
    expect(Number(hunter?.gold.emission)).toBeGreaterThan(0);
    expect(hunter?.final.quests).toBeGreaterThanOrEqual(1);
    for (const profile of report.profiles) {
      const banded = profile.bands.reduce((sum, band) => sum + BigInt(band.gold.emission), 0n);
      expect(banded, profile.profileId).toBe(BigInt(profile.gold.emission));
      expect(profile.questGoldShare.final).not.toBeNull();
    }
  });

  test("cada fonte entra uma vez, com a classe da tabela de fluxos", () => {
    for (const [id, { days: [day] }] of days) {
      const rows = day?.ledger ?? [];
      expect(rows.length, id).toBeGreaterThan(0);
      const keys = rows.map(({ flowId, asset, itemId, tier, rarity }) => `${flowId}|${asset}|${itemId}|${tier}|${rarity}`);
      expect(new Set(keys).size, id).toBe(keys.length);
      for (const row of rows) {
        const flow = economyFlows.find(({ id: flowId }) => flowId === row.flowId);
        expect(flow?.classes[row.asset], `${id} ${row.flowId} ${row.asset}`).toBe(row.flowClass);
        expect(row.quantity).not.toBe(0n);
        expect(row.flowClass).not.toBe("reservation");
        if (row.asset === "gold") expect(row.itemId).toBeNull();
        else expect(row.itemId).toEqual(expect.any(String));
        expect(row.tier === null).toBe(row.asset !== "equipment");
      }
      // A soma por fluxo e a soma por classe são a mesma partição do ledger.
      for (const asset of ["gold", "stacks", "equipment"] as const) {
        const net = (selected: readonly EconomyLedgerRow[]) => selected.filter((row) => row.asset === asset).reduce((sum, { quantity }) => sum + quantity, 0n);
        const byFlow = summarizeLedger(rows).filter((flow) => flow.asset === asset).reduce((sum, flow) => sum + flow.added - flow.removed, 0n);
        expect(byFlow, `${id} ${asset}`).toBe(net(rows));
      }
      // Todo o tempo das fases é atribuído a uma atividade ou ao ócio, para os três personagens.
      const total = Object.values(day?.characterMs ?? {}).reduce((sum, ms) => sum + ms, 0);
      const profile = findEconomyProfile(id);
      expect(total, id).toBe(3 * profile.sessions.reduce((sum, { activeMs, absenceMs }) => sum + activeMs + absenceMs, 0));
    }
  });

  test("o primeiro dia recruta o trio com as armas e as poções iniciais e paga a primeira missão", () => {
    const crafter = days.get("crafter")?.days[0]?.ledger ?? [];
    expect(crafter.filter(({ flowId }) => flowId === "starter-weapon").map(({ itemId, quantity }) => [itemId, quantity]))
      .toEqual([["acolyte-mace", 1n], ["apprentice-staff", 1n], ["training-sword", 1n]]);
    // D-348: 5 poções por classe recrutada.
    expect(crafter.filter(({ flowId }) => flowId === "starter-potions").map(({ itemId, quantity }) => [itemId, quantity]))
      .toEqual([["minor-health-potion", 15n]]);
    expect(crafter.find(({ flowId, asset }) => flowId === "quest-reward" && asset === "gold")?.quantity).toBe(50n);
  });

  test("a ausência sem reinício deixa o personagem ocioso depois da expedição (D-342)", () => {
    const profile: EconomyProfile = {
      ...findEconomyProfile("hunter"), id: "absent-hunter",
      sessions: [{ activeMs: 0, active: ["solo"], absenceMs: 12 * hourMs, absence: ["solo-once"] }],
    };
    const [day] = advanceEconomy(initialEconomyState(profile), profile, { baseSeed: "m4.07-economy-test", untilDay: 1 }).days;
    expect(day?.expeditions).toBe(3);
    expect(day?.characterMs.idle).toBeGreaterThan(day?.characterMs.solo ?? 0);
  });

  test("a conferência acusa estado alterado fora do ledger", () => {
    const profile = findEconomyProfile("crafter");
    const initial = initialEconomyState(profile);
    const result = days.get("crafter");
    if (result === undefined) throw new Error("dia ausente");
    const rows = result.days.flatMap(({ ledger }) => ledger);
    expect(checkConservation(initial, result.state, rows).ok).toBe(true);
    const tampered = decodeEconomyState(encodeEconomyState(result.state));
    tampered.gold += 1n;
    tampered.equipment.pop();
    expect(checkConservation(initial, tampered, rows).differences).toEqual([
      expect.stringContaining("ouro"), expect.stringContaining("equipamento"),
    ]);
  });

  test("é determinístico, depende da semente e não altera o estado recebido", () => {
    const options = { baseSeed: "m4.07-economy-test", days: 2, profiles: ["crafter", "mixed"] };
    expect(simulateEconomy(options)).toEqual(simulateEconomy(options));
    expect(simulateEconomy({ ...options, baseSeed: "outra" }).profiles).not.toEqual(simulateEconomy(options).profiles);
    const profile = findEconomyProfile("mixed");
    const state = days.get("mixed")?.state ?? initialEconomyState(profile);
    const before = encodeEconomyState(state);
    advanceEconomy(state, profile, { baseSeed: "m4.07-economy-test", untilDay: 2 });
    expect(encodeEconomyState(state)).toBe(before);
  }, 60_000);

  test("7 dias corridos equivalem à mesma simulação em cortes com o estado serializado", () => {
    const profile = findEconomyProfile("mixed");
    const options = { baseSeed: "m4.07-economy-test" };
    const whole = advanceEconomy(initialEconomyState(profile), profile, { ...options, untilDay: 7 });
    const first = advanceEconomy(initialEconomyState(profile), profile, { ...options, untilDay: 3 });
    const second = advanceEconomy(decodeEconomyState(encodeEconomyState(first.state)), profile, { ...options, untilDay: 7 });
    expect(second.state).toEqual(whole.state);
    expect([...first.days, ...second.days]).toEqual(whole.days);
    expect(advanceEconomy(whole.state, profile, { ...options, untilDay: 7 }).days).toEqual([]);
  }, 60_000);

  test("recusa perfis e cortes inválidos", () => {
    const hunter = findEconomyProfile("hunter");
    expect(() => validateEconomyProfile({ ...hunter, classes: ["warrior", "warrior", "mage"] })).toThrow(/distintas/);
    expect(() => validateEconomyProfile({
      ...hunter, sessions: [{ activeMs: 0, active: ["solo"], absenceMs: 13 * hourMs, absence: ["dungeon"] }],
    })).toThrow(/12 h/);
    expect(() => validateEconomyProfile({
      ...hunter, sessions: [...hunter.sessions, { activeMs: hourMs, active: ["solo"], absenceMs: 0, absence: ["solo"] }],
    })).toThrow(/24 h/);
    expect(() => validateEconomyProfile({ ...hunter, professionTasks: [{ kind: "craft", recipeIds: ["inexistente"] }, ...hunter.professionTasks.slice(1)] as unknown as EconomyProfile["professionTasks"] }))
      .toThrow(/receita/);
    expect(() => findEconomyProfile("trader")).toThrow(/desconhecido/);
    const state = initialEconomyState(hunter);
    expect(() => advanceEconomy(state, findEconomyProfile("crafter"), { baseSeed: "x", untilDay: 1 })).toThrow(/outro perfil/);
    expect(() => advanceEconomy({ ...state, day: 2 }, hunter, { baseSeed: "x", untilDay: 1 })).toThrow(/untilDay/);
    expect(() => simulateEconomy({ baseSeed: "x", days: 0 })).toThrow(/days/);
  });

  test("o CLI gera JSON e o ledger em CSV e valida as opções", () => {
    const json = run(["--activity", "economy", "--days", "1", "--profiles", "crafter", "--seed", "m4.07-economy-test"]);
    expect(json.code).toBe(0);
    const parsed = JSON.parse(json.out) as ReturnType<typeof simulateEconomy>;
    expect(parsed.configuration.days).toBe(1);
    expect(parsed.profiles.map(({ profileId }) => profileId)).toEqual(["crafter"]);
    const csv = run(["--activity", "economy", "--days", "1", "--profiles", "crafter", "--format", "csv"]);
    expect(csv.code).toBe(0);
    expect(csv.out.split("\r\n")[0]).toBe("profileId,day,flowId,flowClass,asset,itemId,tier,rarity,quantity");
    for (const args of [
      ["--activity", "economy", "--days", "0"], ["--activity", "economy", "--days", "61"],
      ["--activity", "economy", "--profiles", "trader"], ["--activity", "economy", "--profiles", "crafter,crafter"],
      ["--activity", "solo-location", "--days", "2"], ["--activity", "pvp-matrix", "--profiles", "crafter"],
    ]) expect(run(args).code, args.join(" ")).toBe(1);
  }, 30_000);
});
