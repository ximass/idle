import {
  experimentalBalancedContent,
  experimentalBalancedRules,
  experimentalContent,
  experimentalPveSolo,
  experimentalRules,
  experimentalSkillContent,
  experimentalSkillPveTrio,
  experimentalSkillRules,
} from "@medieval-rpg/game-content";
import { calculateSecondaryStats } from "@medieval-rpg/game-engine";
import type {
  CharacterSnapshot,
  CombatContent,
  DiagnosticDuelInput,
  GameRules,
  PveTrioInput,
  SimulationInput,
  VersionRef,
} from "@medieval-rpg/game-types";
import { createCalibrationScenario } from "./calibration.js";

export const scenarioIds = ["diagnostic-duel", "pve-solo", "pve-trio", "pvp-trio"] as const;
type ScenarioId = (typeof scenarioIds)[number];

const bundles = [
  { rules: experimentalBalancedRules, content: experimentalBalancedContent },
  { rules: experimentalSkillRules, content: experimentalSkillContent },
  { rules: experimentalRules, content: experimentalContent },
];

export const availableVersions = bundles.map(({ rules }) => rules.versions);

export interface Scenario {
  readonly id: string;
  readonly description: string;
  readonly hypotheses: readonly string[];
  readonly rules: GameRules;
  readonly content: CombatContent;
  readonly input: SimulationInput | DiagnosticDuelInput;
}

const descriptions: Record<ScenarioId, string> = {
  "diagnostic-duel": "Duelo interno de diagnóstico com Guerreiro contra Mago",
  "pve-solo": "Mago contra Lobo",
  "pve-trio": "Guerreiro, Mago e Clérigo contra Lobo",
  "pvp-trio": "Guerreiro, Mago e Clérigo contra um trio espelhado",
};

function withoutSkills(member: CharacterSnapshot): CharacterSnapshot {
  return { ...member, build: { weaponId: member.build.weaponId, actions: [], passives: [] } };
}

function withFullResources(member: CharacterSnapshot): CharacterSnapshot {
  return {
    ...member,
    resources: { hp: member.secondaryStats.maxHp, mp: member.secondaryStats.maxMp },
  };
}

function withAdjustedMaxHp(member: CharacterSnapshot, rules: GameRules): CharacterSnapshot {
  if (rules.versions.contentVersion !== experimentalBalancedContent.contentVersion) return member;
  const historicalMaxHp = calculateSecondaryStats(member.primaryStats, experimentalSkillRules).maxHp;
  const adjustedMaxHp = calculateSecondaryStats(member.primaryStats, rules).maxHp;
  const maxHp = member.secondaryStats.maxHp + (adjustedMaxHp - historicalMaxHp);
  // As fixtures de PvE conservam a proporção inicial de vida com arredondamento inteiro.
  const hp = Math.round((member.resources.hp * maxHp) / member.secondaryStats.maxHp);
  return {
    ...member,
    secondaryStats: { ...member.secondaryStats, maxHp },
    resources: { ...member.resources, hp },
  };
}

function buildInput(id: ScenarioId, rules: GameRules): SimulationInput | DiagnosticDuelInput {
  const skillsEnabled = rules.skillCombat !== undefined;
  const mage = withAdjustedMaxHp(experimentalPveSolo.players[0], rules);
  const [skillWolf] = experimentalSkillPveTrio.enemies;
  const [warrior, trioMage, cleric] = experimentalSkillPveTrio.players;
  const players: PveTrioInput["players"] = skillsEnabled
    ? [
        withAdjustedMaxHp(warrior, rules),
        withAdjustedMaxHp(trioMage, rules),
        withAdjustedMaxHp(cleric, rules),
      ]
    : [withoutSkills(warrior), withoutSkills(trioMage), withoutSkills(cleric)];
  const { seed, maxDurationMs, consumables } = experimentalPveSolo;
  const base = { versions: rules.versions, seed, maxDurationMs };
  const enemies = skillsEnabled ? ([skillWolf] as const) : experimentalPveSolo.enemies;
  switch (id) {
    case "diagnostic-duel":
      return {
        ...base,
        attacker: withFullResources(players[0]),
        defender: withFullResources(skillsEnabled ? mage : withoutSkills(mage)),
      };
    case "pve-solo":
      return { ...base, mode: id, players: [mage], enemies, consumables };
    case "pve-trio":
      return { ...base, mode: id, players, enemies, consumables };
    case "pvp-trio":
      return {
        ...base,
        mode: id,
        maxDurationMs: 180_000,
        attackers: players,
        defenders: [
          { ...players[0], id: "rival-warrior" },
          { ...players[1], id: "rival-mage" },
          { ...players[2], id: "rival-cleric" },
        ],
      };
  }
}

export function createScenario(id: string, versions: Partial<VersionRef> = {}): Scenario {
  const bundle = bundles.find(({ rules }) => {
    const candidate = rules.versions;
    return (
      (versions.engineVersion === undefined || versions.engineVersion === candidate.engineVersion) &&
      (versions.contentVersion === undefined ||
        versions.contentVersion === candidate.contentVersion) &&
      (versions.schemaVersion === undefined || versions.schemaVersion === candidate.schemaVersion)
    );
  });
  if (bundle === undefined) {
    throw new RangeError(`Combinação de versões indisponível: ${JSON.stringify(versions)}`);
  }
  const calibration = createCalibrationScenario(id, bundle.rules, bundle.content);
  if (calibration !== undefined) return calibration;
  const scenarioId = scenarioIds.find((candidate) => candidate === id);
  if (scenarioId === undefined) throw new RangeError(`Cenário desconhecido: ${id}`);
  const input = buildInput(scenarioId, bundle.rules);
  const hypotheses = [
    "Atributos e coeficientes experimentais de Guerreiro, Mago e Clérigo.",
    bundle.rules.skillCombat === undefined
      ? "O motor básico usa apenas ataques de arma."
      : "As habilidades equipadas pertencem ao catálogo experimental.",
    "O prazo virtual é exclusivo. Uma batalha sem eliminação até o prazo termina em empate.",
  ];
  if (!("mode" in input) || input.mode === "pvp-trio") {
    hypotheses.push("A equipe de referência alterna entre ataque e defesa a cada execução.");
  }
  return { id: scenarioId, description: descriptions[scenarioId], hypotheses, input, ...bundle };
}
