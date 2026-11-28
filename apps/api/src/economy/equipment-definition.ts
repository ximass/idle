import { experimentalInventoryContent } from "@medieval-rpg/game-content";

export function equipmentDefinition({ definitionId, definitionVersion }: {
  definitionId: string;
  definitionVersion: string;
}) {
  if (definitionVersion !== experimentalInventoryContent.version) return undefined;
  return experimentalInventoryContent.equipment.find(({ id }) => id === definitionId);
}
