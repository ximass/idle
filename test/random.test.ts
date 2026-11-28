import { describe, expect, test } from "vitest";
import { experimentalPveSolo } from "../packages/game-content/src/index.js";
import {
  createRandomState,
  nextRandomInt,
  nextRandomUint32,
  restoreRandomState,
} from "../packages/game-engine/src/index.js";
import { BPS_SCALE, RANDOM_ALGORITHM, type RandomState } from "../packages/game-types/src/index.js";

function drawSequence(initialState: RandomState, count: number) {
  let state = initialState;
  const values: number[] = [];
  for (let index = 0; index < count; index += 1) {
    const draw = nextRandomUint32(state);
    values.push(draw.value);
    state = draw.state;
  }
  return { state, values };
}

describe("PRNG versionado", () => {
  test("reproduz o vetor de referência do xoshiro128** 1.1", () => {
    const state = restoreRandomState({ algorithm: "xoshiro128ss-v1", words: [1, 2, 3, 4] });
    const draws = drawSequence(state, 8);

    expect(draws.values).toEqual([
      11_520, 0, 5_927_040, 70_819_200, 2_031_721_883, 1_637_235_492, 1_287_239_034, 3_734_860_849,
    ]);
    expect(draws.state.words).toEqual([857_776_784, 3_957_087_773, 2_428_778_008, 3_837_013_768]);
  });

  test("reproduz o vetor de inicialização da fixture de combate", () => {
    const state = createRandomState(experimentalPveSolo.seed);

    expect(state.words).toEqual([3_669_303_712, 3_511_194_274, 3_000_529_212, 1_136_573_155]);
    expect(drawSequence(state, 4).values).toEqual([
      3_772_988_771, 3_516_036_542, 513_762_356, 3_140_280_622,
    ]);
  });

  test("reproduz o vetor de derivação com Unicode e dois segmentos", () => {
    const state = createRandomState("ação 🎲", "combat", "0");

    expect(state.words).toEqual([145_237_049, 1_769_296_853, 3_834_789_163, 265_619_603]);
    expect(drawSequence(state, 4).values).toEqual([
      3_487_447_231, 2_014_478_389, 3_033_920_482, 1_318_290_501,
    ]);
  });

  test("deriva fluxos pelo caminho, independentemente da ordem e do consumo de outro fluxo", () => {
    const seed = "expedition-1";
    const combat = createRandomState(seed, "combat", "4");
    const loot = createRandomState(seed, "loot", "4");

    expect(combat).not.toEqual(loot);
    expect(combat).not.toEqual(createRandomState(seed, "combat", "5"));
    expect(createRandomState(seed, "ab", "c")).not.toEqual(createRandomState(seed, "a", "bc"));
    expect(createRandomState(seed, "ab")).not.toEqual(createRandomState(`${seed}ab`));
    expect(createRandomState(seed, "loot", "4")).toEqual(loot);
    expect(drawSequence(combat, 17)).toEqual(drawSequence(createRandomState(seed, "combat", "4"), 17));
    expect(nextRandomUint32(loot)).toEqual(nextRandomUint32(createRandomState(seed, "loot", "4")));
  });

  test("retoma uma sequência após JSON e preserva o estado durante observações", () => {
    const initial = createRandomState("checkpoint");
    Object.freeze(initial.words);
    Object.freeze(initial);
    const continuous = drawSequence(initial, 32);
    const first = drawSequence(initial, 13);
    const snapshot: unknown = JSON.parse(JSON.stringify(first.state));
    const resumed = drawSequence(restoreRandomState(snapshot), 19);

    expect([...first.values, ...resumed.values]).toEqual(continuous.values);
    expect(resumed.state).toEqual(continuous.state);
    expect(drawSequence(restoreRandomState(snapshot), 19)).toEqual(resumed);
    expect(initial).toEqual(createRandomState("checkpoint"));
  });

  test("restaura palavras sem compartilhar a lista de entrada", () => {
    const snapshot = { algorithm: RANDOM_ALGORITHM, words: [1, 2, 3, 0xffff_ffff] };
    const state = restoreRandomState(snapshot);
    snapshot.words[0] = 9;

    expect(state.words).toEqual([1, 2, 3, 0xffff_ffff]);
  });

  test("valida semente e segmentos na fronteira do PRNG", () => {
    expect(() => createRandomState("x")).not.toThrow();
    expect(() => createRandomState("x".repeat(255))).not.toThrow();
    expect(() => createRandomState("")).toThrow(/seed/);
    expect(() => createRandomState("x".repeat(256))).toThrow(/seed/);
    expect(() => Reflect.apply(createRandomState, undefined, [1])).toThrow(/seed/);
    expect(() => createRandomState("seed", "combat", "")).toThrow(/streamPath\[1\]/);
    expect(() => createRandomState("seed", "x".repeat(256))).toThrow(/streamPath\[0\]/);
  });

  test("rejeita estados malformados ou com versão incompatível", () => {
    for (const snapshot of [null, [], "state"]) {
      expect(() => restoreRandomState(snapshot)).toThrow(/randomState.*objeto/);
    }
    expect(() => restoreRandomState({})).toThrow(/randomState\.algorithm/);
    expect(() => restoreRandomState({ algorithm: "xoshiro128ss-v2", words: [1, 2, 3, 4] })).toThrow(
      /randomState\.algorithm.*incompatível/,
    );
    expect(() => restoreRandomState({ algorithm: RANDOM_ALGORITHM, words: [1, 2, 3] })).toThrow(
      /randomState\.words.*quatro/,
    );
    for (const word of [-1, 0.5, 2 ** 32, Number.NaN, "4", undefined]) {
      expect(() => restoreRandomState({ algorithm: RANDOM_ALGORITHM, words: [1, word, 3, 4] })).toThrow(
        /randomState\.words\[1\]/,
      );
    }
    expect(() => restoreRandomState({ algorithm: RANDOM_ALGORITHM, words: [0, 0, 0, 0] })).toThrow(
      /estado todo zero/,
    );
  });
});

describe("sorteio inteiro", () => {
  test("aceita o último valor abaixo do limite e descarta o valor no limite de BPS", () => {
    const accepted = restoreRandomState({
      algorithm: RANDOM_ALGORITHM,
      words: [1, 3_915_429_386, 3, 4],
    });
    const rejected = restoreRandomState({ algorithm: RANDOM_ALGORITHM, words: [1, 4_473_923, 3, 4] });
    const lastDraw = nextRandomUint32(accepted);
    const rejectedDraw = nextRandomUint32(rejected);
    const nextDraw = nextRandomUint32(rejectedDraw.state);

    expect(lastDraw.value).toBe(4_294_959_999);
    expect(nextRandomInt(accepted, BPS_SCALE)).toEqual({ value: BPS_SCALE - 1, state: lastDraw.state });
    expect(rejectedDraw.value).toBe(4_294_960_000);
    expect(nextDraw.value).toBe(4_294_948_480);
    expect(nextRandomInt(rejected, BPS_SCALE)).toEqual({ value: 8_480, state: nextDraw.state });
  });

  test("valida a faixa e consome um sorteio inclusive quando há um único valor", () => {
    const state = createRandomState("limits");
    const draw = nextRandomUint32(state);

    expect(nextRandomInt(state, 1)).toEqual({ value: 0, state: draw.state });
    expect(nextRandomInt(state, 2 ** 32)).toEqual(draw);
    for (const bound of [0, -1, 0.5, 2 ** 32 + 1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => nextRandomInt(state, bound)).toThrow(/upperExclusive/);
    }
  });
});
