import bandit from "../assets/combat/bandit-lurker.png";
import eldoriaOutskirts from "../assets/combat/battlefield-eldoria-outskirts.png";
import hollowOakClearing from "../assets/combat/battlefield-hollow-oak-clearing.png";
import mistHollow from "../assets/combat/battlefield-mist-hollow.png";
import whisperingThicket from "../assets/combat/battlefield-whispering-thicket.png";
import warden from "../assets/combat/bone-warden.png";
import bear from "../assets/combat/forest-bear.png";
import spider from "../assets/combat/giant-spider.png";
import fields from "../assets/combat/green-fields.png";
import banshee from "../assets/combat/grieving-banshee.png";
import guardian from "../assets/combat/hollow-oak-guardian.png";
import captain from "../assets/combat/outlaw-captain.png";
import weaver from "../assets/combat/veiled-weaver.png";
import wisp from "../assets/combat/wandering-wisp.png";
import boar from "../assets/combat/wild-boar.png";

/**
 * Cenários de combate de 512×288. O fundo vem da localidade da atividade (`locationBattlefields`); `fields` é o
 * padrão seguro para localidade ausente ou desconhecida.
 */
export const battlefieldTextures = {
  fields,
  "eldoria-outskirts": eldoriaOutskirts,
  "whispering-thicket": whisperingThicket,
  "mist-hollow": mistHollow,
  "hollow-oak-clearing": hollowOakClearing,
} as const;

export type BattlefieldId = keyof typeof battlefieldTextures;

export const defaultBattlefield: BattlefieldId = "fields";

/** Localidade de combate para o cenário. Campos Verdes (inclusive a versão em trio aposentada) e o Covil usam o campo atual. */
export const locationBattlefields: Readonly<Record<string, BattlefieldId | undefined>> = {
  "green-fields": "fields",
  "green-fields-trio": "fields",
  "fang-den": "fields",
  "eldoria-outskirts": "eldoria-outskirts",
  "whispering-thicket": "whispering-thicket",
  "mist-hollow": "mist-hollow",
  "hollow-oak-clearing": "hollow-oak-clearing",
};

export function battlefieldFor(locationId: string | null | undefined): BattlefieldId {
  return (locationId && Object.hasOwn(locationBattlefields, locationId) ? locationBattlefields[locationId] : undefined) ?? defaultBattlefield;
}

/**
 * Ponte temporária para telas que ainda não informam a localidade: o monstro indica o cenário. O Fogo-fátuo aparece em
 * duas localidades e por isso não indica nenhuma. Quando a localidade chegar ao replay, `locationBattlefields` prevalece.
 */
const monsterBattlefields: Readonly<Record<string, BattlefieldId | undefined>> = {
  "forest-bear": "eldoria-outskirts",
  "giant-spider": "eldoria-outskirts",
  "veiled-weaver": "eldoria-outskirts",
  "bandit-lurker": "whispering-thicket",
  "outlaw-captain": "whispering-thicket",
  "bone-warden": "mist-hollow",
  "grieving-banshee": "mist-hollow",
  "hollow-oak-guardian": "hollow-oak-clearing",
};

export function battlefieldForMonsters(monsterIds: readonly (string | null)[]): BattlefieldId | undefined {
  for (const id of monsterIds) {
    const found = id !== null && Object.hasOwn(monsterBattlefields, id) ? monsterBattlefields[id] : undefined;
    if (found) return found;
  }
  return undefined;
}

/** Monstros com PNG estático próprio, pelo ID do conteúdo. O Lobo Selvagem usa a folha `wolf-motion`. */
export const monsterTextures = {
  "wild-boar": boar,
  "forest-bear": bear,
  "giant-spider": spider,
  "bandit-lurker": bandit,
  "wandering-wisp": wisp,
  "bone-warden": warden,
  "veiled-weaver": weaver,
  "outlaw-captain": captain,
  "grieving-banshee": banshee,
  "hollow-oak-guardian": guardian,
} as const;

/** Monstros da dungeon reutilizam as bases de Campos Verdes até a arte própria. */
export const monsterTextureAliases: Readonly<Record<string, "wild-wolf" | "wild-boar" | undefined>> = {
  "den-wolf": "wild-wolf",
  "bristleback-boar": "wild-boar",
  "ancient-tusk": "wild-boar",
};

/** Cenário do replay: a localidade manda; sem ela, o monstro indica; por fim, o campo padrão. */
export function battlefieldOf(locationId: string | null | undefined, monsterIds: readonly (string | null)[]): BattlefieldId {
  return locationId ? battlefieldFor(locationId) : battlefieldForMonsters(monsterIds) ?? defaultBattlefield;
}
