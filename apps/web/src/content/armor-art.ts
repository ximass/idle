/** Recortes das próprias camadas v2, sem a margem de alinhamento do corpo. */
const armorIcons = import.meta.glob<string>("../assets/characters/armor-icons-v2/*.png", {
  eager: true,
  import: "default",
});

export function armorArtSprite(definitionId: string): string | undefined {
  const path = `../assets/characters/armor-icons-v2/${definitionId}.png`;
  return Object.hasOwn(armorIcons, path) ? armorIcons[path] : undefined;
}
