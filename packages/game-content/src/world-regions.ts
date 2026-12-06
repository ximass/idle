import type { ActivityDrop, LocationDefinition, LocationEncounter, PveActivityRules, RarityWeights } from "@medieval-rpg/game-types";
import { classGearExpeditionRules } from "./class-gear.js";
import { freezeFixture } from "./experimental.js";
import { classArmorIds, classWeaponIds } from "./experimental-inventory.js";
import { equipment } from "./mvp-gear.js";

// Localidades solo do Bosque de Eldoria (D-333 a D-336, `docs/conteudo/m406-catalogo.md`, seções 3.1 a 3.5).
// Pesos, XP, ouro e drops são experimentais; a calibração final fica com a M4.07. Lendário fica em 0 até lá.

/** Expedições da região 2: pacing e regras de `classGearExpeditionRules`, com a duração do chefe no próprio encontro. */
export const worldExpeditionRules = freezeFixture<PveActivityRules>({
  ...classGearExpeditionRules,
  version: "pve-activity-0.1.0-experimental.11",
});

/** D-338: início com busca e encontros seguintes imediatos, com recargas preservadas. */
export const continuousExpeditionRules = freezeFixture<PveActivityRules>({
  ...worldExpeditionRules,
  version: "pve-activity-0.1.0-experimental.12",
  continuousEncounters: true,
});

export const autoPotionExpeditionRules = freezeFixture<PveActivityRules>({
  ...continuousExpeditionRules,
  version: "pve-activity-0.1.0-experimental.13",
  potion: { ...continuousExpeditionRules.potion, duringCombat: true },
});

/** Pesos de raridade (Comum, Incomum, Raro, Épico, Lendário), por categoria do monstro. */
export const worldCommonRarity: RarityWeights = [7_000, 2_400, 550, 50, 0];
export const worldEliteRarity: RarityWeights = [4_500, 3_500, 1_700, 300, 0];
export const worldBossRarity: RarityWeights = [3_000, 3_300, 2_800, 900, 0];

const offhandIds = ["wooden-shield", "leather-quiver", "enchanted-grimoire", "poison-pouch"] as const;
const tierTwoWeaponIds = ["iron-axe", "iron-longsword", "hunter-bow", "runed-staff", "steel-dagger", "iron-mace"] as const;

const stack = (itemId: string, chanceBps: number, quantity = 1): ActivityDrop => ({ kind: "stack", itemId, chanceBps, quantity });
const potion = (chanceBps: number): ActivityDrop => stack("minor-health-potion", chanceBps);

/** Equipamentos do comum: armaduras, armas de classe e mãos secundárias a 0,02%, armas de patamar 2 a 0,01%. */
function commonGear(accessories: readonly ActivityDrop[]): ActivityDrop[] {
  return [
    ...equipment(2, worldCommonRarity, ...classArmorIds, ...classWeaponIds, ...offhandIds),
    ...equipment(1, worldCommonRarity, ...tierTwoWeaponIds),
    ...accessories,
  ];
}

/** Equipamentos da elite: armaduras e armas de classe a 0,16%, mãos secundárias a 0,10%. */
function eliteGear(accessories: readonly ActivityDrop[]): ActivityDrop[] {
  return [
    ...equipment(16, worldEliteRarity, ...classArmorIds, ...classWeaponIds),
    ...equipment(10, worldEliteRarity, ...offhandIds),
    ...accessories,
  ];
}

/** Equipamentos do chefe: armaduras 0,07%, armas de classe 0,12%, mãos secundárias 0,09% e os acessórios de cerne 0,6%. */
function bossGear(): ActivityDrop[] {
  return [
    ...equipment(7, worldBossRarity, ...classArmorIds),
    ...equipment(12, worldBossRarity, ...classWeaponIds),
    ...equipment(9, worldBossRarity, ...offhandIds),
    ...equipment(60, worldBossRarity, "heartwood-amulet", "heartwood-ring"),
  ];
}

