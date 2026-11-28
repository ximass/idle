import { experimentalSkillPveTrio } from "@medieval-rpg/game-content";
import { calculateCharacterStats, earnedFreeAttributePoints } from "@medieval-rpg/game-engine";
import type {
  CharacterSnapshot,
  CombatContent,
  EquippedAction,
  GameRules,
  PrimaryStats,
  PvpTrioInput,
} from "@medieval-rpg/game-types";
import type { Scenario } from "./scenarios.js";

const level = 30;
const calibrationCases = [
  {
    id: "warrior-vitality-vs-strength",
    mode: "diagnostic-duel",
    classId: "warrior",
    allocations: ["vitality", "strength"],
    description: "Guerreiro com VIT contra Guerreiro com FOR",
  },
  {
    id: "warrior-agility-vs-strength",
    mode: "diagnostic-duel",
    classId: "warrior",
    allocations: ["agility", "strength"],
    description: "Guerreiro com AGI contra Guerreiro com FOR",
  },
  {
    id: "mage-vitality-vs-intelligence",
    mode: "diagnostic-duel",
    classId: "mage",
    allocations: ["vitality", "intelligence"],
    description: "Mago com VIT contra Mago com INT",
  },
  {
    id: "pvp-reference-mirror",
    mode: "pvp-trio",
    opponentLevel: level,
    build: "reference",
    description: "Trios de referência espelhados no nível 30",
  },
  {
    id: "pvp-level-gap-5",
    mode: "pvp-trio",
    opponentLevel: 25,
    build: "reference",
    description: "Trios de referência nos níveis 30 e 25",
  },
  {
    id: "pvp-level-gap-10",
    mode: "pvp-trio",
    opponentLevel: 20,
    build: "reference",
    description: "Trios de referência nos níveis 30 e 20",
  },
  {
    id: "pvp-sustain-mirror",
    mode: "pvp-trio",
    opponentLevel: level,
    build: "sustain",
    description: "Trios com todos os pontos livres em ESP e habilidades de cura",
  },
  {
    id: "pvp-sustain-no-healing",
    mode: "pvp-trio",
    opponentLevel: level,
    build: "sustain-without-healing",
    description: "Trios com todos os pontos livres em ESP e slots de cura vazios",
  },
] as const;

type TrioBuild = Extract<(typeof calibrationCases)[number], { mode: "pvp-trio" }>["build"];
type CalibrationLevel = Extract<
  (typeof calibrationCases)[number],
  { mode: "pvp-trio" }
>["opponentLevel"];
type Allocation = "balanced" | keyof PrimaryStats;

const [warrior, mage, cleric] = experimentalSkillPveTrio.players;
const unallocated = { strength: 0, intelligence: 0, vitality: 0, agility: 0, spirit: 0 };
const focus: Partial<Record<CharacterSnapshot["classId"], keyof PrimaryStats>> = {
  warrior: "strength",
  mage: "intelligence",
  cleric: "spirit",
};
const cleanse: EquippedAction = { skillId: "cleanse", rank: 1, condition: { kind: "always" } };
const sustainActions: readonly EquippedAction[] = [
  { skillId: "heal", rank: 1, condition: { kind: "ally-hp-below", thresholdBps: 8_000 } },
  { skillId: "renewal", rank: 1, condition: { kind: "ally-hp-below", thresholdBps: 8_000 } },
  cleanse,
];
const attributeLabels = {
  strength: "FOR",
  intelligence: "INT",
  vitality: "VIT",
  agility: "AGI",
  spirit: "ESP",
};

