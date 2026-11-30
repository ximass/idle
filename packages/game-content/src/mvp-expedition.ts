import type { CombatContent, GameRules, PveActivityRules } from "@medieval-rpg/game-types";
import { experimentalMvpSkillContent } from "./experimental-mvp-skills.js";
import {
  expeditionActivityRules,
  verticalSliceContent,
  verticalSliceRules,
} from "./experimental-vertical-slice.js";
import { freezeFixture } from "./experimental.js";

const contentVersion = "0.1.0-experimental.6";

export const mvpExpeditionActivityRules = freezeFixture<PveActivityRules>({
  ...expeditionActivityRules,
  version: "pve-activity-0.1.0-experimental.3",
  characterSkills: true,
});

export const mvpExpeditionRules = freezeFixture<GameRules>({
  ...verticalSliceRules,
  versions: { ...verticalSliceRules.versions, contentVersion },
});

export const mvpExpeditionContent = freezeFixture<CombatContent>({
  ...verticalSliceContent,
  contentVersion,
  skills: experimentalMvpSkillContent.skills,
});
