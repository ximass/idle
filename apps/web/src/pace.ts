import type { ActivityPace, Location } from "@medieval-rpg/contracts";

/**
 * Ritmo da expedição solo (D-350): o jogador escolhe, o servidor valida o nível e decide o que acontece. Os textos
 * resumem as simulações da etapa 3e (`docs/combate-em-ondas.md`) sem prometer um valor.
 */
export const paceIds = ["cautious", "normal", "aggressive"] as const satisfies readonly ActivityPace[];

export const paceText: Readonly<Record<ActivityPace, { name: string; summary: string }>> = {
  cautious: { name: "Cauteloso", summary: "menos inimigos, risco e ganho." },
  normal: { name: "Normal", summary: "mais inimigos; um ataca por vez." },
  aggressive: { name: "Agressivo", summary: "dois atacam; mais risco e ganho." },
};

type Paces = NonNullable<Location["paces"]>;

export interface PacedLocation {
  readonly paces?: Paces | undefined;
}

/** Os ritmos que a localidade publica, na ordem fixa; os acima do nível aparecem bloqueados. */
export function paceOptions(location: PacedLocation, level: number) {
  return paceIds.flatMap((id) => {
    const offered = location.paces?.find((pace) => pace.id === id);
    return offered === undefined ? [] : [{ id, ...paceText[id], minimumLevel: offered.minimumLevel, open: level >= offered.minimumLevel }];
  });
}

/**
 * Ritmo que o início envia: o preferido do herói, ou o Normal quando a localidade ou o nível não o permitem.
 * `pace` fica ausente em localidades sem ritmos (o chefe sozinho). `note` explica a troca.
 */
export function resolvePace(
  location: PacedLocation, level: number, preferred: ActivityPace | undefined,
): { pace: ActivityPace | undefined; note: string | null } {
  const options = paceOptions(location, level);
  const wanted = preferred ?? "normal";
  if (options.length === 0) {
    return { pace: undefined, note: wanted === "normal" ? null : "Este local é um combate único, sem escolha de ritmo." };
  }
  const found = options.find((option) => option.id === wanted);
  if (found?.open) return { pace: wanted, note: null };
  const reason = found === undefined ? "não existe aqui" : `exige o nível ${found.minimumLevel} aqui`;
  return { pace: "normal", note: `O ritmo ${paceText[wanted].name} ${reason}: a expedição sai no Normal.` };
}
