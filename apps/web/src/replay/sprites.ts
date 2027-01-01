import eldoriaOutskirts from "../assets/combat/battlefield-eldoria-outskirts.png";
import fangDen from "../assets/combat/battlefield-fang-den.png";
import hollowOakClearing from "../assets/combat/battlefield-hollow-oak-clearing.png";
import mistHollow from "../assets/combat/battlefield-mist-hollow.png";
import whisperingThicket from "../assets/combat/battlefield-whispering-thicket.png";
import fields from "../assets/combat/green-fields.png";

/**
 * Cenários de combate de 512×288. O fundo vem da localidade da atividade (`locationBattlefields`); `fields` é o
 * padrão seguro para localidade ausente ou desconhecida.
 */
export const battlefieldTextures = {
  fields,
  "fang-den": fangDen,
  "eldoria-outskirts": eldoriaOutskirts,
  "whispering-thicket": whisperingThicket,
  "mist-hollow": mistHollow,
  "hollow-oak-clearing": hollowOakClearing,
} as const;

export type BattlefieldId = keyof typeof battlefieldTextures;

export const defaultBattlefield: BattlefieldId = "fields";

/** Localidade de combate para o cenário. A versão em trio aposentada conserva Campos Verdes. */
export const locationBattlefields: Readonly<Record<string, BattlefieldId | undefined>> = {
  "green-fields": "fields",
  "green-fields-trio": "fields",
  "fang-den": "fang-den",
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
  "den-wolf": "fang-den",
  "bristleback-boar": "fang-den",
  "ancient-tusk": "fang-den",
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

/** O lobo do Covil e o selvagem compartilham a mesma folha animada. */
export const monsterTextureAliases: Readonly<Record<string, "wild-wolf" | undefined>> = {
  "den-wolf": "wild-wolf",
};

/** Cenário do replay: a localidade manda; sem ela, o monstro indica; por fim, o campo padrão. */
export function battlefieldOf(locationId: string | null | undefined, monsterIds: readonly (string | null)[]): BattlefieldId {
  return locationId ? battlefieldFor(locationId) : battlefieldForMonsters(monsterIds) ?? defaultBattlefield;
}
