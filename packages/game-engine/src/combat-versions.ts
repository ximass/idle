export const basicEngineVersion = "0.1.0-experimental.3";
export const skillEngineVersion = "0.1.0-experimental.4";
export const expandedSkillEngineVersion = "0.1.0-experimental.5";
export const advancedSkillEngineVersion = "0.1.0-experimental.6";
export const rankedArenaEngineVersion = "0.1.0-experimental.7";
/** Habilidades avançadas e, somente aqui, ondas de inimigos (D-346). */
export const waveEngineVersion = "0.1.0-experimental.8";

export function supportsAdvancedSkills(engineVersion: string): boolean {
  return engineVersion === advancedSkillEngineVersion || engineVersion === rankedArenaEngineVersion
    || engineVersion === waveEngineVersion;
}
