# RPG Idle Medieval

## Mapa do repositório

| Local | Responsabilidade |
| --- | --- |
| [apps/api](apps/api/) | API, persistência e migrações PostgreSQL |
| [apps/web](apps/web/) | Interface Vue, cenas Phaser, replays e testes de navegador; componentes do Mercado em `src/components/market/` |
| [apps/simulator](apps/simulator/) | Simulações e relatórios que usam o motor do jogo |
| [packages](packages/) | Motor, conteúdo versionado, tipos internos e contratos compartilhados |
| [docs](docs/) | [Decisões do jogo](docs/medieval-rpg-projeto.md), [plano de implementação](docs/implementation-plan.md) e [direção visual](docs/arte/direcao-dos-sprites.md) |
| [harness](harness/) | Regras, memória e verificações compartilhadas pelos agentes |

## Executar localmente

Use Node.js `26.13.1` (definido em `.nvmrc`), pnpm `11.25.0` e Docker com Compose. Com o `nvm`, rode `nvm install` e `nvm use` na raiz. Para instalar o pnpm, rode `npm install --global pnpm@11.25.0` com o Node já configurado. Inicie o Docker antes de executar os comandos do Compose.

**1. Instale as dependências e configure o ambiente.** Rode os comandos na raiz do repositório. Crie o `.env` somente na primeira execução.

```sh
pnpm install --frozen-lockfile
cp .env.example .env
```

O PostgreSQL usa a porta `5432` por padrão. Se ela estiver ocupada, configure uma porta livre, como `5433`, em `POSTGRES_PORT`, `DATABASE_URL` e `TEST_DATABASE_URL` no `.env`. Se alterar `POSTGRES_PASSWORD`, use a mesma senha nas duas URLs e codifique os caracteres reservados.

**2. Suba o PostgreSQL, aplique as migrations e inicie a API.** O Compose inicia o PostgreSQL `18.7`. A API fica em `http://127.0.0.1:3000`.

```sh
docker compose up -d --wait
pnpm run build
pnpm --filter @medieval-rpg/api db:migrate
pnpm --filter @medieval-rpg/api start
```

**3. Inicie a interface.** Em outro terminal, use a mesma versão do Node e rode na raiz:

```sh
pnpm --filter @medieval-rpg/web dev
```

