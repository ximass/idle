import type { ClassId, SkillDefinition } from "@medieval-rpg/game-types";
import { freezeFixture } from "./experimental.js";

type NamedSkill = readonly [id: string, name: string];

interface LegacySkillIdentity {
  readonly id: string;
  readonly name: string;
  readonly kind: SkillDefinition["kind"];
  readonly owner: Extract<SkillDefinition["owner"], { kind: "class" }>;
}

function specialization(
  classId: ClassId,
  specializationId: string,
  actives: readonly [NamedSkill] | readonly [NamedSkill, NamedSkill],
  passive: NamedSkill,
  ultimate: NamedSkill,
): readonly LegacySkillIdentity[] {
  const owner = { kind: "class", classId, specializationId } as const;
  return [
    ...actives.map(([id, name]) => ({ id, name, kind: "active" as const, owner })),
    { id: passive[0], name: passive[1], kind: "passive", owner },
    { id: ultimate[0], name: ultimate[1], kind: "ultimate", owner },
  ];
}

// D-289. As definições de execução são versionadas separadamente.
export const legacySkillCatalog = freezeFixture({
  version: "mvp-skills-1",
  skills: [
    ...specialization(
      "warrior",
      "defense",
      [["challenge", "Provocação"]],
      ["iron-skin", "Pele de Ferro"],
      ["unbreakable-fortress", "Fortaleza Inabalável"],
    ),
    ...specialization(
      "warrior",
      "offense",
      [
        ["brutal-strike", "Golpe Brutal"],
        ["whirlwind", "Redemoinho"],
      ],
      ["fury", "Fúria"],
      ["berserker-rage", "Ira do Berserker"],
    ),
    ...specialization(
      "warrior",
      "tactics",
      [["guard-break", "Quebra de Guarda"]],
      ["commander", "Comandante"],
      ["devastating-charge", "Investida Devastadora"],
    ),

    ...specialization(
      "archer",
      "marksmanship",
      [
        ["precise-shot", "Disparo Preciso"],
        ["piercing-arrow", "Flecha Perfurante"],
      ],
      ["expert-marksman", "Atirador Experiente"],
      ["ruin-arrow", "Flecha da Ruína"],
    ),
    ...specialization(
      "archer",
      "speed",
      [["double-shot", "Disparo Duplo"]],
      ["cadence", "Cadência"],
      ["relentless-barrage", "Rajada Implacável"],
    ),
    ...specialization(
      "archer",
      "traps",
      [["snaring-trap", "Armadilha Enredante"]],
      ["survivor", "Sobrevivente"],
      ["trap-field", "Campo de Armadilhas"],
    ),

    ...specialization(
      "mage",
      "fire",
      [["fireball", "Bola de Fogo"]],
      ["combustion", "Combustão"],
      ["meteor", "Meteoro"],
    ),
    ...specialization(
      "mage",
      "ice",
      [
        ["ice-lance", "Lança de Gelo"],
        ["ice-prison", "Prisão Glacial"],
      ],
      ["ice-armor", "Armadura de Gelo"],
      ["blizzard", "Nevasca"],
    ),
    ...specialization(
      "mage",
      "arcane",
      [["arcane-barrier", "Barreira Arcana"]],
      ["arcane-flow", "Fluxo Arcano"],
      ["arcane-overload", "Sobrecarga Arcana"],
    ),

    ...specialization(
      "rogue",
      "assassination",
      [["sneak-attack", "Ataque Furtivo"]],
      ["deadly-blade", "Lâmina Mortal"],
      ["blade-dance", "Dança das Lâminas"],
    ),
    ...specialization(
      "rogue",
      "poisons",
      [
        ["poisoned-blade", "Lâmina Envenenada"],
        ["weakening-toxin", "Toxina Debilitante"],
      ],
      ["toxicology", "Toxicologia"],
      ["epidemic", "Epidemia"],
    ),
    ...specialization(
      "rogue",
      "evasion",
      [["smoke-bomb", "Bomba de Fumaça"]],
      ["survival-instinct", "Instinto de Sobrevivência"],
      ["shadow-veil", "Véu das Sombras"],
    ),

    ...specialization(
      "cleric",
      "healing",
      [["heal", "Cura"]],
      ["steadfast-faith", "Fé Inabalável"],
      ["divine-miracle", "Milagre Divino"],
    ),
    ...specialization(
      "cleric",
      "holy-damage",
      [
        ["holy-judgment", "Julgamento Sagrado"],
        ["divine-flame", "Chama Divina"],
      ],
      ["conviction", "Convicção"],
      ["celestial-wrath", "Ira Celestial"],
    ),
    ...specialization(
      "cleric",
      "blessings",
      [["cleanse", "Dissipar"]],
      ["harmony", "Harmonia"],
      ["consecration", "Consagração"],
    ),

    ...specialization(
      "paladin",
      "protection",
      [["holy-shield", "Escudo Sagrado"]],
      ["protective-aura", "Aura Protetora"],
      ["holy-bastion", "Bastião Sagrado"],
    ),
    ...specialization(
      "paladin",
      "justice",
      [
        ["righteous-strike", "Golpe Justo"],
        ["divine-hammer", "Martelo Divino"],
      ],
      ["crusader", "Cruzado"],
      ["final-judgment", "Julgamento Final"],
    ),
    ...specialization(
      "paladin",
      "purification",
      [["purify", "Purificar"]],
      ["purity", "Pureza"],
      ["redemption", "Redenção"],
    ),
  ],
} as const);

// D-351 mantém os mesmos IDs, caminhos e nomes do catálogo histórico.
export type MvpSkillIdentity = Omit<LegacySkillIdentity, "kind"> & { readonly kind: "active" | "passive" };
export const mvpSkillCatalog = freezeFixture({
  version: "mvp-skills-3",
  skills: legacySkillCatalog.skills.map((skill): MvpSkillIdentity => ({
    ...skill, kind: skill.kind === "passive" ? "passive" : "active",
  })),
} as const);
