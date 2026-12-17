import boarTuskPendant from "../assets/characters/equipment-v2/boar-tusk-pendant.png";
import brambleNecklace from "../assets/characters/equipment-v2/bramble-necklace.png";
import copperRing from "../assets/characters/equipment-v2/copper-ring.png";
import fangAmulet from "../assets/characters/equipment-v2/fang-amulet.png";
import heartwoodAmulet from "../assets/characters/equipment-v2/heartwood-amulet.png";
import heartwoodRing from "../assets/characters/equipment-v2/heartwood-ring.png";
import moonlitPendant from "../assets/characters/equipment-v2/moonlit-pendant.png";
import outlawSignet from "../assets/characters/equipment-v2/outlaw-signet.png";
import silverRing from "../assets/characters/equipment-v2/silver-ring.png";
import thornwoodRing from "../assets/characters/equipment-v2/thornwood-ring.png";

// Ícones próprios: pescoço e anel não ocupam camadas do corpo em escala de combate.
const accessories = new Map([
  ["boar-tusk-pendant", boarTuskPendant],
  ["bramble-necklace", brambleNecklace],
  ["copper-ring", copperRing],
  ["fang-amulet", fangAmulet],
  ["heartwood-amulet", heartwoodAmulet],
  ["heartwood-ring", heartwoodRing],
  ["moonlit-pendant", moonlitPendant],
  ["outlaw-signet", outlawSignet],
  ["silver-ring", silverRing],
  ["thornwood-ring", thornwoodRing],
]);

export function accessoryArtSprite(definitionId: string): string | undefined {
  return accessories.get(definitionId);
}