function encounter(
  monsterId: string, weight: number, experience: number, min: number, max: number, drops: readonly ActivityDrop[],
): LocationEncounter {
  return { monsterId, weight, experience, gold: { min, max }, drops };
}

/** L1, nível 10: urso, aranha-gigante e a elite Tecelã Venenosa. */
export const eldoriaOutskirts = freezeFixture<LocationDefinition>({
  id: "eldoria-outskirts",
  mode: "solo",
  minimumLevel: 10,
  encounters: [
    encounter("forest-bear", 5_500, 24, 5, 9, [
      stack("bear-hide", 3_000), potion(600), ...commonGear(equipment(8, worldCommonRarity, "thornwood-ring")),
    ]),
    encounter("giant-spider", 3_500, 29, 6, 10, [
      stack("spider-silk", 3_000), potion(600), ...commonGear(equipment(8, worldCommonRarity, "thornwood-ring")),
    ]),
    encounter("veiled-weaver", 1_000, 62, 12, 20, [
      stack("spider-silk", 8_000, 2), potion(2_500),
      ...eliteGear(equipment(150, worldEliteRarity, "bramble-necklace", "thornwood-ring")),
    ]),
  ],
});

/** L2, nível 14: salteador, fogo-fátuo e a elite Capitão Salteador. */
export const whisperingThicket = freezeFixture<LocationDefinition>({
  id: "whispering-thicket",
  mode: "solo",
  minimumLevel: 14,
  encounters: [
    encounter("bandit-lurker", 6_000, 34, 7, 13, [
      stack("iron-ore", 1_500, 2), potion(1_200), ...commonGear(equipment(6, worldCommonRarity, "outlaw-signet")),
    ]),
    encounter("wandering-wisp", 3_000, 38, 8, 14, [
      stack("moonbloom", 1_500), potion(800), ...commonGear(equipment(6, worldCommonRarity, "moonlit-pendant")),
    ]),
    encounter("outlaw-captain", 1_000, 77, 17, 27, [
      potion(3_000), stack("iron-ore", 5_000, 3), ...eliteGear(equipment(150, worldEliteRarity, "outlaw-signet")),
    ]),
  ],
});

/** L3, nível 17: fogo-fátuo, esqueleto guardião e a elite Alma Penada. */
export const mistHollow = freezeFixture<LocationDefinition>({
  id: "mist-hollow",
  mode: "solo",
  minimumLevel: 17,
  encounters: [
    encounter("wandering-wisp", 3_000, 38, 8, 14, [
      stack("moonbloom", 1_500), potion(800), ...commonGear(equipment(6, worldCommonRarity, "moonlit-pendant")),
    ]),
    encounter("bone-warden", 6_000, 43, 10, 16, [
      stack("iron-ore", 2_500, 2), potion(1_000), ...commonGear(equipment(6, worldCommonRarity, "moonlit-pendant")),
    ]),
    encounter("grieving-banshee", 1_000, 91, 21, 33, [
      potion(3_000), stack("moonbloom", 5_000, 3), ...eliteGear(equipment(150, worldEliteRarity, "moonlit-pendant")),
    ]),
  ],
});

/** Duração máxima do combate do chefe (D-330): o p95 medido chega a 104 s, e o padrão das regras (60 s) o encerraria. */
export const hollowOakBossMaxDurationMs = 180_000;

/** L4, nível 20 (D-336): localidade dedicada do segundo chefe, com um único encontro repetível. */
export const hollowOakClearing = freezeFixture<LocationDefinition>({
  id: "hollow-oak-clearing",
  mode: "solo",
  minimumLevel: 20,
  encounters: [
    {
      ...encounter("hollow-oak-guardian", 10_000, 90, 20, 34, [
        stack("hollow-oak-fragment", 10_000), potion(3_000), ...bossGear(),
      ]),
      maxDurationMs: hollowOakBossMaxDurationMs,
    },
  ],
});

/** Localidades solo da região 2, na ordem do catálogo. */
export const eldoriaLocations: readonly LocationDefinition[] = freezeFixture([
  eldoriaOutskirts, whisperingThicket, mistHollow, hollowOakClearing,
]);
