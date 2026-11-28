# RPG Idle Medieval

## Executar localmente

Use o Node.js 26 LTS (`26.13.1` no `.nvmrc`) e o pnpm `11.25.0`. Se precisar instalar o pnpm, rode `npm install --global pnpm@11.25.0` com o Node já configurado. Na raiz do projeto, execute os comandos abaixo.

```sh
pnpm install --frozen-lockfile
pnpm run build
pnpm --filter @medieval-rpg/simulator start --help
```

## Simulador

O CLI executa o motor com fixtures experimentais para Guerreiro, Mago e Clérigo. Os cenários disponíveis são `diagnostic-duel`, `pve-solo`, `pve-trio` e `pvp-trio`. O duelo é um diagnóstico interno. O PvP usa um trio espelhado. A equipe de referência alterna entre ataque e defesa no duelo e no PvP.

Use o mesmo cenário, semente base, número de execuções e conjunto de versões para reproduzir um experimento. O padrão é o motor `0.1.0-experimental.4` com o conteúdo `0.1.0-experimental.3`, que inclui o reequilíbrio de VIT e cura. Para reproduzir a linha de base da M1.10, selecione `--content-version 0.1.0-experimental.2`. `--help` lista as combinações disponíveis de motor, conteúdo e schema.

```sh
pnpm --silent --filter @medieval-rpg/simulator start --scenario pvp-trio --seed reproducao-m1 --runs 1000 > relatorio.json
pnpm --silent --filter @medieval-rpg/simulator start --scenario pvp-trio --seed reproducao-m1 --runs 1000 --format csv > relatorio.csv
```

A derivação `simulator-combat-seed-v1` usa `createRandomState(sementeBase, "simulator-combat-seed-v1", cenário, String(índice))`. O índice começa em zero. A semente de combate concatena as quatro palavras do estado em hexadecimal minúsculo, com oito dígitos por palavra. O resultado depende apenas da semente base, do cenário e do índice, mesmo se as execuções mudarem de ordem.

O relatório usa a perspectiva da equipe de referência. Vitórias valem um ponto, empates meio ponto e derrotas zero. As taxas usam as execuções concluídas e a pontuação esperada inclui um intervalo conservador de 95% pelo método de Hoeffding. A duração inclui empates. O TTK tem uma amostra por vitória do lado correspondente. Os percentis p50, p90 e p95 usam o posto mais próximo.

DPS e HPS dividem o dano e a cura efetivos de cada equipe pela duração virtual total. O relatório também inclui médias por execução de overheal, mana gasta, mana final e tempo sob controle. A fração de controle divide a soma dos intervalos sob atordoamento ou provocação efetiva pela duração total multiplicada pelo tamanho da equipe. Sobreposições contam uma vez por combatente. Métricas indisponíveis, como o custo de consumíveis, aparecem como `null` em JSON e células vazias em CSV.

O CSV tem uma linha por experimento. Os cabeçalhos usam os caminhos dos campos do JSON. Listas e a semente base são codificadas em JSON nas células. `--trace` inclui eventos, índices e sementes das execuções concluídas. A memória do trace cresce com o total de eventos registrados, e a célula de trace pode ultrapassar o limite de alguns leitores de CSV. Argumentos inválidos geram uma mensagem em stderr e código de saída 1. Falhas técnicas do motor saem em `technicalFailures` com código 1 e ficam fora das estatísticas de combate.

Adicione `--benchmark` para medir o tempo de execução serial e agregação, o throughput em execuções por segundo e o pico de RSS do processo até o fim da agregação. Essas medidas ficam no campo `benchmark`.

`--help` também lista as variantes de calibração da M1.10. Os relatórios distinguem empates por prazo (`timeoutDraws`) e eliminação mútua (`mutualEliminationDraws`). Consulte a [M1.10 no plano](docs/implementation-plan.md#m110--regressão-calibração-inicial-e-entrega-do-marco) para reproduzir os lotes de Monte Carlo.

## Retomar um combate

`advanceCombat(input, rules, content, untilMs, options)` usa um instante virtual absoluto em milissegundos. Se o resultado tiver status `in-progress`, serialize `result.checkpoint` com `JSON.stringify`. Passe o valor desserializado a `resumeCombat(checkpoint, rules, content, untilMs?, options?)` com as mesmas versões de regras e conteúdo. Omitir `untilMs` na retomada executa até o encerramento. Para um duelo diagnóstico segmentado, inclua `mode: "diagnostic-duel"` na entrada.

O evento no instante do corte permanece na fila. `trace: true` devolve os eventos processados no segmento atual. Concatene os traces na ordem dos segmentos para obter o trace do combate completo. As métricas e os limites de eventos são acumulados desde o início do encontro.

## Verificações

```sh
pnpm run typecheck
pnpm run test
pnpm run lint
```

O projeto usa TypeScript estrito com ESM e resolução `NodeNext`. Use a extensão `.js` nos imports relativos entre fontes TypeScript e o nome do pacote nos imports entre workspaces. O build emite JavaScript e declarações em `dist/` na ordem das dependências. O Vitest roda em Node.js e o teste smoke executa o CLI após o build.

Consulte o [plano de implementação](docs/implementation-plan.md) para acompanhar o Marco 1.
