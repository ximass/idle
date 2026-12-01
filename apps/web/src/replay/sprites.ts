import fields from "../assets/combat/green-fields.png";
import boar from "../assets/combat/wild-boar.png";

export const battlefieldTextures = { fields, "wild-boar": boar };

/** Monstros da dungeon reutilizam as bases de Campos Verdes até a arte própria (M4.06). */
export const monsterTextureAliases: Readonly<Record<string, "wild-wolf" | "wild-boar" | undefined>> = {
  "den-wolf": "wild-wolf",
  "bristleback-boar": "wild-boar",
  "ancient-tusk": "wild-boar",
};
