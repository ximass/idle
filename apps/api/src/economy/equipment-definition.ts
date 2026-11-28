import { experimentalInventoryCatalogs } from "@medieval-rpg/game-content";

export function equipmentDefinition({ definitionId, definitionVersion }: {
  definitionId: string;
  definitionVersion: string;
}) {
  const catalog = experimentalInventoryCatalogs.find(({ version }) => version === definitionVersion);
  return catalog?.equipment.find(({ id }) => id === definitionId);
}
