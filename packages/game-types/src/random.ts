export const RANDOM_ALGORITHM = "xoshiro128ss-v1";

/** Estado JSON do PRNG. As palavras são inteiros sem sinal de 32 bits. */
export interface RandomState {
  readonly algorithm: typeof RANDOM_ALGORITHM;
  readonly words: readonly [number, number, number, number];
}
