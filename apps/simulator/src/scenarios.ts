import {
  areaVariantId,
  areaSkillBuilds,
  areaSkillCatalog,
  areaSkillContent,
  experimentalBalancedContent,
  experimentalBalancedRules,
  experimentalContent,
  experimentalMvpSkillContent,
  experimentalMvpSkillRules,
  experimentalPveSolo,
  experimentalRules,
  experimentalSkillContent,
  experimentalSkillPveTrio,
  experimentalSkillRules,
  mvpAlphaContent,
  mvpAlphaRules,
  mvpCombatContent,
  mvpCombatRules,
  type MvpSkillIdentity,
  mvpSkillCatalog,
  soloReferenceBuilds,
  soloReferenceContent,
  soloReferenceRules,
} from "@medieval-rpg/game-content";
import { calculateCharacterStats, calculateSecondaryStats, rankSkillLoadout } from "@medieval-rpg/game-engine";
import {
  type CharacterSnapshot,
  type ClassId,
  classIds,
  type CombatContent,
  type DiagnosticDuelInput,
  type EquippedAction,
  type GameRules,
  type PveTrioInput,
  type SimulationInput,
  type SkillId,
  type SkillLoadout,
  type VersionRef,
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
export const mvpTrioScenario = {
  id: "pve-mvp-trio",
  versions: experimentalMvpSkillRules.versions,
};
const soloReferences = new Map(classIds.map((classId) => [`pve-solo-reference-${classId}`, classId]));
export const soloReferenceScenarioIds = [...soloReferences.keys()];
const mvpBuildBundles = [
  { content: mvpCombatContent, rules: mvpCombatRules },
  { content: mvpAlphaContent, rules: mvpAlphaRules },
];
export const mvpBuildVersions = mvpBuildBundles.map(({ rules }) => rules.versions);
const mvpBuilds = new Map<string, { classId: ClassId; variant: number }>(classIds.flatMap((classId) =>
  [0, 1, 2].map((variant) => [`pve-mvp-build-${classId}-${variant + 1}`, { classId, variant }] as const),
));
export const mvpBuildScenarioIds = [...mvpBuilds.keys()];
const starterActions = {
  warrior: "brutal-strike",
  archer: "precise-shot",
  mage: "fireball",
  rogue: "sneak-attack",
  cleric: "holy-judgment",
  paladin: "righteous-strike",
} as const satisfies Record<ClassId, SkillId>;
const mvpStarters = new Map(classIds.map((classId) => [`pve-mvp-starter-${classId}`, classId]));
export const mvpStarterScenarioIds = [...mvpStarters.keys()];
export const mvpStarterVersions = mvpAlphaRules.versions;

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

function rankOneAction(skillId: SkillId): EquippedAction {
  return { skillId, rank: 1, condition: { kind: "always" } };
}

function buildSoloReferenceScenario(
  id: string, classId: ClassId,
  { content, rules, level, loadout, hypothesis }: {
    content: CombatContent; rules: GameRules; level: number; loadout: SkillLoadout; hypothesis: string;
  },
): Scenario {
  const definition = content.characters.find((entry) => entry.id === classId);
  const wolf = content.monsters.find((entry) => entry.id === "wild-wolf");
  if (definition === undefined || wolf === undefined) throw new RangeError("Conteúdo da referência solo ausente.");
  const stats = calculateCharacterStats({ definition, level,
    allocated: { strength: 0, intelligence: 0, vitality: 0, agility: 0, spirit: 0 } }, rules);
  const learned = [...loadout.actions.map(({ skillId }) => skillId), ...loadout.passives]
    .map((skillId) => ({ skillId, rank: 1 }));
  return {
    id,
    description: `Build solo de referência ${classId} contra o Lobo Selvagem`,
    hypotheses: [hypothesis],
    rules,
    content,
    input: {
      mode: "pve-solo",
      versions: rules.versions,
      seed: "solo-reference",
      maxDurationMs: 60_000,
      players: [{
        id: `reference-${classId}`, kind: "character", classId, level, position: "front", ...stats,
        build: { weaponId: soloReferenceBuilds[classId].weaponId, ...rankSkillLoadout(loadout, learned) },
        resources: { hp: stats.secondaryStats.maxHp, mp: stats.secondaryStats.maxMp },
      }],
      enemies: [{
        id: "reference-wolf", kind: "monster", monsterId: wolf.id, level: wolf.level, position: "front",
        primaryStats: wolf.primaryStats, secondaryStats: wolf.secondaryStats, build: wolf.build,
        resources: { hp: wolf.secondaryStats.maxHp, mp: wolf.secondaryStats.maxMp },
      }],
      consumables: [],
    },
  };
}

/** Catálogo e builds de referência das habilidades do conteúdo: os de `docs/habilidades-em-area.md` ou os de D-289. */
export function skillSource(content?: CombatContent): {
  readonly catalog: { readonly skills: readonly MvpSkillIdentity[] };
  readonly builds: Readonly<Record<ClassId, SkillLoadout & { readonly weaponId: string }>>;
} {
  return content?.contentVersion === areaSkillContent.contentVersion
    ? { catalog: areaSkillCatalog, builds: areaSkillBuilds }
    : { catalog: mvpSkillCatalog, builds: soloReferenceBuilds };
}

// Quarta ativa de cada variante histórica. As escolhas são do cenário, sem reserva de espaço no jogo.
const variantActions = {
  warrior: ["unbreakable-fortress", "berserker-rage", "devastating-charge"],
  archer: ["ruin-arrow", "relentless-barrage", "trap-field"],
  mage: ["meteor", "blizzard", "arcane-overload"],
  rogue: ["blade-dance", "epidemic", "shadow-veil"],
  cleric: ["divine-miracle", "celestial-wrath", "consecration"],
  paladin: ["holy-bastion", "final-judgment", "redemption"],
} as const satisfies Record<ClassId, readonly [string, string, string]>;

export function mvpBuildLoadout(classId: ClassId, variant: number, content?: CombatContent) {
  const { catalog, builds } = skillSource(content);
  const entries = catalog.skills.filter(({ owner }) => owner.classId === classId);
  const id = variantActions[classId][variant];
  const skillId = catalog === areaSkillCatalog && id ? areaVariantId(id) : id;
  if (!skillId || !entries.some((entry) => entry.id === skillId && entry.kind === "active")) {
    throw new RangeError("Ativa ausente na build de referência.");
  }
  const action = {
    skillId,
    condition: skillId === "divine-miracle" || skillId === "unbreakable-fortress"
      ? { kind: "self-hp-below", thresholdBps: 6_000 } as const
      : { kind: "always" } as const,
  };
  return {
    actions: [action, ...builds[classId].actions],
    passives: entries.filter(({ kind }) => kind === "passive")
      .filter((_, index) => index !== (variant + 2) % 3).map(({ id }) => id),
  };
}

function buildMvpTrioScenario(): Scenario {
  const [warrior, mage, cleric] = experimentalSkillPveTrio.players;
  const input: PveTrioInput = {
    ...experimentalSkillPveTrio,
    versions: mvpTrioScenario.versions,
    players: [
      {
        ...withAdjustedMaxHp(warrior, experimentalBalancedRules),
        build: {
          weaponId: warrior.build.weaponId,
          actions: ["guard-break", "brutal-strike", "challenge"].map(rankOneAction),
          passives: [{ skillId: "iron-skin", rank: 1 }],
        },
      },
      {
        ...withAdjustedMaxHp(mage, experimentalBalancedRules),
        build: {
          weaponId: mage.build.weaponId,
          actions: [
            {
              skillId: "arcane-barrier",
              rank: 1,
              condition: { kind: "self-hp-below", thresholdBps: 8_000 },
            },
            rankOneAction("ice-lance"),
            rankOneAction("fireball"),
          ],
          passives: [],
        },
      },
      {
        ...withAdjustedMaxHp(cleric, experimentalBalancedRules),
        build: {
          weaponId: cleric.build.weaponId,
          actions: [
            { skillId: "heal", rank: 1, condition: { kind: "ally-hp-below", thresholdBps: 8_000 } },
            rankOneAction("divine-flame"),
            rankOneAction("holy-judgment"),
          ],
          passives: [],
        },
      },
    ],
  };
  return {
    id: mvpTrioScenario.id,
    description: "Trio de referência com o primeiro conjunto de habilidades do MVP",
    hypotheses: [
      "Guerreiro, Mago e Clérigo com habilidades de rank 1 contra o Lobo experimental.",
      "Efeitos, níveis mínimos e coeficientes são parâmetros de calibração da Alpha.",
    ],
    rules: experimentalMvpSkillRules,
    content: experimentalMvpSkillContent,
    input,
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

function matchesVersions(candidate: VersionRef, requested: Partial<VersionRef>): boolean {
  return (
    (requested.engineVersion === undefined || requested.engineVersion === candidate.engineVersion) &&
    (requested.contentVersion === undefined ||
      requested.contentVersion === candidate.contentVersion) &&
    (requested.schemaVersion === undefined || requested.schemaVersion === candidate.schemaVersion)
  );
}

export function createScenario(id: string, versions: Partial<VersionRef> = {}): Scenario {
  const starter = mvpStarters.get(id);
  if (starter !== undefined) {
    if (!matchesVersions(mvpStarterVersions, versions)) {
      throw new RangeError(`Combinação de versões indisponível: ${JSON.stringify(versions)}`);
    }
    return buildSoloReferenceScenario(id, starter, {
      content: mvpAlphaContent, rules: mvpAlphaRules, level: 1,
      loadout: { actions: [rankOneAction(starterActions[starter])], passives: [] },
      hypothesis: "Nível 1 com o ponto inicial investido em uma ativa de rank 1 e a arma inicial.",
    });
  }
  const mvpBuild = mvpBuilds.get(id);
  if (mvpBuild !== undefined) {
    const bundle = mvpBuildBundles.find(({ rules }) => matchesVersions(rules.versions, versions));
    if (bundle === undefined) {
      throw new RangeError(`Combinação de versões indisponível: ${JSON.stringify(versions)}`);
    }
    return buildSoloReferenceScenario(id, mvpBuild.classId, {
      ...bundle, level: 7, loadout: mvpBuildLoadout(mvpBuild.classId, mvpBuild.variant),
      hypothesis: "Controle histórico de nível 7 com quatro ações e duas passivas de rank 1, arma inicial e pontos de atributos livres acumulados.",
    });
  }
  const soloClass = soloReferences.get(id);
  if (soloClass !== undefined) {
    if (!matchesVersions(soloReferenceRules.versions, versions)) {
      throw new RangeError(`Combinação de versões indisponível: ${JSON.stringify(versions)}`);
    }
    return buildSoloReferenceScenario(id, soloClass, {
      content: soloReferenceContent, rules: soloReferenceRules, level: 4,
      loadout: soloReferenceBuilds[soloClass],
      hypothesis: "Nível 4 com três ativas de rank 1, arma inicial e pontos de atributos livres acumulados.",
    });
  }
  if (id === mvpTrioScenario.id) {
    if (!matchesVersions(mvpTrioScenario.versions, versions)) {
      throw new RangeError(`Combinação de versões indisponível: ${JSON.stringify(versions)}`);
    }
    return buildMvpTrioScenario();
  }
  const bundle = bundles.find(({ rules }) => matchesVersions(rules.versions, versions));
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
