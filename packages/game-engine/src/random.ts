import { RANDOM_ALGORITHM, type RandomState } from "@medieval-rpg/game-types";
import { integer, requireValue } from "./numeric.js";

const uint32Range = 2 ** 32;
const uint32Mask = 0xffff_ffffn;
const fnvOffset = 0xcbf2_9ce4_8422_2325n;
const fnvPrime = 0x0100_0000_01b3n;
const splitMixIncrement = 0x9e37_79b9_7f4a_7c15n;

export interface RandomDraw {
  readonly value: number;
  readonly state: RandomState;
}

function hashPart(hash: bigint, part: unknown, field: string): bigint {
  requireValue(
    typeof part === "string" && part.length >= 1 && part.length <= 255,
    field,
    "esperado texto com 1 a 255 unidades UTF-16",
  );

  // FNV-1a de um byte de tamanho seguido pelas unidades UTF-16 little-endian.
  let next = BigInt.asUintN(64, (hash ^ BigInt(part.length)) * fnvPrime);
  for (let index = 0; index < part.length; index += 1) {
    const unit = part.charCodeAt(index);
    next = BigInt.asUintN(64, (next ^ BigInt(unit & 0xff)) * fnvPrime);
    next = BigInt.asUintN(64, (next ^ BigInt(unit >>> 8)) * fnvPrime);
  }
  return next;
}

function mixSplitMix64(word: bigint): bigint {
  let mixed = BigInt.asUintN(64, (word ^ (word >> 30n)) * 0xbf58_476d_1ce4_e5b9n);
  mixed = BigInt.asUintN(64, (mixed ^ (mixed >> 27n)) * 0x94d0_49bb_1331_11ebn);
  return mixed ^ (mixed >> 31n);
}

/** Cria o estado inicial de um fluxo a partir da semente e de seu caminho estável. */
export function createRandomState(seed: string, ...streamPath: readonly string[]): RandomState {
  let hash = hashPart(fnvOffset, seed, "seed");
  for (const [index, part] of streamPath.entries()) {
    hash = hashPart(hash, part, `streamPath[${index}]`);
  }

  const first = mixSplitMix64(BigInt.asUintN(64, hash + splitMixIncrement));
  const second = mixSplitMix64(BigInt.asUintN(64, hash + 2n * splitMixIncrement));
  return {
    algorithm: RANDOM_ALGORITHM,
    words: [
      Number(first & uint32Mask),
      Number(first >> 32n),
      Number(second & uint32Mask),
      Number(second >> 32n),
    ],
  };
}

/** Valida o estado recebido e cria uma cópia independente para retomar os sorteios. */
export function restoreRandomState(snapshot: unknown): RandomState {
  requireValue(
    typeof snapshot === "object" && snapshot !== null && !Array.isArray(snapshot),
    "randomState",
    "esperado objeto",
  );
  requireValue(
    "algorithm" in snapshot && snapshot.algorithm === RANDOM_ALGORITHM,
    "randomState.algorithm",
    "versão do PRNG incompatível",
  );
  requireValue(
    "words" in snapshot && Array.isArray(snapshot.words) && snapshot.words.length === 4,
    "randomState.words",
    "esperadas quatro palavras",
  );
  const s0 = integer(snapshot.words[0], "randomState.words[0]", 0, uint32Range - 1) >>> 0;
  const s1 = integer(snapshot.words[1], "randomState.words[1]", 0, uint32Range - 1) >>> 0;
  const s2 = integer(snapshot.words[2], "randomState.words[2]", 0, uint32Range - 1) >>> 0;
  const s3 = integer(snapshot.words[3], "randomState.words[3]", 0, uint32Range - 1) >>> 0;
  requireValue((s0 | s1 | s2 | s3) !== 0, "randomState.words", "estado todo zero");
  return { algorithm: RANDOM_ALGORITHM, words: [s0, s1, s2, s3] };
}

function rotateLeft(value: number, shift: number): number {
  return ((value << shift) | (value >>> (32 - shift))) >>> 0;
}

/** Executa uma transição do xoshiro128** 1.1 em um estado inicializado ou restaurado. */
export function nextRandomUint32(state: RandomState): RandomDraw {
  const [s0, s1, s2, s3] = state.words;
  const value = Math.imul(rotateLeft(Math.imul(s1, 5), 7), 9) >>> 0;
  const mixed2 = s2 ^ s0;
  const mixed3 = s3 ^ s1;
  return {
    value,
    state: {
      algorithm: RANDOM_ALGORITHM,
      words: [
        (s0 ^ mixed3) >>> 0,
        (s1 ^ mixed2) >>> 0,
        (mixed2 ^ (s1 << 9)) >>> 0,
        rotateLeft(mixed3, 11),
      ],
    },
  };
}

/** Sorteia em [0, upperExclusive) e avança o estado a cada tentativa. */
export function nextRandomInt(state: RandomState, upperExclusive: number): RandomDraw {
  const bound = integer(upperExclusive, "upperExclusive", 1, uint32Range);
  const limit = uint32Range - (uint32Range % bound);
  let draw = nextRandomUint32(state);
  while (draw.value >= limit) {
    draw = nextRandomUint32(draw.state);
  }
  return { value: draw.value % bound, state: draw.state };
}
