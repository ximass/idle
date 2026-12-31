/** Contrato dos mapas de expedição (docs/combate-em-ondas.md, "Contrato do mapa").
 * Só apresentação: o motor não conhece coordenadas, obstáculos nem rotas. */
export interface FieldPoint { readonly x: number; readonly y: number }

export interface FieldProp extends FieldPoint {
  /** Quadro em `propFrames`. `x` e `y` marcam o centro da base no chão. */
  readonly frame: string;
}

export interface FieldMap {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  /** URL do chão opaco, do tamanho do mapa. */
  readonly ground: string;
  /** URL do atlas transparente dos objetos. */
  readonly props: string;
  readonly propFrames: Readonly<Record<string, { readonly x: number; readonly y: number; readonly width: number; readonly height: number }>>;
  readonly placements: readonly FieldProp[];
  /** Obstáculos em elipse, no chão. Atores os contornam. */
  readonly obstacles: readonly (FieldPoint & { readonly rx: number; readonly ry: number })[];
  /** Clareiras livres por onde o herói passa, em ordem de percurso circular. */
  readonly route: readonly FieldPoint[];
  /** Pontos de surgimento, junto a bordas, árvores e trilhas. */
  readonly spawns: readonly FieldPoint[];
}
