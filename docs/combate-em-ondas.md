# Combate em ondas no mapa

Especificação de trabalho de D-346. A decisão aprovada em 31/12/2026 é a opção B: o motor controla **quando** cada inimigo surge, chega e ocupa uma vaga de ataque. O caminho desenhado no mapa é só apresentação. D-052 e D-053 continuam valendo: sem coordenadas, alcance, colisão ou rota no motor.

Tudo o que está marcado como _experimental_ é hipótese reversível, medida no simulador antes de chegar ao jogador.

## Vocabulário

| Termo | Significado |
| --- | --- |
| Trecho | Um combate finito do motor, com várias ondas. Substitui o encontro de um monstro nas novas expedições |
| Onda | Grupo de inimigos que surge junto |
| Surgir | O inimigo entra no mapa e começa a andar. Ainda não ataca nem pode ser alvo |
| Chegar | Termina a aproximação. Passa a poder ser alvo |
| Engajar | Ocupa uma vaga de ataque e começa a agir |
| Esperar | Chegou, mas não há vaga. Pode ser alvo, não age |

## Regras do motor

1. O trecho recebe todos os inimigos na entrada, já sorteados, com um plano opcional de ondas. Sem plano, o motor se comporta exatamente como hoje.
2. A primeira onda surge em 0 ms. A seguinte surge quando passa `intervalMs` desde a anterior **ou** quando o campo fica limpo, o que vier primeiro.
3. Uma onda que ultrapassaria `maxAlive` inimigos vivos em campo espera até caber inteira.
4. Cada inimigo chega `approachMs` depois de surgir.
5. No máximo `maxEngaged` inimigos agem ao mesmo tempo. Quem chega ocupa vaga livre; quando um engajado cai, entra quem espera há mais tempo. Desempate por ordem na entrada.
6. O intervalo de ataque do inimigo começa a contar ao engajar.
7. Só inimigos que chegaram podem ser alvo de ataque, habilidade, área, controle ou efeito periódico.
8. Sem alvo, o personagem não gasta habilidade ofensiva nem mana e não perde a janela pronta: ele age quando o próximo inimigo chegar. Curas e proteções seguem suas condições.
9. Vitória: todas as ondas surgiram e todos os inimigos caíram. Derrota: o lado do jogador caiu. O prazo do trecho é só um limite de segurança e resulta em empate.
10. Mesma entrada, regras e semente dão o mesmo resultado, com trace ligado ou não e com execução contínua ou segmentada em qualquer corte.

### Formato

`PveInputBase` ganha um campo opcional:

```ts
interface WavePlan {
  /** IDs de `enemies`, em ordem de onda. Cada inimigo aparece exatamente uma vez. */
  readonly waves: readonly (readonly CombatantId[])[];
  readonly intervalMs: Milliseconds;
  readonly approachMs: Milliseconds;
  readonly maxAlive: number;
  readonly maxEngaged: number;
}
```

O trace ganha um evento de presença, usado pela cena:

```ts
{ kind: "presence"; change: "spawn" | "arrive" | "engage"; atMs: Milliseconds; combatantId: CombatantId; wave: number }
```

O plano só é aceito em uma **nova versão do motor**. Versões anteriores o recusam e mantêm resultados idênticos.

## Regras da atividade

- Cada trecho sorteia suas ondas com o gerador da atividade. HP, MP e recargas passam ao trecho seguinte, como em D-338.
- **Recompensa por abate** _(experimental)_: XP, ouro e drops são concedidos por inimigo derrotado, na ordem das quedas, inclusive em trecho perdido, interrompido ou empatado. Inimigo vivo no corte não concede nada, o que mantém D-286. Cortar o trecho em qualquer ponto não muda os sorteios nem duplica recompensa.
- O nível ganho vale a partir do trecho seguinte (D-287).
- A primeira morte encerra a expedição (D-338). Poções seguem D-339.
- **Ritmo** _(experimental)_: `cautious`, `normal` e `aggressive` são conjuntos de parâmetros de ondas. Nesta fase existem só no conteúdo e no simulador.
- A localidade do chefe solo, a arena e a dungeon atual ficam fora desta fase. Atividades existentes terminam no executor de origem.