function atLevel(
  fixture: CharacterSnapshot,
  combatantLevel: CalibrationLevel,
  allocation: Allocation,
  rules: GameRules,
  content: CombatContent,
): CharacterSnapshot {
  const definition = content.characters.find(({ id }) => id === fixture.classId);
  if (definition === undefined) throw new RangeError(`Classe sem definição: ${fixture.classId}`);
  const specialty = focus[fixture.classId];
  if (specialty === undefined)
    throw new RangeError(`Classe fora da calibração: ${fixture.classId}`);

  // Os únicos níveis da calibração são 20, 25 e 30.
  const budget = Number(earnedFreeAttributePoints(combatantLevel));
  const allocated =
    allocation === "balanced"
      ? {
          ...unallocated,
          vitality: Math.floor(budget / 2),
          [specialty]: Math.ceil(budget / 2),
        }
      : { ...unallocated, [allocation]: budget };
  const stats = calculateCharacterStats({ definition, level: combatantLevel, allocated }, rules);
  return {
    ...fixture,
    ...stats,
    level: combatantLevel,
    resources: { hp: stats.secondaryStats.maxHp, mp: stats.secondaryStats.maxMp },
  };
}

function buildTrio(
  combatantLevel: CalibrationLevel,
  build: TrioBuild,
  side: "reference" | "opponent",
  rules: GameRules,
  content: CombatContent,
): PvpTrioInput["attackers"] {
  const allocation = build === "reference" ? "balanced" : "spirit";
  const actions: CharacterSnapshot["build"]["actions"] =
    build === "reference" ? cleric.build.actions : build === "sustain" ? sustainActions : [cleanse];
  const healer = {
    ...cleric,
    build: { ...cleric.build, actions },
  };
  const buildMember = (fixture: CharacterSnapshot) => ({
    ...atLevel(fixture, combatantLevel, allocation, rules, content),
    id: `${side}-${fixture.classId}`,
  });
  return [buildMember(warrior), buildMember(mage), buildMember(healer)];
}

export const calibrationScenarioIds = calibrationCases.map(({ id }) => id);

export function createCalibrationScenario(
  id: string,
  rules: GameRules,
  content: CombatContent,
): Scenario | undefined {
  const fixture = calibrationCases.find((candidate) => candidate.id === id);
  if (fixture === undefined) return undefined;
  if (rules.skillCombat === undefined) {
    throw new RangeError("Os cenários de calibração exigem a versão com habilidades.");
  }
  const hypotheses = [
    "Classes de referência, coeficientes experimentais e armas de treino, sem bônus extras de equipamento.",
    "A referência alterna entre ataque e defesa. O prazo experimental é de 180 segundos.",
  ];
  const base = { versions: rules.versions, maxDurationMs: 180_000, seed: "calibration-fixture" };
  const scenario = { id, description: fixture.description, rules, content, hypotheses };
  if (fixture.mode === "diagnostic-duel") {
    const actor = fixture.classId === "warrior" ? warrior : mage;
    const [first, second] = fixture.allocations;
    hypotheses.push(
      `Nível ${level} nos dois lados e somente ataques básicos. Pontos livres concentrados em ${attributeLabels[first]} na referência e em ${attributeLabels[second]} no adversário.`,
    );
    const buildDuelist = (allocation: Allocation, side: string) => ({
      ...atLevel(actor, level, allocation, rules, content),
      id: `${side}-${actor.classId}`,
      build: { weaponId: actor.build.weaponId, actions: [], passives: [] },
    });
    return {
      ...scenario,
      input: {
        ...base,
        attacker: buildDuelist(first, "reference"),
        defender: buildDuelist(second, "opponent"),
      },
    };
  }
  hypotheses.push(
    `Guerreiro, Mago e Clérigo do nível ${level} contra os do nível ${fixture.opponentLevel}, com habilidades de rank 1.`,
    fixture.build === "reference"
      ? "Pontos livres divididos entre VIT e o atributo escolhido por classe (FOR, INT ou ESP)."
      : "Todos os pontos livres em ESP. O controle experimental retira Heal e Renewal de ambos os Clérigos.",
  );
  return {
    ...scenario,
    input: {
      ...base,
      mode: fixture.mode,
      attackers: buildTrio(level, fixture.build, "reference", rules, content),
      defenders: buildTrio(fixture.opponentLevel, fixture.build, "opponent", rules, content),
    },
  };
}
