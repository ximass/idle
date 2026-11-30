import fields from "../assets/combat/green-fields.png";
import boar from "../assets/combat/wild-boar.png";
import wolf from "../assets/combat/wild-wolf.png";

export const battlefieldTextures = { fields, "wild-wolf": wolf, "wild-boar": boar };

/** Monstros da dungeon reutilizam as bases de Campos Verdes até a arte própria (M4.06). */
export const monsterTextureAliases: Readonly<Record<string, keyof typeof battlefieldTextures>> = {
  "den-wolf": "wild-wolf",
  "bristleback-boar": "wild-boar",
  "ancient-tusk": "wild-boar",
};