O ponto de partida de Campos Verdes foi 4 ondas de 1 a 2 inimigos, `intervalMs` 8.000, `approachMs` 2.000, `maxAlive` 4, `maxEngaged` 2. A medição mudou os dois valores centrais; os adotados estão em [Resultados da etapa 1a](#resultados-da-etapa-1a).

### O que medir

Por classe, nos níveis 1, 5 e 10, nos três ritmos e com o método de D-344 e D-345: abates e duração por expedição, XP e ouro por hora de jogo ativo, máximo e média de inimigos em campo, razão entre a melhor e a pior classe e parcela de recrutas com ao menos 5 vitórias. Comparar sempre com o executor atual.

## Mapa e câmera

- A vista é superior oblíqua, sem horizonte. O mapa é maior que a tela, e a câmera segue o herói.
- Zoom em níveis inteiros (1×, 2×, 3×), por botões, roda do mouse e pinça. Arrastar solta a câmera; um botão a recentraliza no herói.
- A profundidade vem da posição dos pés. Árvores e pedras podem encobrir atores.
- Os sprites atuais são espelhados para a esquerda ou a direita. Nas subidas, as seis classes e todos os monstros aparecem [de costas](arte/direcao-dos-sprites.md#passadas-no-campo). Quem espera abaixo do herói também pode aparecer de costas. Golpes, conjurações, reações e quedas usam a vista frontal.
- O mapa vale para a expedição solo ao vivo nas localidades que tiverem mapa e para a reprodução de trechos de ondas, que o campo fixo não comporta. Dungeon, arena e reprodução de encontros antigos mantêm a cena atual.
- O resultado vem sempre do servidor. A cena só escolhe por onde cada ator anda para estar no lugar certo na hora do evento confirmado.
- Valem as regras da interface: 320 px sem rolagem horizontal, retrato no celular, modo simplificado e movimento reduzido.

### Contrato do mapa

O tipo fica em `apps/web/src/field/field-map.ts`; cada mapa, em `apps/web/src/field/maps/<localidade>.ts`; a arte, em `apps/web/src/assets/combat/fields/<localidade>/`.

```ts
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
```

Campos Verdes mede 1.536 × 1.024 px.

## Entregas

| Etapa | Escopo | Arquivos |
| --- | --- | --- |
| 1a | Ondas no motor, atividade e simulador, com medição | `packages/game-types`, `packages/game-engine`, `packages/game-content`, `apps/simulator`, `test/` |
| 1b | Arte e dados do mapa de Campos Verdes | `apps/web/src/assets/combat/fields/`, `apps/web/src/field/maps/`, `docs/arte/geradores/` |
| 1c | Cena do mapa, câmera e zoom, com as regras atuais | Demais arquivos de `apps/web` |
| 2 | Executor, contrato e cena das ondas na expedição solo; guia do jogo | `packages/contracts`, `apps/api`, `apps/web` |
| 3 | Dungeon em salas, demais mapas, ritmos e recalibração da M4.07 | Ver o [recorte da etapa 3](#recorte-da-etapa-3) |

### Contrato da etapa 2

- O encontro da API ganha `waves` (`total` e `presence`), definido em `packages/contracts/src/activities.ts`. A cena mostra apenas quem já surgiu.
- Novas expedições solo em Campos Verdes usam o ritmo `normal`. As demais localidades e as expedições em andamento não mudam.
- O jogador ainda não escolhe o ritmo.

A etapa 2 só ativa as ondas para o jogador com parâmetros medidos na 1a.

### Recorte da etapa 3

Decisões D-347 a D-350. Quantidades são experimentais.

**Dungeon em salas (D-349).**

- Cada etapa e o chefe viram um combate `pve-trio` com plano de ondas fixo no conteúdo: as ondas listam monstros e não são sorteadas.
- A definição da etapa ganha as ondas da sala. Sem elas, o motor se comporta como hoje.
- A sala paga uma vez, quando todas as ondas caem. Não há recompensa por abate, e empate ou derrota encerra a run como hoje.
- HP, MP, poções e recuperação entre salas e entre runs seguem as regras vigentes da dungeon.
- Na sala do chefe, ele surge na primeira onda. A sala termina quando todos caem. O limite de duração do chefe continua valendo.
- Com o trio, `maxEngaged` pode ser maior que 1.

**Expedições em Eldoria.** Orla, Matagal e Vale correm em ondas, como Campos Verdes. A Clareira do Carvalho Oco mantém o combate único do chefe, agora no mapa.

**Ritmo (D-350).** O pedido de início leva `pace` (`cautious`, `normal` ou `aggressive`; ausente vale `normal`). A localidade informa os ritmos disponíveis e o nível mínimo de cada um. Cada ritmo é um executor próprio.

Contrato (`packages/contracts/src/activities.ts`, campos aditivos):

| Onde | Campo | Regra |
| --- | --- | --- |
| Início solo | `pace?` | O trio não aceita. Ausente vale `normal`. |
| Localidade | `paces?: [{ id, minimumLevel }]` | Ausente onde não há escolha (Clareira e Covil). O cliente compara com o nível do herói, como já faz com `minimumLevel`; não há `eligible`. |
| Atividade | `pace?` | Ausente nas atividades sem ritmo. O ritmo vem do executor gravado; não houve migração. |
| Encontro publicado | `waves?`, `monsters` | Nas salas do Covil, `waves` é a contagem de ondas e `monsters` lista todos os inimigos, com repetições (até 32). |
| Cena e replay | `waves` | Os mesmos `total` e `presence` da expedição solo, também nas salas do trio. |

Recusas: 400 "A localidade não oferece esse ritmo."; 409 "Nível insuficiente para esse ritmo: exige o nível N."; abaixo do nível da própria localidade segue "Nível insuficiente para a localidade.". A mesma chave de operação com outro ritmo é conflito (409).

**Mapas.** Seguem o mesmo contrato e a mesma escala de Campos Verdes. O do Covil é um interior: o percurso (`route`) passa por quatro salas, na ordem das etapas.

## Resultados da etapa 1a

Motor, atividade e simulador implementados em 31/12/2026. Todos os valores de ritmo abaixo são _experimentais_. Nada foi ligado à API nem ao jogador.

### Versões

| Item | Versão |
| --- | --- |
| Motor com ondas | `0.1.0-experimental.8` (`waveCombatRules`) |
| Conteúdo de combate | `0.1.0-experimental.12` (`classGearContent`, sem mudança) |
| Atividade | `pve-activity-0.1.0-experimental.14-cautious`, `-normal` e `-aggressive` (`waveExpeditionRules`) |
| Referência "atual" | `pve-activity-0.1.0-experimental.13` no motor `0.1.0-experimental.6` |

Motores anteriores recusam o plano. Uma amostra dos cenários, dos relatórios solo e da comparação com a dungeon gera saída idêntica, byte a byte, antes e depois da mudança.

### Interpretações adotadas

- Trecho máximo de 600 s (`encounterMaxMs` das novas regras).
- Sem alvo, a janela fica pronta. Ela volta na chegada do próximo inimigo, ou quando uma cura ou proteção sai da recarga. A espera dura no máximo `approachMs`. Uma cura que passe a valer só por regeneração de mana ou por dano contínuo residual aguarda a chegada.
- Habilidades com alvo em si ou em aliados contam como cura ou proteção, mesmo com condição "sempre".
- O plano é recusado se algum inimigo tiver aura sobre aliados. Os monstros atuais não têm.
- Cada abate conta uma vitória (`totals.victories`), o que preserva o sentido de "monstros derrotados" usado pelas missões. `defeats`, `draws` e `interrupted` contam um por trecho.
- `lastEncounter.monsterId` e o resumo do trecho usam o monstro do primeiro inimigo.

### Método

- Perfil `equipped` (variante 1, inventário vigente), 10 poções, níveis 1, 5 e 10 fixos, 12 h por célula, reinício imediato a cada fim (D-344 e D-345). A XP é contada sem subir de nível.
- Abates e minutos por expedição excluem a última expedição, cortada pelo total de horas. Com poucas expedições completas (Arqueiro cauteloso no nível 10 tem 4), a média é pouco estável.
- Recruta: nível 1, arma inicial, sem pontos, equipamento ou habilidades, 5 poções, 200 sementes por classe.
- Máximo e média de inimigos em campo vêm do trace de cada trecho concluído. A média é ponderada pelo tempo de combate e inclui quem ainda se aproxima.
- Sementes base `waves-1a-calibracao` e `waves-1a-validacao`. As tabelas por classe são da calibração; a validação repete as razões com diferença de até 0,03.

```bash
pnpm --filter @medieval-rpg/game-types --filter @medieval-rpg/game-content --filter @medieval-rpg/game-engine --filter @medieval-rpg/simulator run build
node apps/simulator/dist/cli.js --activity waves --seed waves-1a-calibracao --hours 12 --runs 200
node apps/simulator/dist/cli.js --activity waves --seed waves-1a-validacao --hours 12 --runs 200
```

### Parâmetros adotados

| Ritmo | Ondas | Inimigos por onda | `intervalMs` | `approachMs` | `maxAlive` | `maxEngaged` |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| cautious | 4 | 1 | 12.000 | 3.000 | 2 | 1 |
| normal | 4 | 1 a 2 | 8.000 | 3.000 | 4 | 1 |
| aggressive | 4 | 2 a 3 | 6.000 | 3.000 | 6 | 2 |

Mudanças em relação ao ponto de partida de Campos Verdes:

- **`maxEngaged` 2 para 1 no `normal`.** Com duas vagas e aproximação de 2.000 ms (varredura de calibração, 60 sementes), o recruta chegava a 5 abates em só 35% (Guerreiro), 17% (Arqueiro), 7% (Mago), 55% (Ladino), 0% (Clérigo) e 5% (Paladino) das sementes. As ondas continuam se acumulando no mapa, mas uma ataca por vez.
- **`approachMs` 2.000 para 3.000.** A aproximação é o único tempo igual para todas as classes, então reduz a dispersão e também o ouro por hora. Na varredura de calibração (4 h por célula, 100 sementes de recruta, script descartável), com `maxAlive` 3 (o adotado, 4, dá resultados quase iguais):

| `approachMs` | Razão de ouro/h nos níveis 1 / 5 / 10 | Ouro/h médio nos níveis 1 / 5 / 10 |
| ---: | --- | --- |
| 2.000 | 1,38 / 1,83 / 1,75 | 1031 / 1567 / 2358 |
| 3.000 | 1,36 / 1,72 / 1,55 | 998 / 1468 / 2021 |
| 4.000 | 1,35 / 1,62 / 1,41 | 974 / 1384 / 1808 |
| 5.000 | 1,34 / 1,55 / 1,31 | 954 / 1322 / 1663 |

O valor 3.000 é um meio-termo. Alongar mais a caminhada fecharia a razão no nível 10 ao custo de cerca de um terço do ouro por hora nesse nível em relação ao executor atual, e ainda não fecharia no nível 5.

### Recrutas

Parcela com ao menos 5 abates, em % (calibração; validação) e mediana de abates da calibração.

| Ritmo | Guerreiro | Arqueiro | Mago | Ladino | Clérigo | Paladino |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| atual | 100,0; 100,0 (8) | 100,0; 99,5 (6) | 93,5; 92,0 (5) | 100,0; 100,0 (9) | 29,0; 27,0 (4) | 100,0; 98,5 (5) |
| cautious | 100,0; 100,0 (12) | 100,0; 100,0 (8) | 100,0; 100,0 (7) | 100,0; 100,0 (15) | 62,0; 53,5 (5) | 100,0; 100,0 (7) |
| normal | 100,0; 100,0 (9) | 100,0; 100,0 (7) | 96,0; 97,5 (5) | 100,0; 100,0 (10) | 37,0; 26,5 (4) | 99,0; 100,0 (6) |
| aggressive | 0,5; 0,0 (3) | 0,0; 0,0 (3) | 0,0; 0,0 (2) | 14,5; 12,5 (4) | 0,0; 0,0 (2) | 0,0; 0,0 (3) |

### Dispersão e rendimento

| Ritmo | Nível | Razão de ouro/h (calibração; validação) | Razão de XP/h | Ouro/h médio | XP/h médio | Ouro/h contra o atual |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| atual | 1 | 1,52; 1,51 | 1,52; 1,52 | 1099 | 5295 | — |
| atual | 5 | 2,02; 2,01 | 2,02; 2,02 | 1615 | 7778 | — |
| atual | 10 | 2,16; 2,18 | 2,17; 2,17 | 2591 | 12478 | — |
| cautious | 1 | 1,27; 1,25 | 1,26; 1,25 | 930 | 4478 | -15% |
| cautious | 5 | 1,60; 1,61 | 1,59; 1,60 | 1309 | 6297 | -19% |
| cautious | 10 | 1,49; 1,47 | 1,48; 1,47 | 1767 | 8510 | -32% |
| normal | 1 | 1,37; 1,36 | 1,36; 1,36 | 1000 | 4830 | -9% |
| normal | 5 | 1,74; 1,71 | 1,72; 1,72 | 1459 | 7027 | -10% |
| normal | 10 | 1,52; 1,54 | 1,53; 1,53 | 2027 | 9741 | -22% |
| aggressive | 1 | 1,40; 1,40 | 1,41; 1,40 | 908 | 4379 | -17% |
| aggressive | 5 | 2,14; 2,14 | 2,13; 2,13 | 1488 | 7150 | -8% |
| aggressive | 10 | 2,02; 2,03 | 2,01; 2,03 | 2325 | 11175 | -10% |

### Abates e minutos por expedição

| Ritmo | Nível | Guerreiro | Arqueiro | Mago | Ladino | Clérigo | Paladino |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| atual | 1 | 12,8 / 1,47 | 9,1 / 1,26 | 9,2 / 1,19 | 12,7 / 1,44 | 7 / 1,2 | 8,3 / 1,27 |
| atual | 5 | 56,4 / 4,17 | 29,1 / 2,42 | 28,5 / 2,77 | 51,2 / 3,65 | 11,2 / 1,6 | 21,4 / 2,34 |
| atual | 10 | 123,3 / 7,65 | 205,5 / 9,49 | 138,5 / 7,87 | 185,7 / 7,25 | 40,7 / 3,44 | 111,2 / 8,6 |
| cautious | 1 | 16 / 2,45 | 14,4 / 2,28 | 16,7 / 2,45 | 19 / 2,71 | 12 / 2,14 | 12,1 / 2,1 |
| cautious | 5 | 90,8 / 8,9 | 54,2 / 5,73 | 74,4 / 7,99 | 88,2 / 8,78 | 20,2 / 3,15 | 46,9 / 5,87 |
| cautious | 10 | 278,2 / 24,04 | 2322 / 168,93 | 511,6 / 39,3 | 658,1 / 47,05 | 79,7 / 8,4 | 207,4 / 20,26 |
| normal | 1 | 13 / 1,84 | 11,3 / 1,66 | 11,7 / 1,64 | 14,5 / 1,82 | 9,2 / 1,56 | 10,2 / 1,66 |
| normal | 5 | 59,1 / 5,01 | 36,3 / 3,32 | 35,7 / 3,69 | 57,7 / 4,86 | 15,7 / 2,28 | 28,5 / 3,36 |
| normal | 10 | 144,8 / 10,85 | 455,2 / 29,04 | 198,8 / 13,65 | 314,8 / 19,02 | 52,4 / 4,86 | 99,5 / 8,53 |
| aggressive | 1 | 5,4 / 0,85 | 5 / 0,8 | 5,1 / 0,81 | 6,1 / 0,82 | 4,2 / 0,79 | 4,7 / 0,84 |
| aggressive | 5 | 24,8 / 1,8 | 17 / 1,44 | 11,7 / 1,32 | 16,2 / 1,34 | 7,1 / 1,1 | 12,4 / 1,63 |
| aggressive | 10 | 40,4 / 2,63 | 60,3 / 3,06 | 37,7 / 2,4 | 65,8 / 3,03 | 22,7 / 2,11 | 28,7 / 2,46 |

### Ouro e XP por hora

| Ritmo | Nível | Guerreiro | Arqueiro | Mago | Ladino | Clérigo | Paladino |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| atual | 1 | 1259 / 6135 | 1070 / 5147 | 1140 / 5486 | 1301 / 6266 | 856 / 4118 | 967 / 4616 |
| atual | 5 | 1995 / 9590 | 1768 / 8508 | 1507 / 7278 | 2070 / 9936 | 1024 / 4926 | 1324 / 6426 |
| atual | 10 | 2374 / 11417 | 3196 / 15337 | 2587 / 12442 | 3765 / 18167 | 1742 / 8381 | 1881 / 9125 |
| cautious | 1 | 956 / 4607 | 925 / 4430 | 1004 / 4816 | 1034 / 4972 | 813 / 3946 | 850 / 4096 |
| cautious | 5 | 1509 / 7230 | 1387 / 6690 | 1358 / 6561 | 1472 / 7094 | 944 / 4539 | 1184 / 5672 |
| cautious | 10 | 1694 / 8213 | 2015 / 9749 | 1923 / 9236 | 2076 / 9918 | 1392 / 6704 | 1500 / 7239 |
| normal | 1 | 1040 / 5007 | 997 / 4820 | 1041 / 5006 | 1172 / 5662 | 857 / 4159 | 896 / 4323 |
| normal | 5 | 1736 / 8330 | 1583 / 7704 | 1418 / 6800 | 1761 / 8419 | 1015 / 4882 | 1239 / 6028 |
| normal | 10 | 1962 / 9448 | 2312 / 11099 | 2151 / 10341 | 2426 / 11684 | 1593 / 7623 | 1717 / 8252 |
| aggressive | 1 | 929 / 4504 | 894 / 4363 | 937 / 4505 | 1089 / 5240 | 779 / 3710 | 821 / 3956 |
| aggressive | 5 | 2026 / 9708 | 1742 / 8347 | 1315 / 6324 | 1774 / 8578 | 948 / 4551 | 1122 / 5391 |
| aggressive | 10 | 2249 / 10855 | 2912 / 13940 | 2311 / 11102 | 3184 / 15302 | 1578 / 7606 | 1714 / 8247 |

### Inimigos em campo (máximo / média)

| Ritmo | Nível | Guerreiro | Arqueiro | Mago | Ladino | Clérigo | Paladino |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| atual | 1 | 1 / 1 | 1 / 1 | 1 / 1 | 1 / 1 | 1 / 1 | 1 / 1 |
| atual | 5 | 1 / 1 | 1 / 1 | 1 / 1 | 1 / 1 | 1 / 1 | 1 / 1 |
| atual | 10 | 1 / 1 | 1 / 1 | 1 / 1 | 1 / 1 | 1 / 1 | 1 / 1 |
| cautious | 1 | 2 / 1,01 | 2 / 1 | 2 / 1 | 2 / 1 | 2 / 1,01 | 2 / 1,01 |
| cautious | 5 | 1 / 1 | 2 / 1 | 2 / 1 | 2 / 1 | 2 / 1 | 2 / 1 |
| cautious | 10 | 1 / 1 | 1 / 1 | 2 / 1 | 1 / 1 | 2 / 1 | 2 / 1 |
| normal | 1 | 4 / 2,14 | 4 / 2,16 | 4 / 2,11 | 4 / 2,02 | 4 / 2,26 | 4 / 2,25 |
| normal | 5 | 4 / 1,57 | 4 / 1,63 | 4 / 1,79 | 4 / 1,53 | 4 / 2,16 | 4 / 1,96 |
| normal | 10 | 4 / 1,46 | 3 / 1,39 | 4 / 1,45 | 4 / 1,4 | 4 / 1,67 | 4 / 1,6 |
| aggressive | 1 | 6 / 4,65 | 6 / 4,67 | 6 / 4,64 | 6 / 4,55 | 6 / 4,73 | 6 / 4,71 |
| aggressive | 5 | 6 / 3,66 | 6 / 3,68 | 6 / 3,8 | 6 / 3,74 | 6 / 4,38 | 6 / 3,98 |
| aggressive | 10 | 6 / 3,35 | 6 / 2,77 | 6 / 3,08 | 6 / 2,52 | 6 / 3,77 | 6 / 3,66 |

### Hipótese não aplicada: intervalos de arma propostos na M4.07.e

Mesmos parâmetros de ritmo, com os intervalos de arma que aguardam aprovação no [plano](implementation-plan.md) (M4.07.e) trocados em memória por um script descartável. 12 h por célula e 200 sementes de recruta. O conteúdo não foi alterado.

| Semente | Variante | Recrutas com 5 abates (Gue/Arq/Mag/Lad/Clé/Pal) | Razão nível 1 | Razão nível 5 | Razão nível 10 |
| --- | --- | --- | ---: | ---: | ---: |
| calibração | atual | 100 / 100 / 94 / 100 / 100 / 100 | 1,35 | 1,57 | 1,37 |
| calibração | cautious | 100 / 100 / 100 / 100 / 100 / 100 | 1,22 | 1,38 | 1,14 |
| calibração | normal | 100 / 100 / 96 / 100 / 100 / 99 | 1,31 | 1,42 | 1,12 |
| calibração | aggressive | 1 / 0 / 0 / 14 / 0 / 0 | 1,33 | 1,81 | 1,30 |
| validação | atual | 100 / 100 / 92 / 100 / 99 / 99 | 1,36 | 1,55 | 1,38 |
| validação | cautious | 100 / 100 / 100 / 100 / 100 / 100 | 1,23 | 1,39 | 1,13 |
| validação | normal | 100 / 100 / 98 / 100 / 99 / 100 | 1,29 | 1,38 | 1,14 |
| validação | aggressive | 0 / 0 / 0 / 13 / 0 / 0 | 1,33 | 1,79 | 1,30 |

Com essa troca, o `normal` leva todas as classes à meta de recrutas e fica em 1,31, 1,42 e 1,12 (calibração) e 1,29, 1,38 e 1,14 (validação).

### O que não atende

- **Clérigo recruta.** No `normal` chega a 5 abates em 37% e 26,5% das sementes, contra a meta de 80%. No executor atual já fica em 29% e 27%. Os parâmetros de onda não resolvem: a causa é a arma inicial. A troca proposta na M4.07.e (`acolyte-mace` em 1.500 ms) leva o Clérigo à meta.
- **Razão entre classes.** Sem mudança de atributos, o `normal` fica em 1,37 no nível 1, mas em 1,74 no nível 5 e 1,52 no nível 10. Ainda é menor que a do executor atual (1,52, 2,02 e 2,16).
- **Rendimento.** O `normal` rende menos que o executor atual, e a perda cresce com o nível, sobretudo nas classes de ataque rápido (ver a tabela de ouro e XP). Para manter o ouro por hora médio, a recompensa por abate precisaria subir cerca de 10% no nível 1, 11% no nível 5 e 28% no nível 10. Um multiplicador único não serve para todos os níveis. Nada foi aplicado; a decisão cabe à recalibração da M4.07.
- **`aggressive`.** É inviável para o recruta e para níveis baixos: quase toda expedição termina em morte. Só rende mais que o `normal` em parte das classes nos níveis 5 e 10. Precisa de recompensa própria, ou de outro desenho, antes de ser oferecido.
- **`cautious`.** A partir do nível 5 quase não há mortes, exceto do Clérigo no nível 5, e o rendimento é menor que o do `normal`. O Clérigo recruta também não atinge a meta (62% e 53,5%).
- **Fora do escopo.** Só Campos Verdes foi medido. Bosque de Eldoria, chefe solo, dungeon, arena e economia não foram medidos com ondas.

## Resultados da etapa 2

Implementada em 31/12/2026. As novas expedições solo de Campos Verdes usam `pve-solo:green-fields:pve-activity-0.1.0-experimental.14-normal`. As abertas terminam no executor de origem.

- **API.** A cena e o replay só trazem quem já surgiu, com `waves.presence`. A liquidação durante o trecho paga cada abate uma vez. Consultar a cena custa de 0,4 a 0,5 ms num trecho comum e até 2,15 ms num trecho sintético de 595 s.
- **Web.** Quem ataca fica junto ao herói e quem espera fica num anel externo. Novos inimigos entram sem refazer a cena. O cartão mostra a onda e os inimigos em campo, e o resumo da expedição acompanha os abates.
- **Replay.** Só existe depois que o primeiro trecho termina. Quem para antes disso mantém as recompensas, mas não tem replay.
- **Validação no Chrome.** Com a API real e o banco de testes, foram vistos: as quatro ondas, até quatro inimigos em campo, passagem de trecho, morte, zoom, arraste, modo simplificado, replay e habilidade em área com dois alvos. Não houve erro no console. Dungeon, arena e celular foram cobertos só pelo Playwright.

### Primeira expedição sem poções

A conta nova começa sem poções, enquanto a meta de D-345 supõe 5. Medição com 300 sementes por classe (semente `recruta-sem-pocao`), em mediana de abates por expedição:

| Ritmo | Guerreiro | Arqueiro | Mago | Ladino | Clérigo | Paladino |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| atual | 2 | 2 | 1 | 3 | 1 | 1 |
| normal | 3 | 2 | 2 | 3 | 1 | 2 |

As ondas não pioram esse começo, mas ele continua curto: de 24 a 31 s até a morte no `normal`, em mediana.

## Resultados da etapa 3b

Salas em ondas da dungeon (D-349) no motor e na atividade, implementadas em 31/12/2026. Nada foi ligado ao conteúdo, à API nem ao jogador.

### Formato

`DungeonStage` ganha o campo opcional `room`:

```ts
interface DungeonRoomEnemy {
  readonly monsterId: MonsterId;
  /** Ausente vale `front`. */
  readonly position?: CombatPosition;
}

interface DungeonRoom {
  readonly waves: readonly (readonly DungeonRoomEnemy[])[];
  readonly intervalMs: Milliseconds;
  readonly approachMs: Milliseconds;
  readonly maxAlive: number;
  readonly maxEngaged: number;
}
```

Para ativar as salas, a próxima etapa precisa de regras de combate no motor `0.1.0-experimental.8`, de uma versão nova de regras de atividade e de uma definição nova do Covil. As runs abertas continuam no executor de origem.

### Interpretações adotadas

- O motor continua na versão `0.1.0-experimental.8`. Nenhum arquivo de combate mudou: o plano de ondas já atendia o trio. Um digest de 249 combates solo, 878 lotes de atividade e 40 salas de trio é idêntico antes e depois.
- A composição é fixa e não consome o gerador da atividade. Os sorteios de ouro e drops da sala são os mesmos da etapa sem sala.
- Com `room`, `allies` não entra no combate. `monsterId` continua identificando a etapa nos registros e precisa estar na sala. No chefe, precisa estar na primeira onda.
- Os heróis atacam por posição (`front`, `middle`, `rear`) e, na mesma posição, pela ordem da lista.
- `maxDurationMs` conta desde o início da sala; ausente vale `encounterMaxMs` das regras. `approachMs` precisa ser menor que esse prazo.
- Limites: até 99 inimigos por sala e `maxAlive` igual ou maior que a maior onda.
- A retomada recusa um combate gravado que não corresponda à sala definida.
- Sem inimigo em campo, os três heróis aguardam e agem juntos na chegada. Curas e proteções seguem a recarga e a condição. Uma cura que passe a valer só por dano contínuo aguarda a chegada, no máximo por `approachMs`.
- Auras de inimigos continuam recusadas. Nenhum monstro atual as usa.
- `dungeonRuns`, `clears`, `dungeonHighestStage`, `victories` e `lastEncounter` mantêm o significado. `lastEncounter.input` passa a trazer `waves`.

### Parâmetros de partida

_Experimentais._ Estimativa descartável: conteúdo `pacedContent` como estava na data, perfil `equipped` (variante 1), as 20 combinações de trio, 10 poções por personagem, 1 h por trio com reinício. Prazo das etapas de 60 s e do chefe de 120 s, sem nenhum empate.

| Sala | Ondas |
| --- | --- |
| 1 | 3 lobos; 2 lobos |
| 2 | 1 javali e 2 lobos; 3 lobos |
| 3 | 2 javalis e 1 lobo; 3 lobos |
| Chefe | presa antiga e 2 lobos; 2 lobos |

Com `intervalMs` 8.000, `approachMs` 3.000, `maxAlive` 6 e `maxEngaged` 2:

| Nível | Salas vencidas (atual / com salas) | Duração média de sala / chefe | Ouro/h (atual / com salas) |
| ---: | --- | --- | --- |
| 6 | 97,9% / 99,5% | 15 s / 22 s | 14.645 / 9.693 |
| 7 | 100% / 100% | 13 s / 15 s | 23.885 / 12.171 |
| 8 | 100% / 100% | 12 s / 15 s | 25.278 / 12.540 |

- `maxEngaged` 3 quase não muda os níveis 7 e 8, mas no nível 6 baixa as salas vencidas para 95,7% e mais que dobra o consumo de poções (31 para 70 por hora).
- Do nível 8 em diante o trio aguenta bem mais. Com `classGearContent`, 9 inimigos por sala vencem quase sempre e 15 vencem 97% das salas no nível 8, com consumo de poções acima da reserva.
- A recompensa é por sala, então salas maiores rendem menos por hora. Para manter o ouro e os itens por hora atuais, a recompensa de cada sala precisa subir cerca de 1,5 vez no nível 6 e 2 vezes nos níveis 7 e 8. A meta de D-292 precisa ser medida de novo contra a expedição solo.

## Resultados da etapa 3a

Intervalos de armas de D-347 aplicados em conteúdo novo, poções iniciais de D-348 na API e medição, em 31/12/2026. As novas expedições, dungeons e arenas **continuam nas versões anteriores**: a troca fica para a etapa seguinte, depois da calibração.

### Versões

| Item | Versão | Exportação de `game-content` |
| --- | --- | --- |
| Conteúdo de combate (mundo com os intervalos novos) | `0.1.0-experimental.14` | `pacedContent` |
| Catálogo de mundo | `world-0.1.0-experimental.2` | `pacedWorldCatalog` |
| Regras de combate (motor `.6`) e de ondas (motor `.8`) | conteúdo `.14` | `pacedRules`, `pacedWaveCombatRules` |
| Expedição de um encontro (chefe solo) | `pve-activity-0.1.0-experimental.15` | `pacedExpeditionRules` |
| Expedição em ondas | `pve-activity-0.1.0-experimental.16-cautious`, `-normal`, `-aggressive` | `pacedWaveExpeditionRules` |
| Dungeon no formato atual | `pve-dungeon-0.1.0-experimental.9` | `pacedDungeonRules` |
| Arena de treinamento | `pvp-training-0.1.0-experimental.4` | `pacedArenaTraining` |
| Arena ranqueada | `pvp-ranked-0.1.0-experimental.2` | `pacedRankedArena` |

| Arma | Intervalo anterior | Novo |
| --- | ---: | ---: |
| `acolyte-mace` | 2.000 ms | 1.500 ms |
| `iron-mace` | 2.100 ms | 1.300 ms |
| `pilgrim-staff` | 2.000 ms | 1.250 ms |
| `oathkeeper-mace` | 1.950 ms | 1.150 ms |
| `hunter-bow` | 1.850 ms | 2.500 ms |
| `oakheart-longbow` | 1.800 ms | 2.450 ms |
| `steel-dagger` | 1.500 ms | 2.250 ms |
| `fang-stiletto` | 1.400 ms | 2.100 ms |

O inventário não muda, porque o intervalo fica só no conteúdo de combate. As versões publicadas continuam idênticas (`test/weapon-pacing.test.ts`). `oathkeeper-mace` ficou em 1.150 ms, o múltiplo de 50 mais próximo dos 1.170 ms propostos: com 1.200 ms, o Paladino perde de 2% a 7% de ouro por hora. A razão melhora um pouco nos níveis 10 e 15 de Campos Verdes, mas passa de 1,4 no nível 20 e piora no Bosque alto (tabela em b).

### Método

- Sementes base `waves-3a-calibracao` e `waves-3a-validacao`. Script descartável sobre as funções do simulador (`measureWaveCell`, `measureRecruits`, `measureSoloLocation`, `compareDungeonWithSolo`, `simulatePvpMatrix`), porque o CLI ainda mede as versões em uso.
- **Formatos.** "Anterior" é o de um encontro por vez com os intervalos antigos, o que a API executa hoje fora de Campos Verdes e que D-350 usa como referência de ouro por hora. "Um encontro" é o mesmo formato com os intervalos novos. "`normal`" e "`cautious`" são as ondas com os intervalos novos e os parâmetros da etapa 1a.
- **PvE.** Perfil `equipped`, 10 poções por personagem e reinício a cada fim (D-344 e D-345). Campos Verdes com 12 h por célula, como na 1a; matriz da M4.07.e com 4 h por célula. Recruta como a API o cria, 200 sementes por classe.
- **Dungeon.** O lado solo é o formato de um encontro, 12 h por classe com reinício, na localidade de caça de maior nível liberada. A dungeon é uma atividade de até 12 h por composição, com 30 poções.
- **Arena.** Perfil `equipped`, 10 partidas por par ordenado (4.000 por nível). A ranqueada publicada usa o conteúdo `.11`, sem as armas de classe; a linha "anteriores" dela aplica os ajustes da ranqueada ao conteúdo `.12`, só como comparação.

### a. Campos Verdes

| Formato | Nível | Razão de ouro/h (calibração; validação) | Ouro/h médio | XP/h média | Ouro/h contra o anterior | Inimigos em campo (máximo; média) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| anterior | 1 | 1,52; 1,53 | 1100 | 5294 | — | 1; 1 |
| anterior | 5 | 1,98; 1,98 | 1613 | 7759 | — | 1; 1 |
| anterior | 10 | 2,18; 2,18 | 2590 | 12476 | — | 1; 1 |
| um encontro | 1 | 1,35; 1,36 | 1144 | 5506 | 4% | 1; 1 |
| um encontro | 5 | 1,53; 1,54 | 1663 | 8003 | 3% | 1; 1 |
| um encontro | 10 | 1,40; 1,40 | 2630 | 12675 | 2% | 1; 1 |
| `normal` | 1 | 1,29; 1,29 | 1045 | 5037 | -5% | 4; 2,11 |
| `normal` | 5 | 1,41; 1,41 | 1495 | 7225 | -7% | 4; 1,73 |
| `normal` | 10 | 1,12; 1,15 | 2066 | 9949 | -20% | 4; 1,44 |
| `cautious` | 1 | 1,20; 1,20 | 957 | 4616 | -13% | 2; 1,00 |
| `cautious` | 5 | 1,37; 1,38 | 1333 | 6419 | -17% | 2; 1,00 |
| `cautious` | 10 | 1,14; 1,15 | 1804 | 8696 | -30% | 1; 1,00 |

Ouro/h e XP/h por classe (calibração):

| Formato | Nível | Guerreiro | Arqueiro | Mago | Ladino | Clérigo | Paladino |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| anterior | 1 | 1277 / 6127 | 1076 / 5136 | 1137 / 5491 | 1297 / 6229 | 856 / 4123 | 958 / 4602 |
| anterior | 5 | 1995 / 9613 | 1752 / 8419 | 1502 / 7220 | 2039 / 9870 | 1029 / 4948 | 1351 / 6512 |
| anterior | 10 | 2382 / 11400 | 3181 / 15351 | 2588 / 12419 | 3775 / 18202 | 1732 / 8391 | 1884 / 9149 |
| um encontro | 1 | 1277 / 6127 | 1076 / 5136 | 1137 / 5491 | 1297 / 6229 | 1116 / 5386 | 958 / 4602 |
| um encontro | 5 | 1995 / 9613 | 1752 / 8419 | 1502 / 7220 | 2039 / 9870 | 1334 / 6402 | 1351 / 6512 |
| um encontro | 10 | 2382 / 11400 | 2332 / 11294 | 2588 / 12419 | 2454 / 11827 | 2773 / 13350 | 3273 / 15816 |
| `normal` | 1 | 1037 / 4995 | 1007 / 4837 | 1052 / 5028 | 1174 / 5640 | 1111 / 5367 | 912 / 4366 |
| `normal` | 5 | 1743 / 8346 | 1595 / 7694 | 1406 / 6813 | 1758 / 8472 | 1249 / 6039 | 1251 / 6033 |
| `normal` | 10 | 1974 / 9447 | 2017 / 9767 | 2152 / 10371 | 2031 / 9724 | 2017 / 9715 | 2215 / 10695 |
| `cautious` | 1 | 958 / 4644 | 919 / 4426 | 999 / 4828 | 1030 / 4977 | 973 / 4725 | 860 / 4102 |
| `cautious` | 5 | 1502 / 7236 | 1388 / 6706 | 1365 / 6581 | 1459 / 7056 | 1094 / 5274 | 1183 / 5625 |
| `cautious` | 10 | 1700 / 8227 | 1833 / 8777 | 1937 / 9304 | 1790 / 8607 | 1720 / 8305 | 1887 / 9071 |

Abates e minutos por expedição (calibração):

| Formato | Nível | Guerreiro | Arqueiro | Mago | Ladino | Clérigo | Paladino |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| um encontro | 1 | 12,7 / 1,47 | 9,2 / 1,26 | 9,2 / 1,19 | 12,8 / 1,45 | 10,3 / 1,36 | 8,2 / 1,27 |
| um encontro | 5 | 57,1 / 4,21 | 28,8 / 2,41 | 27,6 / 2,72 | 51,8 / 3,69 | 17,2 / 1,91 | 21,6 / 2,35 |
| um encontro | 10 | 122,4 / 7,60 | 153,9 / 9,63 | 138,8 / 7,90 | 94,6 / 5,68 | 137,0 / 7,25 | 246,8 / 11,03 |
| `normal` | 1 | 13,1 / 1,85 | 11,3 / 1,66 | 11,8 / 1,66 | 14,5 / 1,82 | 14,0 / 1,84 | 10,2 / 1,66 |
| `normal` | 5 | 58,9 / 4,99 | 35,9 / 3,29 | 35,3 / 3,67 | 56,8 / 4,76 | 21,1 / 2,46 | 28,6 / 3,36 |
| `normal` | 10 | 142,3 / 10,65 | 173,8 / 12,60 | 207,4 / 14,18 | 121,0 / 8,81 | 134,8 / 9,78 | 266,5 / 17,61 |
| `cautious` | 1 | 16,2 / 2,45 | 14,4 / 2,30 | 16,8 / 2,46 | 19,2 / 2,74 | 15,5 / 2,31 | 12,2 / 2,11 |
| `cautious` | 5 | 90,4 / 8,86 | 54,3 / 5,74 | 73,7 / 7,96 | 86,1 / 8,61 | 24,3 / 3,27 | 46,4 / 5,82 |
| `cautious` | 10 | 276,0 / 23,85 | 800,4 / 64,75 | 574,0 / 43,61 | 303,3 / 24,97 | 185,5 / 15,81 | 329,8 / 25,73 |

Recrutas com 5 poções: parcela com ao menos 5 abates (%, calibração; validação) e mediana de abates (calibração).

| Formato | Guerreiro | Arqueiro | Mago | Ladino | Clérigo | Paladino |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| anterior | 100,0; 100,0 (8) | 100,0; 99,0 (6) | 92,5; 94,5 (5) | 100,0; 100,0 (9) | 26,5; 25,0 (4) | 100,0; 99,5 (5) |
| um encontro | 100,0; 100,0 (8) | 100,0; 99,0 (6) | 92,5; 94,5 (5) | 100,0; 100,0 (9) | 98,5; 98,5 (6) | 100,0; 99,5 (5) |
| `normal` | 100,0; 100,0 (9) | 100,0; 100,0 (7) | 95,5; 99,0 (5) | 100,0; 100,0 (10) | 100,0; 99,0 (6) | 100,0; 98,5 (6) |
| `cautious` | 100,0; 100,0 (12) | 100,0; 100,0 (8) | 100,0; 100,0 (8) | 100,0; 100,0 (15) | 100,0; 100,0 (8) | 100,0; 100,0 (7) |

Recrutas com 0 poções: parcela com ao menos 5 abates (%, calibração; validação) e mediana de abates (calibração).

| Formato | Guerreiro | Arqueiro | Mago | Ladino | Clérigo | Paladino |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| anterior | 0,0; 0,0 (2) | 0,0; 0,0 (2) | 0,0; 0,0 (1) | 0,0; 1,5 (3) | 0,0; 0,0 (1) | 0,0; 0,0 (1) |
| um encontro | 0,0; 0,0 (2) | 0,0; 0,0 (2) | 0,0; 0,0 (1) | 0,0; 1,5 (3) | 0,0; 0,0 (2) | 0,0; 0,0 (1) |
| `normal` | 0,0; 0,0 (2) | 0,0; 0,0 (2) | 0,0; 0,0 (2) | 6,5; 9,0 (3) | 0,0; 0,0 (2) | 0,0; 0,0 (2) |
| `cautious` | 5,5; 7,0 (3) | 3,5; 1,0 (3) | 0,0; 0,0 (2) | 59,0; 63,0 (5) | 0,0; 0,0 (2) | 0,0; 0,0 (2) |

### b. Matriz da M4.07.e

| Localidade | Nível | Razão anterior | Razão um encontro | Razão `normal` | Ouro/h anterior (referência) | Um encontro contra a referência | `normal` contra a referência |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Campos Verdes | 8 | 2,48; 2,41 | 1,20; 1,18 | 1,18; 1,16 | 2065 | 0,91 | 0,83 |
| Campos Verdes | 10 | 2,18; 2,20 | 1,41; 1,40 | 1,12; 1,14 | 2591 | 1,02 | 0,80 |
| Campos Verdes | 15 | 2,55; 2,64 | 1,40; 1,39 | 1,30; 1,30 | 3458 | 1,00 | 0,71 |
| Campos Verdes | 20 | 3,18; 3,18 | 1,38; 1,38 | 1,29; 1,30 | 4090 | 0,96 | 0,67 |
| Campos Verdes | 30 | 2,73; 2,72 | 1,60; 1,58 | 1,29; 1,29 | 5132 | 0,98 | 0,60 |
| Orla | 10 | 2,13; 2,12 | 1,28; 1,28 | 1,26; 1,24 | 3196 | 1,01 | 0,98 |
| Orla | 15 | 2,46; 2,50 | 1,18; 1,14 | 1,15; 1,15 | 4371 | 1,00 | 0,94 |
| Orla | 20 | 2,79; 2,74 | 1,18; 1,18 | 1,14; 1,15 | 5170 | 0,98 | 0,91 |
| Orla | 30 | 3,22; 3,30 | 1,19; 1,20 | 1,15; 1,17 | 7137 | 0,96 | 0,82 |
| Matagal | 15 | 2,47; 2,49 | 1,15; 1,16 | 1,16; 1,15 | 4960 | 0,99 | 0,96 |
| Matagal | 20 | 3,00; 3,00 | 1,14; 1,13 | 1,13; 1,14 | 6043 | 0,97 | 0,92 |
| Matagal | 30 | 3,01; 2,97 | 1,23; 1,23 | 1,21; 1,19 | 8504 | 0,96 | 0,86 |
| Vale | 20 | 2,91; 2,89 | 1,14; 1,12 | 1,13; 1,14 | 5977 | 0,98 | 0,94 |
| Vale | 30 | 3,06; 3,16 | 1,24; 1,27 | 1,22; 1,20 | 8481 | 0,96 | 0,90 |
| Clareira | 20 | 3,11; 3,19 | 1,33; 1,33 | — | 2971 | 0,97 | — |
| Clareira | 30 | 3,56; 3,59 | 1,47; 1,43 | — | 4463 | 0,95 | — |

Ouro/h por classe no formato de um encontro com os intervalos novos (calibração):

| Localidade e nível | Guerreiro | Arqueiro | Mago | Ladino | Clérigo | Paladino |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Campos Verdes 8 | 2106 | 1888 | 1896 | 1867 | 1761 | 1778 |
| Campos Verdes 10 | 2364 | 2335 | 2592 | 2455 | 2758 | 3291 |
| Campos Verdes 15 | 3824 | 3712 | 3426 | 2803 | 3154 | 3911 |
| Campos Verdes 20 | 4898 | 3908 | 3545 | 4114 | 3623 | 3612 |
| Campos Verdes 30 | 5160 | 5634 | 3532 | 5391 | 4994 | 5554 |
| Orla 10 | 3202 | 2884 | 3225 | 3041 | 3392 | 3696 |
| Orla 15 | 4325 | 4043 | 4766 | 4251 | 4122 | 4689 |
| Orla 20 | 5664 | 4813 | 5041 | 5007 | 5165 | 4857 |
| Orla 30 | 6678 | 7614 | 6551 | 7355 | 6543 | 6377 |
| Matagal 15 | 5029 | 4650 | 5173 | 4770 | 4702 | 5331 |
| Matagal 20 | 5732 | 6070 | 5813 | 6297 | 5529 | 5560 |
| Matagal 30 | 8229 | 9288 | 8248 | 8304 | 7553 | 7551 |
| Vale 20 | 6162 | 5845 | 6026 | 5904 | 5652 | 5391 |
| Vale 30 | 8401 | 9146 | 7900 | 8297 | 7849 | 7378 |
| Clareira 20 | 2978 | 2818 | 3310 | 2976 | 2791 | 2495 |
| Clareira 30 | 4130 | 4462 | 4982 | 4598 | 3869 | 3391 |

Escolha da Maça do juramento (razão entre classes, calibração; validação):

| Célula | Um encontro, 1.150 ms | Um encontro, 1.200 ms | `normal`, 1.150 ms | `normal`, 1.200 ms |
| --- | ---: | ---: | ---: | ---: |
| Campos Verdes 10 | 1,41; 1,40 | 1,35; 1,34 | 1,12; 1,14 | 1,10; 1,11 |
| Campos Verdes 15 | 1,40; 1,39 | 1,36; 1,36 | 1,30; 1,30 | 1,30; 1,30 |
| Campos Verdes 20 | 1,38; 1,38 | 1,43; 1,43 | 1,29; 1,30 | 1,31; 1,32 |
| Campos Verdes 30 | 1,60; 1,58 | 1,60; 1,58 | 1,29; 1,29 | 1,29; 1,29 |
| Orla 10 | 1,28; 1,28 | 1,23; 1,23 | 1,26; 1,24 | 1,21; 1,19 |
| Orla 15 | 1,18; 1,14 | 1,18; 1,14 | 1,15; 1,15 | 1,15; 1,15 |
| Orla 20 | 1,18; 1,18 | 1,22; 1,21 | 1,14; 1,15 | 1,18; 1,20 |
| Orla 30 | 1,19; 1,20 | 1,28; 1,28 | 1,15; 1,17 | 1,19; 1,21 |
| Matagal 15 | 1,15; 1,16 | 1,11; 1,12 | 1,16; 1,15 | 1,16; 1,15 |
| Matagal 20 | 1,14; 1,13 | 1,19; 1,18 | 1,13; 1,14 | 1,17; 1,19 |
| Matagal 30 | 1,23; 1,23 | 1,32; 1,29 | 1,21; 1,19 | 1,26; 1,24 |
| Vale 20 | 1,14; 1,12 | 1,19; 1,18 | 1,13; 1,14 | 1,18; 1,20 |
| Vale 30 | 1,24; 1,27 | 1,33; 1,36 | 1,22; 1,20 | 1,29; 1,27 |
| Clareira 20 | 1,33; 1,33 | 1,35; 1,36 | — | — |
| Clareira 30 | 1,47; 1,43 | 1,54; 1,50 | — | — |

### c. Dungeon contra solo (D-292 e D-344)

Média das 20 composições e das duas sementes; entre colchetes, a menor e a maior composição.

| Nível | Solo | Armas | Razão de ouro | Razão de itens | Razão de equipamentos | Ouro/h do trio | Runs/h |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: |
| 8 | Campos Verdes | anteriores | 4,25 [2,97–5,72] | 4,12 [2,89–5,49] | 5,17 [3,64–7,15] | 26317 | 137 |
| 8 | Campos Verdes | novas | 4,37 [2,95–5,91] | 4,21 [2,86–5,63] | 5,36 [3,70–7,50] | 24888 | 129 |
| 15 | Matagal | anteriores | 2,38 [2,06–3,05] | 5,92 [5,09–7,65] | 8,01 [6,77–11,00] | 35005 | 182 |
| 15 | Matagal | novas | 2,32 [1,86–2,69] | 5,77 [4,51–6,76] | 7,90 [6,01–9,64] | 34300 | 178 |
| 25 | Vale | anteriores | 1,89 [1,59–2,43] | 4,69 [3,97–6,01] | 7,43 [6,13–9,28] | 41352 | 215 |
| 25 | Vale | novas | 1,86 [1,62–1,99] | 4,63 [4,05–4,92] | 7,30 [6,41–8,10] | 39962 | 207 |

### d. Arena PvP

Taxa de vitória por classe (vitórias sobre partidas das composições que contêm a classe, em %, média das duas sementes). Marcas: ▲ acima de 55%, ▼ abaixo de 45%.

| Arena | Armas | Nível | Guerreiro | Arqueiro | Mago | Ladino | Clérigo | Paladino | Empates |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| treinamento | anteriores | 8 | 48,0 | 60,5 ▲ | 62,6 ▲ | 49,0 | 37,3 ▼ | 39,8 ▼ | 1,0% |
| treinamento | anteriores | 10 | 48,3 | 60,8 ▲ | 61,2 ▲ | 51,4 | 41,8 ▼ | 32,9 ▼ | 1,2% |
| treinamento | anteriores | 20 | 47,2 | 62,5 ▲ | 60,4 ▲ | 49,0 | 43,1 ▼ | 34,7 ▼ | 1,0% |
| treinamento | novas | 8 | 45,3 | 52,3 | 66,7 ▲ | 39,7 ▼ | 52,2 | 39,0 ▼ | 1,6% |
| treinamento | novas | 10 | 40,0 ▼ | 49,6 | 62,1 ▲ | 38,2 ▼ | 53,1 | 51,4 | 1,9% |
| treinamento | novas | 20 | 43,9 ▼ | 52,3 | 60,0 ▲ | 38,1 ▼ | 52,3 | 48,2 | 1,8% |
| ranqueada | anteriores | 8 | 59,3 ▲ | 54,2 | 57,2 ▲ | 53,3 | 24,3 ▼ | 45,8 | 2,0% |
| ranqueada | anteriores | 10 | 60,6 ▲ | 55,3 ▲ | 61,3 ▲ | 53,6 | 34,6 ▼ | 33,0 ▼ | 0,5% |
| ranqueada | anteriores | 20 | 62,4 ▲ | 55,3 ▲ | 61,4 ▲ | 48,6 | 35,2 ▼ | 33,5 ▼ | 1,2% |
| ranqueada | novas | 8 | 59,9 ▲ | 47,4 | 65,5 ▲ | 34,9 ▼ | 44,2 ▼ | 46,8 | 0,5% |
| ranqueada | novas | 10 | 55,0 | 41,2 ▼ | 57,3 ▲ | 30,3 ▼ | 53,6 | 60,2 ▲ | 0,8% |
| ranqueada | novas | 20 | 59,0 ▲ | 43,5 ▼ | 61,0 ▲ | 29,6 ▼ | 52,5 | 53,3 | 0,3% |

Maior diferença entre as sementes: 1,4 ponto percentual.

### Leitura

- **Recruta (E-10).** Com as 5 poções de D-348, as seis classes passam da meta de 80% em um encontro e nas ondas (mínimo de 92,5%). O Clérigo sobe de cerca de 26% para 98,5% em um encontro e 99% a 100% no `normal`. Sem poções, nenhuma classe chega à meta: a concessão é o que sustenta D-345.
- **Dispersão (E-04).** Em um encontro, a razão fica entre 1,12 e 1,41 em Campos Verdes até o nível 20, na Orla, no Matagal e no Vale até o nível 30 e na Clareira no nível 20. Ficam acima de 1,4 Campos Verdes no nível 30 (1,60; 1,58), a Clareira no nível 30 (1,47; 1,43) e, por um centésimo numa semente, Campos Verdes no nível 10. No `normal`, a matriz fica entre 1,12 e 1,30, e Campos Verdes nos níveis 1, 5 e 10 entre 1,12 e 1,41 (o nível 5 passa da meta por um centésimo).
- **Rendimento do `normal` (D-350).** Contra o formato anterior, o ouro por hora cai 5% no nível 1, 7% no nível 5 e 20% no nível 10 de Campos Verdes, até 40% no nível 30, e de 2% a 18% no Bosque. Para igualar, a recompensa por abate precisa de um fator que cresce com o nível do personagem sobre a localidade; um multiplicador único não serve. Fica para a etapa 3e.
- **`cautious`.** Continua rendendo menos que o `normal` e quase sem mortes a partir do nível 5.
- **Dungeon (D-292).** A meta do dobro não é atendida por excesso: 4,4 vezes o ouro no nível 8, 2,3 no nível 15 e 1,9 no nível 25, e de 4,2 a 5,8 vezes os itens. Os intervalos novos quase não mudam isso (de −5% a −2% no ouro por hora do trio). A calibração fica com a M4.07.g, já no formato em salas.
- **Arena (M4.07.f).** Fora de 45% a 55% com as armas novas:
  - Treinamento: Mago acima nos três níveis (60% a 67%); Ladino abaixo nos três (38% a 40%); Guerreiro abaixo nos níveis 10 e 20 e Paladino no nível 8.
  - Ranqueada: Mago acima nos três níveis; Guerreiro acima nos níveis 8 e 20; Paladino acima no nível 10; Ladino abaixo nos três (30% a 35%); Arqueiro abaixo nos níveis 10 e 20 e Clérigo no nível 8.

  A troca reduz a vantagem do Arqueiro e a fraqueza do Clérigo, mas derruba o Ladino (de 49% a 51% para 38% a 40% no treinamento). Os intervalos foram aprovados por D-347 para PvE e arena; o ajuste da arena deve usar `combatRules` da ranqueada, como prevê a M4.07.f.

## Resultados da etapa 3e

Calibração, API, ritmos e ondas em 31/12/2026. Os valores são _experimentais_. As novas atividades já usam as definições abaixo; as abertas antes terminam no executor de origem.

### Versões

| Definição | Versão |
| --- | --- |
| Combate solo em ondas e salas | motor `0.1.0-experimental.8`, conteúdo `0.1.0-experimental.14` (armas de D-347) |
| Expedições em ondas | `pve-activity-0.1.0-experimental.17-cautious`, `-normal`, `-aggressive` |
| Clareira (chefe, combate único) | `pve-activity-0.1.0-experimental.15` |
| Covil em salas | `pve-dungeon-0.1.0-experimental.10` |
| Catálogo de mundo | `world-0.1.0-experimental.2` |
| Arena | treinamento `pvp-training-0.1.0-experimental.4`; ranqueada `pvp-ranked-0.1.0-experimental.2` (segue desativada) |

A recompensa calibrada está em `packages/game-content/src/paced-expeditions.ts`, sem alterar versões publicadas.

### Parâmetros

| Ritmo | Ondas | Inimigos por onda | Intervalo | Aproximação | Em campo | Atacando | Recompensa sobre o `normal` |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| `cautious` | 4 | 1 | 12 s | 3 s | 2 | 1 | 92% |
| `normal` | 4 | 1 a 2 | 8 s | 3 s | 4 | 1 | 100% |
| `aggressive` | 4 | 2 | 8 s | 2,5 s | 4 | 2 | 113% |

A procura de cada trecho leva 4 s nos três ritmos. A recompensa é XP, ouro e chance de cada pilha; a chance de equipamento não muda.

| Localidade | Fator do `normal` | Nível `cautious` e `normal` | Nível `aggressive` |
| --- | ---: | ---: | ---: |
| Campos Verdes | 113,5% | 1 | 7 |
| Orla do Bosque | 104% | 10 | 15 |
| Matagal Sussurrante | 105% | 14 | 20 |
| Vale das Brumas | 106% | 17 | 22 |

Em Campos Verdes, com XP de 10 e 16 e ouro de 1 a 5, o arredondamento distorceria o fator: o lobo passa a dar 11 XP e 1 a 4 de ouro, e o javali 19 XP e 2 a 5 de ouro (13,6% mais XP e 14,3% mais ouro na média).

**Critério do nível `aggressive`.** Em todas as classes, com o perfil `equipped` e 10 poções, a mediana é de pelo menos 15 abates e 2 minutos por expedição. A menor medida foi 16 (Ladino no Bosque), igual ou maior que a mediana do formato anterior no nível mínimo de cada localidade.

**Covil em salas.** Composições da etapa 3b (salas 1 a 3: 3 lobos e 2 lobos; javali e 2 lobos, depois 3 lobos; 2 javalis e 1 lobo, depois 3 lobos; chefe: presa antiga e 2 lobos, depois 2 lobos), intervalo de 8 s, aproximação de 4,5 s, 6 em campo e 2 atacando, 60 s por sala e 120 s no chefe. Ouro e chance das pilhas a 125% do Covil anterior; chance de poção a 50%; equipamentos sem mudança.

### Método

Sementes `waves-3e-calibracao` e `waves-3e-validacao`, 12 h por célula, perfil `equipped`, reinício a cada fim, 10 poções por personagem, 200 recrutas com 5 poções. O Covil usa as 20 composições de trio e compara com os mesmos três personagens caçando no `normal` da maior localidade de caça liberada. A referência é o que a API executava antes (um encontro por vez e o Covil de três etapas). Para repetir:

```
node apps/simulator/dist/cli.js --activity waves --location green-fields --levels 1,3,5,7,8,10 --hours 12 --runs 200 --seed waves-3e-calibracao
node apps/simulator/dist/cli.js --activity waves --location eldoria-outskirts --levels 10,12,14,15 --hours 12 --seed waves-3e-calibracao
node apps/simulator/dist/cli.js --activity waves --location whispering-thicket --levels 14,16,17,20 --hours 12 --seed waves-3e-calibracao
node apps/simulator/dist/cli.js --activity waves --location mist-hollow --levels 17,20,22,25 --hours 12 --seed waves-3e-calibracao
node apps/simulator/dist/cli.js --activity waves --location hollow-oak-clearing --levels 20,23,25 --hours 12 --seed waves-3e-calibracao
node apps/simulator/dist/cli.js --activity waves --location fang-den --levels 6,8,15,25 --hours 12 --seed waves-3e-calibracao
```

As tabelas mostram a média das duas sementes entre as seis classes.

### Ouro e XP por hora

Cada célula é ouro / XP.

| Localidade | Nível | Referência por hora | `normal` por hora | `normal` / referência | `cautious` / `normal` | `aggressive` / `normal` |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Campos Verdes | 1 | 1.098 / 5.288 | 1.195 / 5.707 | 1,09 / 1,08 | 0,87 / 0,83 | — |
| Campos Verdes | 3 | 1.314 / 6.338 | 1.435 / 6.882 | 1,09 / 1,09 | 0,86 / 0,82 | — |
| Campos Verdes | 5 | 1.615 / 7.782 | 1.710 / 8.192 | 1,06 / 1,05 | 0,84 / 0,80 | — |
| Campos Verdes | 7 | 2.031 / 9.783 | 1.926 / 9.225 | 0,95 / 0,94 | 0,84 / 0,81 | 1,23 / 1,14 |
| Campos Verdes | 8 | 2.074 / 9.995 | 1.953 / 9.350 | 0,94 / 0,94 | 0,84 / 0,80 | 1,24 / 1,15 |
| Campos Verdes | 10 | 2.582 / 12.441 | 2.357 / 11.280 | 0,91 / 0,91 | 0,83 / 0,79 | 1,31 / 1,22 |
| Orla do Bosque | 10 | 3.221 / 11.517 | 3.319 / 11.643 | 1,03 / 1,01 | 0,85 / 0,84 | — |
| Orla do Bosque | 12 | 3.784 / 13.563 | 3.852 / 13.507 | 1,02 / 1,00 | 0,83 / 0,82 | — |
| Orla do Bosque | 14 | 4.148 / 14.861 | 4.178 / 14.615 | 1,01 / 0,98 | 0,82 / 0,81 | — |
| Orla do Bosque | 15 | 4.368 / 15.647 | 4.361 / 15.248 | 1,00 / 0,97 | 0,82 / 0,81 | 1,14 / 1,15 |
| Matagal Sussurrante | 14 | 4.722 / 16.231 | 4.747 / 16.408 | 1,01 / 1,01 | 0,82 / 0,83 | — |
| Matagal Sussurrante | 16 | 5.011 / 17.215 | 5.024 / 17.380 | 1,00 / 1,01 | 0,81 / 0,83 | — |
| Matagal Sussurrante | 17 | 5.250 / 18.021 | 5.203 / 18.026 | 0,99 / 1,00 | 0,81 / 0,82 | — |
| Matagal Sussurrante | 20 | 6.011 / 20.647 | 5.797 / 20.056 | 0,96 / 0,97 | 0,80 / 0,81 | 1,18 / 1,17 |
| Vale das Brumas | 17 | 5.253 / 17.597 | 5.365 / 17.965 | 1,02 / 1,02 | 0,84 / 0,84 | — |
| Vale das Brumas | 20 | 5.964 / 20.022 | 5.984 / 20.043 | 1,00 / 1,00 | 0,83 / 0,82 | — |
| Vale das Brumas | 22 | 6.464 / 21.663 | 6.435 / 21.516 | 1,00 / 0,99 | 0,82 / 0,81 | 1,17 / 1,16 |
| Vale das Brumas | 25 | 7.411 / 24.887 | 7.221 / 24.188 | 0,97 / 0,97 | 0,81 / 0,80 | 1,17 / 1,16 |

Na Clareira (combate único), o rendimento fica em 97% da referência nos níveis 20, 23 e 25, e a razão entre classes cai de até 3,4 para até 1,38.

### Risco e duração

Cada célula é: mortes por hora; minutos por expedição; menor mediana de abates entre as classes; poções usadas por hora.

| Localidade | Nível | Referência | `cautious` | `normal` | `aggressive` | Maior/menor ouro (referência / `normal`) |
| --- | ---: | --- | --- | --- | --- | --- |
| Campos Verdes | 1 | 2,8; 1,3; 7; 463 | 13,4; 2,4; 12; 252 | 26,7; 1,8; 10; 343 | — | 1,54 / 1,33 |
| Campos Verdes | 3 | 0,3; 1,9; 9; 334 | 4,3; 4,1; 20; 155 | 14,7; 2,6; 16; 239 | — | 1,83 / 1,37 |
| Campos Verdes | 5 | 0,0; 2,8; 11; 234 | 1,0; 6,7; 24; 100 | 7,1; 3,8; 21; 168 | — | 2,02 / 1,41 |
| Campos Verdes | 7 | 0,0; 4,9; 16; 146 | 0,0; 13,5; 64; 51 | 1,8; 5,7; 42; 109 | 17,3; 2,3; 22; 271 | 2,46 / 1,17 |
| Campos Verdes | 8 | 0,0; 5,9; 19; 123 | 0,0; 16,1; 80; 43 | 1,0; 6,5; 48; 96 | 14,6; 2,6; 26; 234 | 2,50 / 1,17 |
| Campos Verdes | 10 | 0,0; 7,4; 40; 91 | 0,0; 32,2; 176; 23 | 0,0; 12,4; 120; 52 | 3,1; 4,2; 48; 148 | 2,16 / 1,14 |
| Orla do Bosque | 10 | 0,1; 3,6; 12; 172 | 2,4; 5,3; 24; 115 | 6,9; 4,4; 21; 137 | — | 2,13 / 1,25 |
| Orla do Bosque | 12 | 0,0; 3,8; 15; 161 | 1,1; 6,0; 28; 104 | 5,2; 4,7; 26; 130 | — | 2,27 / 1,18 |
| Orla do Bosque | 14 | 0,0; 4,1; 17; 153 | 0,4; 6,7; 32; 94 | 3,7; 4,9; 29; 125 | — | 2,33 / 1,13 |
| Orla do Bosque | 15 | 0,0; 4,3; 20; 144 | 0,2; 7,7; 40; 82 | 2,6; 5,4; 32; 115 | 15,6; 2,7; 16; 225 | 2,46 / 1,15 |
| Matagal Sussurrante | 14 | 0,1; 3,1; 11; 200 | 3,2; 4,7; 20; 131 | 8,7; 3,9; 19; 158 | — | 2,59 / 1,19 |
| Matagal Sussurrante | 16 | 0,0; 3,2; 13; 197 | 2,9; 5,0; 20; 125 | 8,3; 4,0; 18; 157 | — | 2,60 / 1,17 |
| Matagal Sussurrante | 17 | 0,0; 3,3; 15; 188 | 2,3; 5,3; 22; 119 | 7,4; 4,1; 19; 153 | — | 2,67 / 1,13 |
| Matagal Sussurrante | 20 | 0,0; 4,4; 22; 143 | 0,2; 7,8; 36; 82 | 3,3; 5,4; 30; 116 | 17,5; 2,7; 16; 235 | 3,04 / 1,13 |
| Vale das Brumas | 17 | 0,0; 3,9; 16; 159 | 2,3; 5,8; 20; 110 | 6,8; 4,8; 19; 133 | — | 2,76 / 1,23 |
| Vale das Brumas | 20 | 0,0; 5,2; 25; 119 | 0,3; 8,3; 32; 77 | 3,1; 6,1; 28; 104 | — | 2,95 / 1,13 |
| Vale das Brumas | 22 | 0,0; 5,6; 29; 112 | 0,1; 10,1; 36; 68 | 2,1; 6,6; 32; 97 | 13,8; 3,2; 16; 198 | 3,00 / 1,15 |
| Vale das Brumas | 25 | 0,0; 6,3; 34; 101 | 0,0; 21,4; 44; 52 | 1,1; 8,1; 37; 83 | 12,6; 3,5; 19; 181 | 3,17 / 1,24 |

### Recrutas

Campos Verdes, nível 1, 5 poções: parcela com 5 abates ou mais (menor das duas sementes).

| Formato | Guerreiro | Arqueiro | Mago | Ladino | Clérigo | Paladino |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| referência | 100% | 100% | 94% | 100% | 28% | 98,5% |
| `cautious` | 100% | 100% | 100% | 100% | 100% | 100% |
| `normal` | 100% | 100% | 96,5% | 100% | 99,5% | 99% |

### Covil: trio contra solo (D-292 e D-344)

Razão do trio sobre a soma dos três personagens caçando, média (menor–maior composição).

| Nível | Covil | Ouro | Itens | Equipamentos | Ouro por hora | Salas vencidas | Duração média das salas (s) | Maior (s) | Poções usadas / achadas por hora |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| 6 | anterior | 2,80 (1,99–3,87) | 2,87 (1,95–3,82) | 3,89 | 15.468 | 99,5% | 5 / 6 / 7 / 16 | 37 | 88 / 106 |
| 6 | salas | 1,92 (1,44–2,21) | 1,75 (1,43–1,98) | 2,01 | 10.587 | 99,6% | 15 / 17 / 18 / 24 | 47 | 16 / 29 |
| 8 | anterior | 4,49 (2,61–5,76) | 4,40 (2,56–5,65) | 6,54 | 26.304 | 100% | 4 / 4 / 6 / 9 | 33 | 2 / 177 |
| 8 | salas | 2,27 (2,11–2,48) | 2,03 (1,85–2,24) | 2,64 | 13.335 | 100% | 14 / 16 / 16 / 16 | 31 | 2 / 36 |
| 15 | anterior | 2,35 (1,62–2,76) | 5,87 (4,07–6,91) | 8,23 | 34.977 | 100% | 3 / 3 / 4 / 6 | 14 | 1 / 236 |
| 15 | salas | 1,01 (0,96–1,09) | 2,29 (2,14–2,50) | 2,82 | 15.033 | 100% | 13 / 13 / 14 / 14 | 17 | 1 / 41 |
| 25 | anterior | 1,90 (1,49–2,29) | 4,75 (3,73–5,71) | 8,96 | 41.324 | 100% | 3 / 3 / 3 / 4 | 10 | 0 / 279 |
| 25 | salas | 0,74 (0,67–0,80) | 1,67 (1,52–1,83) | 2,75 | 15.961 | 100% | 12 / 13 / 13 / 13 | 17 | 0 / 43 |

Nenhuma sala empatou. No nível 8, a meta do dobro é atendida em ouro (2,27) e itens (2,03).

### Custo da cena

A cena de uma sala com o trio tem até 10,5 KB e leva de 4 ms (mediana) a 6,4 ms (percentil 95) para ser montada, numa máquina sob carga.

### O que não atende

- **`aggressive` em Campos Verdes no nível 10** rende 131% do `normal` em ouro (meta: até cerca de 125%). Nos níveis 7 e 8 fica em 123% e 124%.
- **Paridade fora do nível da localidade.** A meta de D-350 vale dentro da faixa de cada localidade (de 91% a 109% do formato anterior). Muito acima dela, o rendimento é menor.
- **Risco.** As ondas matam mais que o formato anterior, também no `normal`, sobretudo no nível mínimo de cada localidade.
- **Razão entre classes.** No `normal`, Campos Verdes no nível 5 chega a 1,41 (meta: 1,4).
- **Salas curtas no nível 8.** A primeira sala dura em média 14 s (meta: cerca de 15 a 40 s).
- **Dungeon acima do nível.** O conteúdo é fixo: no nível 15 o ouro empata com o solo e no 25 fica abaixo (0,74). Algumas composições no nível 6 ficam abaixo de 1,7 (mínimo de 1,44 em ouro).
- **Equipamentos do Covil.** As chances por sala não mudaram e as runs por hora caíram de 137 para 55 no nível 8: saem cerca de 60% menos equipamentos por hora.
- **Arena.** Treinamento e ranqueada passam a usar as armas novas; o resultado fora de 45% a 55% está na etapa 3a.

## Resultados da etapa 3f

Somente apresentação em `apps/web`; motor, conteúdo, API e simulador não mudaram.

- **Mapas.** Orla, Matagal, Vale, Clareira e Covil entraram no registro. Código e imagens de cada mapa são carregados só quando o local aparece (bloco próprio de 8 a 13 kB por mapa, mais chão e objetos); enquanto isso o palco fica escuro, sem mostrar outra cena.
- **Covil.** Trio em formação na âncora de cada sala, atacantes ao lado do alvo confirmado pelos eventos, caminhada entre as salas e volta à primeira na incursão seguinte. O HUD mostra Sala, Onda, inimigos em campo e PV. Atividades antigas, sem `waves`, continuam no campo fixo depois que o primeiro combate chega.
- **Ritmo (D-350).** Seletor no início, guardado por herói e reenviado no reinício simples, no coletivo e no início rápido. Ritmo não liberado sai no Normal, com aviso.
- **Páginas e textos.** Salas com inimigos contados e número de ondas, nomes em português das habilidades dos monstros e Guia atualizado.
- **Modo simplificado.** O mapa parado desenha também os objetos, sem Phaser.
- **Desempenho (Chrome headless, 1280 px).** 60 quadros por segundo no Covil e na Orla, com cerca de 0,6 ms e 0,3 ms de script por quadro. Montar a encenação de uma sala, com os desvios dos obstáculos, levou menos de 2 ms em Node.
- **`monster-motion.spec.ts`.** As falhas de `outlaw-captain` e `hollow-oak-guardian` eram do teste: nessas espécies de ciclo longo, o quadro de respiração substitui o quadro 0 da folha.

Ficou sem verificação visual a cura em aliado dentro do Covil: a incursão gravada para os testes não tem nenhuma.

### Validação no Chrome

Em 31/12/2026, com a API real no banco de testes e janela de 1470 × 712, foram vistos: Covil (quatro salas, pagamento por sala, volta à primeira, herói caído, replay e modo simplificado), Orla e Matagal no Agressivo, Vale no Normal, chefe da Clareira, seletor e reinício guardando ritmo e poções, e treino de arena, que continua na cena fixa. Não houve erros no console. Celular foi visto só nas capturas do Playwright.

Corrigido durante a validação:

- **Botões da câmera em janela larga e baixa.** Ficavam sob a lista de drops. Subiram, e as habilidades recentes ficam ao lado deles (`e2e/field-maps.spec.ts`).
- **Golpe corpo a corpo no trio.** Quem ia até um inimigo colado em outro herói parava em cima do aliado. Agora para acima ou abaixo dele; golpe e alvo não mudam (`src/field/party.test.ts`).
- **Resumo dos ritmos** no início da atividade e **aba Encontros** das localidades em ondas, que agora fala em inimigos sorteados e pagos por abate.

Testes depois das correções: fluxo com a API real 24 de 24; e2e da web verde em todos os casos, em mais de uma execução, porque o servidor de teste caiu perto do fim da suíte completa e os casos restantes foram repetidos à parte. `hit-reaction.spec.ts` (duelo do Ladino) falha de vez em quando também no commit anterior a este trabalho: 3 em 150, contra 5 em 150 agora.