Abra [o jogo em `127.0.0.1:5173`](http://127.0.0.1:5173). Crie uma conta, recrute um personagem e inicie uma atividade em Campos Verdes.

Para conferir a conexão da API com o banco, rode `curl -i http://127.0.0.1:3000/health`. Uma conexão saudável retorna `200` com `{"status":"ok"}`. Uma falha de conexão retorna `503` com `{"status":"unavailable"}`. Se mudar `API_PORT` no `.env`, inicie a interface com `WEB_API_TARGET` apontando para o novo endereço da API.

Para encerrar, use `Ctrl+C` nos terminais da API e da interface e rode `docker compose down` na raiz. O volume do PostgreSQL preserva os dados para a próxima execução. Para voltar a rodar, retome a partir do passo 2.

## API e PostgreSQL local

O schema do jogo é `game`. Para gerar uma migration após alterar `apps/api/src/db/schema.ts`, use `pnpm --filter @medieval-rpg/api db:generate --name <nome>`. Revise e versione o SQL e os metadados gerados em `apps/api/drizzle/`. `pnpm --filter @medieval-rpg/api db:check` valida o histórico local. `db:migrate` aplica as migrations pendentes de `DATABASE_URL`. Execute-o antes de iniciar a API após mudanças de schema.

Para testar com PostgreSQL real, crie o banco de testes uma vez e rode a suíte após o build. `TEST_DATABASE_URL` aponta para o banco de testes, onde a suíte aplica migrations e cria contas e personagens de teste.

```sh
docker compose exec postgres createdb -U medieval_rpg medieval_rpg_test
pnpm --filter @medieval-rpg/api test:db
```

### Contas e personagens

As requisições com corpo usam JSON. Envie o `accessToken` retornado pelo login no cabeçalho `Authorization: Bearer <token>` nas rotas autenticadas. O cadastro normaliza o e-mail, aceita senhas de 15 a 128 caracteres Unicode e exige um `username` público e imutável (D-327): 3 a 16 caracteres ASCII entre letras, dígitos e `_`, único sem distinção de maiúsculas e minúsculas, com a grafia original preservada. Nomes reservados (`apps/api/src/auth/reserved-usernames.ts`) retornam `400` e nomes ou e-mails já usados retornam `409`. A sessão expira em 24 horas e o logout revoga o token usado na requisição. Cadastro e login têm limite local de dez requisições por minuto por IP e por rota.

| Método e rota | Entrada | Resultado |
| --- | --- | --- |
| `POST /auth/register` | `email`, `username`, `password` | `201` com a conta (`id`, `email`, `username`, `createdAt`) |
| `POST /auth/login` | `email`, `password` | `200` com `accessToken`, `tokenType` e `expiresAt` |
| `GET /auth/me` | Bearer | `200` com a conta da sessão |
| `POST /auth/logout` | Bearer | `204` |
| `POST /characters` | Bearer, `classId`, `slot` | `201` com personagem e builds |
| `GET /characters` | Bearer | `200` com os personagens ativos da conta, em ordem de slot |
| `GET /characters/:id` | Bearer | `200` com personagem e builds |
| `PUT /characters/:id/attributes` | Bearer e totais de `strength`, `intelligence`, `vitality`, `agility` e `spirit` | `200` com a distribuição e os atributos atualizados |
| `GET /characters/:id/skills` | Bearer | `200` com pontos disponíveis, habilidades da classe e ranks |
| `PUT /characters/:id/skills/:skillId` | Bearer e `rank` alvo | `200` com os pontos e ranks atualizados |
| `PUT /characters/:id/builds/:mode` | Bearer, `revision`, `actions` e `passives` | `200` com a configuração atualizada do modo `pve` ou `pvp` |
| `DELETE /characters/:id` | Bearer | `204` e liberação de slot e classe |

A Alpha aceita `warrior`, `archer`, `mage`, `rogue`, `cleric` e `paladin` nos slots 1 a 3, com uma vaga por classe na equipe. A interface identifica os personagens pela classe. O personagem começa no nível 1 com XP `"0"` e duas configurações de combate, uma PvE e uma PvP. A API envia XP como string decimal e calcula os atributos pelo Game Engine usando o conteúdo experimental versionado. A rota de atributos recebe o total investido em cada atributo e preserva os pontos já aplicados.

Na aba **Habilidades**, o jogador consulta o catálogo ativo da classe, aprende e aprimora habilidades e ajusta as duas configurações de combate. Todas as habilidades estão disponíveis desde o nível 1. Cada configuração permite até quatro ativas e duas passivas. O personagem recebe um ponto inicial e mais um nos níveis 5, 10, 15 e seguintes múltiplos de cinco. A migração `0006_character_skills` habilita a persistência de ranks e configurações.

As abas **Atributos** e **Habilidades** oferecem redefinições separadas. A migração `0007_character_point_resets` habilita a cotação versionada por personagem e o registro dos débitos. Os preços experimentais estão na M3.02 do plano.

| Método e rota | Entrada | Resultado |
| --- | --- | --- |
| `GET /characters/:id/resets/:kind` | Bearer e `kind` igual a `attributes` ou `skills` | `200` com pontos devolvidos, custo, saldo, efeito no PvE e cotação |
| `POST /characters/:id/resets/:kind` | Bearer, `Idempotency-Key` e `quote` retornada pela consulta | `204` após o débito e a redefinição. Se os pontos mudarem ou faltar ouro, retorna `409`. |

### Inventário e equipamentos

| Método e rota | Entrada | Resultado |
| --- | --- | --- |
| `GET /inventory` | Bearer | `200` com `gold`, `stacks` e `equipment` da conta |
| `PUT /characters/:id/equipment/:slot` | Bearer, `Idempotency-Key`, `equipmentId` | `204` após equipar ou substituir o item no slot |
| `DELETE /characters/:id/equipment/:slot` | Bearer e `Idempotency-Key` | `204` após liberar o slot |

O ouro e as quantidades são strings decimais. Cada instância de equipamento informa `id`, `definitionId`, `definitionVersion`, os requisitos públicos da definição (`slot`, `classes`, `minimumLevel`), seu `rarity`, o `enhancementLevel` (aprimoramento de +0 a +10, já somado aos `modifiers`), seus `modifiers` e `equipped`, que vale `null` quando livre ou contém `characterId` e `slot`. O equipamento é compartilhado entre as builds PvE e PvP do personagem. Ao excluir um personagem, seus equipamentos ficam livres no inventário da conta.

Gere um UUID para cada intenção de equipar ou desequipar e reenvie a mesma chave no cabeçalho `Idempotency-Key` ao repetir a requisição. Reutilizar uma chave da conta com outro personagem, slot ou item retorna `409`. O servidor verifica a propriedade e os requisitos do equipamento pelo catálogo experimental do Vertical Slice.

As contas começam com ouro zero e inventário vazio. O servidor registra créditos, débitos e concessões pelo fluxo transacional de economia. Os primeiros ganhos jogáveis entram com as atividades e recompensas do Vertical Slice.

### Ferreiro, reciclagem e NPCs da Capital

Rotas da M4.02 (D-313 a D-319), com DTOs Zod em `packages/contracts/src/blacksmith.ts` e `npcs.ts`. Todas exigem Bearer. Toda operação que altera ouro, estoque ou instâncias exige `Idempotency-Key` (UUID por intenção): a repetição com o mesmo corpo devolve o mesmo resultado sem novo sorteio, débito ou crédito, e a chave reutilizada com outro corpo retorna `409`. O ouro, o pó e as quantidades são strings decimais; as chances são BPS. Todos os valores são experimentais até a M4.07.

| Método e rota | Entrada | Resultado |
| --- | --- | --- |
| `GET /blacksmith/enhancement/:equipmentId` | Bearer | `200` com chance, ouro e pó da próxima tentativa, atributos antes e depois, saldo e `sufficient`; `next` é `null` em +10 |
| `POST /blacksmith/enhancement` | `Idempotency-Key`, `equipmentId`, `expectedTargetLevel`, `expectedGoldCost`, `expectedDustCost` (a cotação exibida) | `201` com a tentativa (sucesso, `roll`, chance, níveis, ouro e pó gastos). A falha consome ouro e pó e preserva item e nível. `409` em +10, com saldo insuficiente ou se a cotação mudou |
| `POST /blacksmith/recycling/preview` | `selection`: `items`, `saved-rule` ou `rule` | `200` com itens elegíveis, pó por item e total, `ineligible` e `truncated` |
| `POST /blacksmith/recycling/confirm` | `Idempotency-Key`, `equipmentIds`, `rule` opcional, `expectedTotalDust` da prévia | `200` com o pó creditado por item. Recusa o lote inteiro (`404`/`409`) se um item sumiu, foi equipado, deixou de casar com a regra ou o pó mudou |
| `GET`/`POST /blacksmith/recycling/rules`, `PUT`/`DELETE /blacksmith/recycling/rules/:id` | `name` e `rule` (`maxRarity`, `maxMinimumLevel`, `slot`, `includeEnhanced`); `POST` exige `Idempotency-Key` | Regras salvas da conta (até 10), aplicadas só sob demanda |
| `GET /capital` | Bearer | `200` com os preços que o Mercador paga por materiais e equipamentos livres, e as ofertas do vendedor de receitas |
| `POST /capital/merchant/sales` | `Idempotency-Key`, `stacks` e/ou `equipmentIds`, `expectedTotalGold` | `200` com o total e o saldo. Equipado ou total diferente do atual: `409`; pó e itens não negociáveis: `404` |
| `POST /capital/recipe-vendor/purchases` | `Idempotency-Key`, `recipeId`, `expectedPriceGold` | `200` com o preço e o saldo. Receita já conhecida ou preço diferente do atual: `409` |

O Mercador só compra itens do jogador; não vende materiais nem equipamentos (D-340). A tentativa de aprimoramento envia o nível-alvo e o custo em ouro e em pó da cotação exibida; vender ao Mercador ou comprar receita envia o total ou o preço exibido. O servidor os confere sob o lock da conta, antes de encerrar a atividade do personagem, de sortear ou de debitar; qualquer diferença responde `409` sem efeito e sem reservar a chave. Os campos entram na impressão digital da operação: a repetição precisa enviar o mesmo pedido, e a mesma chave com outros valores retorna `409`.

O pó de aprimoramento só nasce da reciclagem: o boot da API recusa executores registrados cujos drops de expedição ou dungeon, rendimentos de coleta ou produtos de receita incluam o pó, e o catálogo de NPCs nunca o negocia. Aprimorar um item equipado conta como mudança de equipamento: a expedição ou a dungeon do personagem é reconciliada e encerrada antes do efeito, pelo mesmo caminho de equipar; coleta e fabricação continuam. A migração `0016_starter_weapon_attack` leva as armas iniciais ao catálogo `inventory-0.1.0-experimental.7` (D-318).

Versão das regras de aprimoramento (hipótese experimental da M4.02): cada instância aprimorada guarda em `equipment_instances.enhancement_rules_version` a versão das regras que definiu o bônus do nível atual (nula em +0, gravada em cada sucesso; a migração `0017_enhancement_rules_version` preenche as instâncias já aprimoradas com `enhancement-0.1.0-experimental.1`, e uma restrição do banco mantém nível 0 e versão nula coerentes). Os atributos são sempre resolvidos pelo bônus por nível da versão gravada, a partir do registro `enhancementRulesCatalogs` do conteúdo; regras novas entram como nova versão e nunca reinterpretam itens já aprimorados. Uma instância aprimorada por outra versão não é aprimorada pelas atuais (`409`) até que a tarefa que publicar as regras novas traga a migração explícita ou uma regra de conversão; ela continua utilizável e reciclável, e uma versão desconhecida deste servidor deixa o item indisponível no inventário, como uma definição desconhecida. O sorteio do aprimoramento é injetável só em testes: `createApp` recusa `enhancementRoll` com `NODE_ENV=production`.

As regras salvas de reciclagem têm idempotência própria: `POST /blacksmith/recycling/rules` com a mesma `Idempotency-Key` devolve a mesma regra enquanto ela existe e não foi editada (corpo diferente: `409`). Excluída a regra, a chave volta a ficar livre e repeti-la cria uma regra nova. Evidência em `apps/api/test/blacksmith.integration.ts`, `npcs.integration.ts` e `enhancement-migration.integration.ts`.

### Atividades e liquidação

| Método e rota | Entrada | Resultado |
| --- | --- | --- |
| `POST /activities` | Bearer, `Idempotency-Key`, `characterId`, `locationId`, `reserved` opcional | `201` com a atividade iniciada |
| `GET /activities` | Bearer | `200` com as atividades ainda não liquidadas da conta |
| `GET /activities/latest` | Bearer | `200` com a última atividade de cada personagem ativo, aberta ou encerrada, sem reconciliar |
| `GET /activities/locations` | Bearer | `200` com as localidades, o nível mínimo e os itens que podem ser reservados |
| `GET /activities/report?since=<ISO 8601>` | Bearer | `200` com o resultado liquidado por personagem após `since`, limitado aos últimos 30 dias |
| `GET /activities/:id` | Bearer | `200` após reconciliar até o horário do servidor ou o corte da atividade |
| `GET /activities/:id/scene` | Bearer | `200` com a fase atual e os eventos públicos já ocorridos no encontro em exibição |
| `GET /activities/:id/replay` | Bearer | `200` com os eventos do último encontro concluído; `404` antes do primeiro |
| `POST /activities/:id/stop` | Bearer | `200` após liquidar até o instante da parada |

Cada atividade inclui `result`, a soma das liquidações: XP, ouro, itens, equipamentos, consumo, devolução, vitórias, derrotas, empates, interrupções e o maior nível alcançado. O relatório offline usa o relógio do serviço de atividades e devolve `generatedAt`, que serve como próximo `since`. Ele só descreve o que já foi liquidado e não concede nada.

O replay reproduz no servidor o último encontro concluído de cada lote, a partir da entrada gravada na liquidação, e confere duração e desfecho antes de responder. A resposta traz apenas combatentes e eventos públicos de ataque, cura e queda; a semente não sai do servidor.

A localidade do Vertical Slice é `green-fields`, a partir do nível 1. A expedição solo continua enquanto a conta está conectada e por até 12 horas após a última desconexão. O servidor processa os encontros quando a atividade é consultada, parada ou alterada por uma mudança de build. `expiresAt` fica nulo antes de haver um corte fixado. O campo `endReason` informa o motivo quando a nova expedição termina.

`reserved` aceita `minor-health-potion` com quantidade em string decimal. É possível começar sem poções. O saldo reservado sai do estoque livre e o restante volta no encerramento. A primeira morte encerra a expedição. Se ela começou com poções reservadas, tentar usar uma quando a reserva estiver vazia também encerra a expedição. Consulte D-287 e D-288.

Para validar as 12 horas, o corte de encontros e a retomada após falha, rode `pnpm --filter @medieval-rpg/api test:db` com PostgreSQL conforme a configuração acima.

### Arena de treinamento

| Método e rota | Entrada | Resultado |
| --- | --- | --- |
| `GET /arena` | Bearer | `200` com a formação da conta ou `null`, as regras públicas e `trainingAvailableInMs` |
| `PUT /arena/configuration` | Bearer, `formation` (`front`, `middle`, `rear`) e `revision` conhecida, zero sem formação | `200` com a formação salva; `409` com revisão desatualizada |
| `POST /arena/training` | Bearer, `Idempotency-Key` e `opponent` (`kind: "reference"`, `composition`, `level`) | `201` com a partida; `409` sem formação válida; `429` antes do intervalo |
| `GET /arena/training` | Bearer | `200` com os treinos mais recentes da conta |
| `GET /arena/training/:id/replay` | Bearer | `200` com combatentes e eventos públicos reproduzidos no servidor |

A formação é única por conta e usa a build PvP e o equipamento atuais de cada personagem. O servidor captura os snapshots, simula fora da transação e grava a entrada imutável com a semente e as versões. Os dois trios começam com HP e MP máximos, sem consumíveis. O treino não altera atividades, recursos, XP, ouro, itens ou rating. O adversário é um trio de referência do conteúdo. A M3.05 do plano registra o prazo, o intervalo e a retenção experimentais.

## Interface web

`apps/web` usa Vue, Vite, Tailwind CSS e Pinia. A interface consome somente `@medieval-rpg/contracts`, que reúne os schemas Zod das requisições e respostas públicas, e valida cada resposta antes de exibi-la. O Vite encaminha `/api` para a API em `http://127.0.0.1:3000`. Use `WEB_API_TARGET` para outro endereço. Em produção, o proxy reverso deve encaminhar o upgrade WebSocket de `/api/presence` para `/presence` na API.

O token da sessão fica no `localStorage` do navegador e é descartado no logout ou quando a API responde `401`.

Ao abrir a página ou restabelecer a conexão de presença, a interface reconcilia as atividades e mostra o resumo desde a última visualização neste navegador. Enquanto a página está visível, ela sincroniza a cada 60 s. Cada aba autenticada mantém o WebSocket de presença mesmo minimizada. No detalhe da expedição, o campo de batalha acompanha o personagem desde a busca até o combate e a recuperação. A cena e o replay histórico carregam o Phaser sob demanda. O replay oferece velocidades 1x, 2x e 4x e salto ao resultado. Ambas as telas oferecem modo simplificado e suspendem a renderização com a aba oculta.

Em Expedições é possível iniciar ou reiniciar atividades com escolha de localidade e reserva de poções, além de abrir o detalhe de expedições em andamento ou encerradas. A Arena salva o trio da conta, treina contra trios de referência e abre o replay de cada treino. Abaixo de 768 px, a Arena fica no menu Mais. A ficha em Equipe abre em Atributos e oferece as abas Equipamento e Habilidades. O conteúdo do Início fica para uma etapa futura. A partir de 1280 px, a coluna direita resume a equipe e oferece o botão Expandir equipe. Em telas menores, o botão fica no cabeçalho.

Abaixo de 768 px a navegação fica na base e os diálogos abrem como bottom sheet. A partir de 768 px a navegação passa para a lateral, a equipe expandida abre à direita e a preparação da expedição abre num modal centralizado. A largura mínima suportada é 320 px.

Os testes de Playwright simulam a API com fixtures validadas pelos contratos. Eles verificam os fluxos principais, a ausência de rolagem horizontal e a geometria dos diálogos em 320, 390, 768, 1280 e 1440 px. As capturas de cada largura ficam em `apps/web/test-results/screens/` para revisão visual.

```sh
pnpm --filter @medieval-rpg/web exec playwright install chromium
pnpm --filter @medieval-rpg/web test:e2e
```

O fluxo completo do Vertical Slice roda pela interface com a API compilada e o banco de testes: cadastro, login, recrutamento, atividade, retorno com relatório, replay, equipamento obtido e reinício. `apps/api/test/e2e-server.mjs` aplica as migrations em `TEST_DATABASE_URL`, registra uma variante de teste de Campos Verdes com botas garantidas e aceita `POST /test/clock` para avançar o relógio. Esse servidor só existe para o teste e não é usado por `src/main.ts`.

```sh
pnpm --filter @medieval-rpg/web test:flow
```

### Recursos visuais do combate

Os efeitos de corte, fogo e gelo vêm de [combat-effects.aseprite](docs/arte/fontes/combat/combat-effects.aseprite), com cinco quadros de 32×32 por efeito. O Phaser usa o PNG exportado. Na raiz do projeto, exporte com o Aseprite disponível no PATH. [CLI do Aseprite](https://aseprite.org/docs/cli/)

```sh
aseprite -b docs/arte/fontes/combat/combat-effects.aseprite --sheet-type rows --sheet-width 160 --sheet apps/web/src/assets/combat/combat-effects.png
```

Por padrão, em desenvolvimento e em produção, a cena usa o corpo equipável recortado do atlas aprovado. Na bancada com `VITE_SPINE_EVALUATION=1`, a cena de um Mago carrega o runtime Spine Phaser 4 e o esqueleto experimental [mage-rig.json](apps/web/src/assets/combat/mage-rig.json). Para avaliar o mesmo recorte em um build do Playwright, rode `VITE_SPINE_EVALUATION=1 pnpm --filter @medieval-rpg/web test:e2e`. O build padrão usa o sprite em camadas. Confirme a licença do Spine antes de distribuir um build com o runtime. [Licença dos runtimes](https://esotericsoftware.com/spine-runtimes-license)

## Simulador

Para rodar só o simulador, instale as dependências com `pnpm install --frozen-lockfile`, rode `pnpm run build` e consulte `pnpm --filter @medieval-rpg/simulator start --help`. O simulador roda com Node e pnpm.

O CLI executa o motor com fixtures experimentais para Guerreiro, Mago e Clérigo. Os cenários disponíveis são `diagnostic-duel`, `pve-solo`, `pve-trio` e `pvp-trio`. O duelo é um diagnóstico interno. O PvP usa um trio espelhado. A equipe de referência alterna entre ataque e defesa no duelo e no PvP.

Use o mesmo cenário, semente base, número de execuções e conjunto de versões para reproduzir um experimento. O padrão é o motor `0.1.0-experimental.4` com o conteúdo `0.1.0-experimental.3`, que inclui o reequilíbrio de VIT e cura. Para reproduzir a linha de base da M1.10, selecione `--content-version 0.1.0-experimental.2`. `--help` lista as combinações disponíveis de motor, conteúdo e schema.

```sh
pnpm --silent --filter @medieval-rpg/simulator start --scenario pvp-trio --seed reproducao-m1 --runs 1000 > relatorio.json
pnpm --silent --filter @medieval-rpg/simulator start --scenario pvp-trio --seed reproducao-m1 --runs 1000 --format csv > relatorio.csv
```

Para comparar a dungeon Normal com expedições solo por personagem-hora (D-292), use `--activity dungeon-vs-solo`. O relatório cobre as 20 composições e as seis classes. `--level` define o nível dos personagens e `--hours` as horas simuladas, até 12. A derivação `simulator-activity-seed-v1` usa a semente base, a localidade e a composição ou a classe.

```sh
pnpm --silent --filter @medieval-rpg/simulator start --activity dungeon-vs-solo --level 8 --hours 12 --seed m3-dungeon > dungeon.json
```

A M3.07 acrescenta `--activity solo-career` e `--activity pvp-matrix`. O primeiro simula a progressão solo das seis classes desde o nível 1, em sessões de `--session-minutes` e até `--hours` horas no total. Com `--runs` acima de zero, também amostra encontros isolados. O segundo executa os 20 × 20 pares ordenados de trios da arena de treinamento, com `--runs` partidas por par. `--profile reference|planned|equipped` e `--variant 1|2|3` escolhem as builds nas três atividades. O padrão `reference` mantém a calibração da M3.04. Com `--format csv`, sai uma linha por composição ou personagem. Os resultados e a triagem estão na M3.07 do plano.

```sh
pnpm --silent --filter @medieval-rpg/simulator start --activity solo-career --hours 24 --profile planned --variant 1 --seed m3.07-solo --runs 0 > solo.json
pnpm --silent --filter @medieval-rpg/simulator start --activity pvp-matrix --level 10 --runs 50 --profile planned --variant 1 --seed m3.07-pvp > pvp.json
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

Consulte o [plano de implementação](docs/implementation-plan.md) para acompanhar os marcos.
