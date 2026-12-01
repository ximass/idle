export const basicEngineVersion = "0.1.0-experimental.3";
export const skillEngineVersion = "0.1.0-experimental.4";
export const expandedSkillEngineVersion = "0.1.0-experimental.5";
export const advancedSkillEngineVersion = "0.1.0-experimental.6";
export const rankedArenaEngineVersion = "0.1.0-experimental.7";

export function supportsAdvancedSkills(engineVersion: string): boolean {
  return engineVersion === advancedSkillEngineVersion || engineVersion === rankedArenaEngineVersion;
}
