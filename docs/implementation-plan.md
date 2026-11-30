# Plano incremental de implementação — RPG Idle Medieval

> Versão do plano: 1.0.0 · 28/11/2026
> Baseline: `medieval-rpg-projeto.md` v0.23.0 (D-001 a D-289)
> Estado de implementação: M1.01 a M1.10, M2.01 a M2.09 e M3.01 a M3.03 concluídas.

## 1. Objetivo e modo de uso

Transformar as decisões aprovadas em entregas testáveis. Este plano operacional não aprova novas regras de jogo. As tarefas, nomes de scripts, fixtures e divisões de trabalho são propostas de execução; o documento principal continua sendo a fonte de verdade.

O primeiro marco é detalhado em tarefas pequenas, utilizáveis por agentes de codificação. Os marcos posteriores têm escopo e portas de qualidade, mas serão refinados com a evidência obtida no motor. Não atribuir prazos sem conhecer equipe, disponibilidade, pipeline artístico e benchmarks.

Estados: `[ ]` pendente; `[x]` concluída com evidência; bloqueios e decisões pendentes devem ser registrados na própria tarefa. IDs de tarefas permanecem estáveis. Executar uma tarefa por vez ou paralelizar somente as que não disputam contratos e arquivos. Ao concluir, registrar comandos, resultados, limitações e referência ao commit, se houver.

## 2. Marcos e dependências

| Marco | Entrega | Dependência / porta de entrada |
| --- | --- | --- |
| M1 — Game Engine | Motor puro, CLI, testes e evidências reproduzíveis | Planejamento v0.19.0 |
| M2 — Vertical Slice | Primeiro ciclo jogável com persistência e interface | M1 aprovado |
| M3 — Alpha fechada | Seis classes, builds, trio, dungeon e treino | M2 estável |
| M4 — Beta fechada | Economia, mercado, ranqueada contínua e conteúdo completo | M3 validada |
| M5 — MVP público | Produto testado, balanceado e operacional | M4 e critérios de lançamento |

Não iniciar todos os módulos do MVP simultaneamente. O simulador deve exercitar o motor real, não um motor descartável. Toda alteração de regra relevante deve possuir testes e identificação de versão.

## 3. Marco 1 — Game Engine (prioridade imediata)

Referências principais: seções 8.6, 9.10, 10, 14A e 14F. Nenhuma dependência de banco, API, navegador, assets ou serviços externos. Fixtures mínimas de Guerreiro, Mago e Clérigo; duelos 1v1 são diagnósticos internos, não uma modalidade pública.

### M1.01 — Bootstrap do workspace

- [x] Criar `package.json` raiz privado, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.gitignore` e configuração do Vitest. Escolher Node LTS compatível, fixar versão de pnpm e versionar lockfile; não presumir versões já instaladas.
- [x] Inicializar apenas `packages/game-types`, `packages/game-content`, `packages/game-engine` e `apps/simulator`, com manifests privados, exports e dependências workspace explícitas.
- [x] Configurar TypeScript estrito (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`); escolher estratégia de módulos coerente e documentar como executar o CLI.
- [x] Criar scripts raiz `typecheck`, `test`, `build` e `lint` (este último com configuração mínima); incluir teste smoke e README curto de execução. Não criar infraestrutura de produção.

**Aceite:** instalação limpa via lockfile, scripts executáveis e aprovados; imports entre pacotes resolvem; nenhuma dependência de NestJS, PostgreSQL, Redis, Vue ou Phaser. Dependências sem ciclos: engine/content → types; CLI → engine/content. **Dependências:** nenhuma.

**Verificação em 28/11/2026.** `pnpm install --frozen-lockfile`, `pnpm run typecheck`, `pnpm run build`, `pnpm run lint` e `pnpm run test` passaram com Node.js 26.13.1 e pnpm 11.25.0. O build seguiu a ordem das dependências e o lockfile confirma o grafo acima. O smoke importou engine e content pelo CLI compilado. A resolução de `game-types` foi verificada a partir de engine e content com `pnpm --filter @medieval-rpg/game-content --filter @medieval-rpg/game-engine exec node --input-type=module -e 'await import("@medieval-rpg/game-types")'`. `pnpm --filter @medieval-rpg/simulator start` confirmou a inicialização. O CLI terá cenários e relatórios na M1.08. A próxima tarefa é a M1.02.

### M1.02 — Contratos internos e conteúdo mínimo

- [x] Definir `PrimaryStats`, `SecondaryStats`, `ClassId`, `CharacterDefinition`, `WeaponProfile`, `StatModifier`, `VersionRef` e IDs/unidades. Usar a seção 14F como referência; o arquivo TypeScript de proposta fornecido separadamente pode ser aproveitado se disponível, mas não é obrigatório nem definitivo.
- [x] Definir contratos de entrada/saída, snapshots de personagens/monstros, builds, habilidades e efeitos necessários ao primeiro incremento. Representar PvE solo/trio e PvP trio/trio por uniões discriminadas. Fixtures diagnósticas podem utilizar um executor interno de duelos, sem abrir essa modalidade na API pública do jogo.
- [x] Criar conteúdo experimental versionado: três classes de referência, armas mínimas, um inimigo e regras iniciais. Identificar números experimentais explicitamente. Validar IDs únicos, referências, ranks, intervalos, unidades e compatibilidade de versões.

**Aceite:** tipos compilam, fixtures válidas passam e casos inválidos são rejeitados; snapshots readonly e não mutados; nenhum catálogo privado importado pelo engine. **Dep.:** M1.01.

**Verificação em 28/11/2026.** `pnpm run typecheck`, `pnpm run build`, `pnpm run lint` e `pnpm run test` passaram com Node.js 26.13.1 e pnpm 11.25.0. Os 21 testes incluem o smoke do CLI e os casos de `test/combat-data.test.ts` para versões, referências, unidades, ranks, slots e imutabilidade. A validação de regras, catálogo e snapshots também passou pelo JavaScript compilado em Node.js. O motor recebe o catálogo por parâmetro e importa apenas `game-types`.

**Recorte.** O conteúdo `0.1.0-experimental.1` contém Guerreiro, Mago, Clérigo, quatro perfis de ataque básico, três habilidades e o encontro solo Mago contra Lobo. Bases, tempos, custos e coeficientes são experimentais. O crescimento das três classes segue D-157. A semente é um texto opaco até a M1.04. A formação é representada por tuplas readonly, com validação da equipe completa prevista na M1.06. A próxima tarefa é a M1.03.

### M1.03 — Atributos, modificadores e matemática

- [x] Implementar as funções puras de atributos primários, crescimento automático, pontos livres e secundários, com tabela das seis classes aprovada, mesmo que apenas três tenham fixtures jogáveis inicialmente.
- [x] Utilizar coeficientes experimentais da seção 9.10 como configuração injetada, nunca como números definitivos embutidos. Manter precisão e multiplicador crítico nas regras, não como atributos extras.
- [x] Definir política explícita de arredondamento, limites de inteiros seguros, conversões BigInt/number, BPS absoluto/relativo e resíduos fracionários. Testar ordem de aplicação de modificadores e recálculo quando máximos de HP/MP mudarem; política ainda não aprovada deve ser marcada experimental.
- [x] Implementar pipeline de dano físico e mágico, mitigação, acerto/evasão, crítico e bloqueio conforme fórmulas de referência; dano verdadeiro ignora defesas. Isolar subtipos e regras não calibradas.

**Aceite:** fixtures numéricas reproduzíveis, monotonicidade das fórmulas relevantes, ausência de NaN/overflow silencioso, limites de recursos válidos e bônus não aplicados duas vezes. Testes de borda, incluindo nível 1 e valores extremos. **Dep.:** M1.02.

**Verificação em 28/11/2026.** `pnpm run typecheck`, `pnpm run build`, `pnpm run lint` e `pnpm run test` passaram com Node.js 26.13.1 e pnpm 11.25.0. Os 44 testes incluem vetores das seis classes, monotonicidade, ordem dos modificadores, limites de HP/MP, dano e regeneração segmentada. Os exports compilados também reproduziram os atributos da fixture do Mago e o ataque básico contra o Lobo, com 38 de dano e resíduo de 0,7114. As regras numéricas estão no motor `0.1.0-experimental.2`, associado ao conteúdo `0.1.0-experimental.1`.

**Política numérica experimental.** O orçamento livre parte de zero no nível 1. Em cada grupo de modificadores, somar os absolutos, aplicar de uma vez a soma dos relativos e arredondar para baixo. Aplicar o grupo permanente antes do temporário. Derivar os secundários a partir dos primários efetivos, aplicar cada grupo de modificadores secundários uma vez e então aplicar os limites. Usar inteiros seguros nas fronteiras e BigInt nos intermediários. Arredondar os BPS naturais ao mais próximo, com empate para cima, e a mitigação para baixo. Arredondar custos de mana e intervalos básicos para cima.

**Recursos e dano.** Preservar HP/MP atuais até os novos máximos. Carregar o resíduo de dano com escala de 10¹⁶ e o de regeneração de mana com escala de 10⁷, ambos como BigInt. Zerar o resíduo de mana ao atingir o máximo. O executor recebe a responsabilidade pela aplicação de dano ao HP e pelo armazenamento dos resíduos. O dano verdadeiro aplica diretamente o valor fixo. Os subtipos mágicos ficam para calibração posterior. A próxima tarefa é a M1.04, que fornece os sorteios determinísticos.

### M1.04 — PRNG determinístico e serializável

- [x] Escolher e documentar algoritmo não criptográfico versionado, formato de semente, domínio do estado e método de amostragem sem viés evitável. Semente de combate de produção será gerada no servidor futuramente, não pelo cliente.
- [x] Implementar geração, restauração e derivação determinística de streams; separar combate e loot quando ambos estiverem disponíveis. Não usar RNG global.
- [x] Criar vetores de referência de sequência e testes de serialização e restauração, incluindo sementes e estados inválidos.

**Aceite:** mesma semente/algoritmo gera mesma sequência; restaurar o estado reproduz os valores seguintes; operações de observação não consomem RNG. **Dep.:** M1.02; pode avançar em paralelo a M1.03 se interfaces estabilizadas.

**Contrato `xoshiro128ss-v1`.** A transição usa xoshiro128** 1.1, um PRNG não criptográfico. O objeto JSON contém `algorithm` e `words`, uma lista de quatro inteiros sem sinal de 32 bits com pelo menos uma palavra diferente de zero. Cada sorteio retorna o valor e um novo estado. `restoreRandomState` valida a versão e as palavras antes de copiar o estado. [Implementação de referência do xoshiro128**](https://prng.di.unimi.it/xoshiro128starstar.c)

**Semente e derivação.** `createRandomState` recebe uma semente textual e, opcionalmente, um caminho de segmentos estáveis. Cada parte tem de 1 a 255 unidades UTF-16, tratadas literalmente. O FNV-1a de 64 bits recebe, na ordem, o comprimento de cada parte em um byte seguido por suas unidades UTF-16 em little-endian. O hash inicializa o SplitMix64. Cada uma das duas primeiras saídas preenche duas palavras, com a metade baixa primeiro. A derivação independe do consumo de outros fluxos e o hash admite colisões. O servidor gerará as sementes de combate em produção. A integração dos fluxos de combate e loot acompanha seus executores. [FNV-1a](https://www.rfc-editor.org/rfc/rfc9923.html) · [SplitMix64](https://prng.di.unimi.it/splitmix.c)

**Amostragem.** `nextRandomInt` recebe um limite exclusivo entre 1 e 2³². Calcula o maior múltiplo do limite até 2³² e descarta valores a partir desse múltiplo antes de aplicar o módulo. Cada tentativa avança o estado. Para sorteios em BPS, o limite é 10.000 e os resultados vão de 0 a 9.999.

**Verificação em 28/11/2026.** `pnpm run typecheck`, `pnpm run lint` e `pnpm run test` passaram com Node.js 26.13.1 e pnpm 11.25.0. O comando de testes executou `pnpm run build` e passou em 54 testes, dos quais 10 em `test/random.test.ts`. Os casos cobrem vetores fixos, derivação por caminho, retomada após JSON, imutabilidade, entradas inválidas e rejeição no limite de BPS. Os exports compilados reproduziram os sorteios 8.771 e 6.542 da fixture do Mago contra o Lobo, com restauração entre ambos. A próxima tarefa é a M1.05.

### M1.05 — Relógio virtual e fila de eventos

- [x] Implementar fila ordenada por instante virtual e desempate explícito, sequência estável, avanço sem timers reais e cancelamento/validação de eventos obsoletos.
- [x] Definir política experimental de simultaneidade (incluindo mortes no mesmo instante), com testes espelhados; não escolher prioridade de lado implicitamente pela ordem do array.
- [x] Definir contrato de eventos no limite temporal e de checkpoint: cada evento pertence a um único intervalo lógico, incluindo cortes que coincidem com seu instante. Limitar encadeamentos de tempo zero e eventos máximos.

**Aceite:** ordem previsível, nenhuma regressão temporal, eventos obsoletos ignorados com segurança, proteção contra loops infinitos e equivalência ao serializar/restaurar fila. **Dep.:** M1.02.

**Fila e corte experimental.** A fila ordena pelo milissegundo e usa uma sequência monotônica para desempatar. A sequência identifica o evento para cancelamento e segue crescendo ao reagendar. `takeNextTimelineBatch` entrega um lote por vez dentro de `[nowMs, cutoffMs)`. Um segmento termina quando a função retorna `cutoff`. Eventos no instante exato do corte ficam pendentes e pertencem ao segmento seguinte. O mesmo corte exclusivo pode representar o prazo máximo do encontro.

**Simultaneidade experimental.** O executor prepara todas as ações elegíveis do lote a partir do estado no início dele e aplica seus efeitos em conjunto. Ações geradas para o mesmo milissegundo formam o próximo lote e veem os efeitos já aplicados. Avaliar eliminação somente depois de esgotar os lotes do instante. `resolveElimination` devolve empate se ambos os lados ficarem sem sobreviventes e vitória do lado sobrevivente se apenas o outro for eliminado. A M1.06 aplica essa política aos ataques básicos.

**Checkpoint e orçamento.** O snapshot da fila usa `schemaVersion: 1` e preserva relógio, sequência, eventos pendentes, limites injetados e contagens total e por instante. O `TimelinePayload` contém dados imutáveis que preservam seu valor em JSON. Eventos sem dados usam `null`. Tanto o agendamento quanto a restauração validam esse formato. O leitor do domínio valida e copia os dados específicos de cada evento restaurado. A fila verifica a versão, a ordem, os tempos, as sequências e os contadores. No instante zero, o total processado deve ser igual ao total do instante. Os limites contam eventos retirados da fila, inclusive reações sem avanço de tempo. Um lote que excede qualquer limite retorna `event-limit` antes de retirar eventos. A M1.09 compõe a fila com o estado completo do combate.

**Verificação em 28/11/2026.** `pnpm run typecheck`, `pnpm run lint` e `pnpm run test` passaram com Node.js 26.13.1 e pnpm 11.25.0. O comando de testes executou `pnpm run build` e passou em 66 testes, dos quais 12 em `test/timeline.test.ts`. Os casos cobrem ordenação, cancelamento, cortes exatos, equivalência entre execução contínua e segmentada após JSON, limites e eliminações em cenários espelhados. Os exports compilados preservaram um evento no corte de 10 ms e o entregaram após restaurar a fila. A próxima tarefa é a M1.06.

**Correções da revisão em 28/11/2026.** Quatro regressões em `test/timeline.test.ts` cobrem payloads que perderiam dados, round-trip de `null` e dados aninhados, retorno inválido do leitor e contador inconsistente em 0 ms. Typecheck, lint, build e os 70 testes passaram com o mesmo ambiente. Os exports compilados também rejeitaram o agendamento de `undefined` e o checkpoint que permitiria uma reação extra em 0 ms.

### M1.06 — Combate básico

- [x] Construir estado próprio a partir de snapshots imutáveis. HP/MP, ataque básico por arma, seleção de alvos, posição lógica e dano; sem colisão ou movimento autoritativo.
- [x] Usar M1.03–05; validar equipes, identidades únicas, recursos, posições e versões. Implementar duelo diagnóstico e PvE básico, e validar entrada PvP trio/trio sem consumíveis.
- [x] Encerrar confrontos por vitória, derrota (vitória adversária) ou empate conforme política experimental. Falhas técnicas retornam resultado discriminado, nunca derrota. Definir métricas básicas e trace opcional.

**Aceite:** mesmos inputs/seed/versões reproduzem resultado; HP/MP válidos; snapshots congelados em testes permanecem intactos; casos espelhados não favorecem estruturalmente um lado; trace ligado/desligado não altera resultado. **Dep.:** M1.03, M1.04, M1.05.

**Entradas e versão.** `simulate` executa PvE solo ou trio e PvP trio contra trio. `simulateDiagnosticDuel` recebe um combatente de cada lado em contrato próprio. Ambos usam `game-engine` `0.1.0-experimental.3` e schema de entrada `1`, com regras e catálogo injetados. O catálogo de referência continua na versão `0.1.0-experimental.1`. O PvE e o duelo partem dos recursos do snapshot. A arena inicia com HP e MP máximos de cada personagem e mantém seus atributos efetivos.

**Política experimental.** O primeiro ataque espera um intervalo da arma e os seguintes mantêm a mesma cadência. O alvo vivo é escolhido na ordem frontal, intermediário e retaguarda, com empate pelo ID em ordem de unidades UTF-16. O fluxo `combat` consome três sorteios por ataque elegível, para acerto, crítico e bloqueio. Os eventos simultâneos têm sequência estável a partir da ordem canônica dos IDs e resolvem os alvos antes de aplicar o dano. O resíduo de dano fica no par origem e alvo. A ordem dos impactos no lote atribui o dano efetivo até o HP disponível. Combatentes vivos regeneram mana pelo tempo transcorrido. Um nocaute cancela o próximo ataque da origem incapacitada. Eliminação dos dois lados no mesmo instante e chegada ao prazo exclusivo resultam em empate.

**Resultados e limites.** O resultado inclui recursos finais, eventos processados e métricas por combatente de ataques, acertos, críticos, bloqueios efetuados e dano efetivo causado e recebido em strings decimais. O trace opcional acrescenta ataques e nocautes. Falhas de entrada, versão, orçamento de eventos ou faixa numérica retornam `technical-failure`. O orçamento padrão é de 100.000 eventos por execução e 256 por instante, com substituição técnica em `SimulationOptions`. O recorte executa ataques básicos e valida as reservas PvE. Habilidades e efeitos entram na M1.07, cenários no CLI na M1.08 e retomada completa na M1.09.

**Verificação em 28/11/2026.** `pnpm run typecheck`, `pnpm run lint` e `pnpm run test` passaram com Node.js 26.13.1 e pnpm 11.25.0. O comando de testes executou `pnpm run build` e passou em 87 testes, dos quais 17 em `test/basic-combat.test.ts`. Os casos incluem 16 sementes PvP espelhadas, simultaneidade letal, seleção de alvos, cancelamento, prazo exclusivo, imutabilidade, limites e invariância ao trace. O pacote compilado reproduziu a vitória da fixture do Mago contra o Lobo em 10.115 ms, com 22 HP, 93 MP e 11 ataques processados. A próxima tarefa é a M1.07.

### M1.07 — Habilidades, alvos e efeitos declarativos

- [x] Definir tipos e handlers reutilizáveis para dano, cura, barreiras, modificadores, controle, periódicos, dissipação e interrupção. Implementar por incrementos: dano/cura; buffs/barreiras/periódicos; controle, resistência progressiva, interrupção e dissipação.
- [x] Implementar mana, recarga e conjuração conforme regras experimentais; ataques básicos não reduzem automaticamente recargas de habilidades. Validar prioridade, condições predefinidas, armas, classe, rank e slots.
- [x] Implementar passivas separadas e mecanismos de gatilhos limitados; definir empilhamento, duração, expiração, alvos mortos, overheal e recálculo de recursos. Suportar provocação e demais efeitos conforme necessidades das fixtures, sem serviços exclusivos por habilidade.
- [x] Criar conjunto mínimo de habilidades de Guerreiro, Mago e Clérigo que exercite dano físico, mágico, cura, controle e sinergias. Não produzir as 60 habilidades nesta tarefa.

**Aceite:** testes de custo/recarga, prioridades, alvos, dissipação, ticks, cura efetiva, proteção, controle progressivo, simultaneidade, gatilhos e casos extremos. Motor compartilhado por personagens/monstros. **Dep.:** M1.06.

**Versões e recorte.** `simulate` e `simulateDiagnosticDuel` aceitam o motor `0.1.0-experimental.4`, que exige `skillCombat` nas regras. O catálogo experimental `0.1.0-experimental.2` traz 12 habilidades declarativas de Guerreiro, Mago, Clérigo e Lobo. O motor `0.1.0-experimental.3` continua disponível para reproduzir os encontros de ataques básicos. As habilidades deste incremento usam alvos individuais. A seleção final do catálogo e o balanceamento seguem pendentes.

**Janelas e recursos.** A primeira janela e as janelas após uma ação ou interrupção usam o intervalo efetivo da arma no agendamento. Selecionar a primeira ativa ou suprema elegível na lista e usar o básico como fallback. A condição é avaliada antes do início e o alvo fica fixo até a conclusão. Cobrar mana e iniciar recarga absoluta no começo da ação. Interrupção ou perda do alvo preservam custo e recarga. Atordoamento adia janelas prontas. Removê-lo pode liberar uma nova onda no mesmo instante. Alvos aliados são selecionados pelo menor percentual de HP entre os elegíveis vivos, com empate por formação e ID.

**Ordem experimental dos efeitos.** Regenerar mana pelo tempo transcorrido e expirar estados antes de preparar ações e ticks do lote. Preparar os efeitos com os atributos e elegibilidade do início do lote. Resolver a absorção por barreiras antes de reduzir HP. Em seguida, aplicar cura, dissipação e interrupção, e então os novos estados. Conjurações com conclusão naquele instante resolvem antes das interrupções. A cura pode estabilizar um alvo que começou o lote vivo. O nocaute é avaliado após o lote e a eliminação após todas as ondas do instante. Efeitos de uma mesma ação são independentes. O dano verdadeiro usa o valor fixo e pode ser absorvido por barreiras.

**Estados e passivas.** Reaplicar o mesmo efeito da mesma habilidade e origem renova o estado. Origens ou efeitos distintos coexistem. Barreiras e dissipações consomem primeiro os estados compatíveis mais antigos. Ticks ocorrem estritamente antes da expiração. Um periódico já aplicado pode continuar enquanto o alvo estiver vivo. Modificadores e passivas preservam o equipamento incluído no snapshot e aplicam apenas o delta das fórmulas quando mudam primários. HP e MP ficam limitados aos novos máximos. Gatilhos passivos respondem a acerto básico, têm recarga própria e executam efeitos diretos em nova onda sujeita ao orçamento de eventos. Atordoamento e provocação compartilham resistência progressiva por alvo. A fixture acrescenta 2.500 BPS a cada tentativa, até 10.000 BPS, com reinício após 8.000 ms sem tentativa de controle. Provocação redireciona o ataque comum e habilidades de alvo inimigo para a origem viva.

**Verificação em 28/11/2026.** `pnpm run typecheck`, `pnpm run lint` e `pnpm run test` passaram com Node.js 26.13.1 e pnpm 11.25.0. O comando de testes executou `pnpm run build` e passou em 107 testes, dos quais 20 em `test/skills.test.ts`. Os testes cobrem custo, prioridade e condições, recarga, conjuração e interrupção, cura e overheal, proteção, ticks, dissipação, provocação, resistência, gatilhos e simultaneidade espelhada. No pacote compilado, a fixture com habilidades terminou em vitória do trio em 5.202 ms, com 14 eventos processados e interrupção do Lobo. A fixture de combate básico reproduziu o resultado de 10.115 ms. A próxima tarefa é a M1.08.

**Correções da revisão em 28/11/2026.** O nocaute recalcula os atributos sem os modificadores temporários da origem para os ticks posteriores. A seleção de inimigo aplica provocação antes de verificar se o alvo está conjurando. Uma origem provocadora inelegível faz o executor tentar a próxima ação da lista ou o ataque básico. O catálogo com habilidades admite até 16 efeitos por rank de ação e 16 regras por rank passivo. A fila verifica o orçamento total e por instante antes de inserir um evento para o instante em curso. Seis regressões verificam essas correções em `test/skills.test.ts`. Typecheck, lint, build e os 113 testes passaram. As duas fixtures compiladas reproduziram os resultados de 10.115 ms e 5.202 ms.

### M1.08 — Simulador CLI e experimentos básicos

- [x] Criar CLI para cenários, sementes, número de execuções, versões, trace e saída JSON/CSV. Inputs inválidos retornam erro; relatórios registram hipóteses e falhas separadas de resultados de jogo.
- [x] Implementar duelo diagnóstico, PvE solo, trio PvE e trio PvP com fixtures compatíveis. Cenários iniciais não representam balanceamento das seis classes.
- [x] Agregar vitórias/derrotas/empates, pontuação esperada, duração/TTK, DPS, HPS, overheal, mana, controle e custo de consumíveis quando disponíveis. Registrar tamanho amostral e medida de incerteza adequada.
- [x] Testar seeds derivadas por cenário/índice independentes da ordem de execução. Medir throughput e memória serialmente antes de considerar Piscina.

**Aceite:** repetir experimento com a mesma configuração gera resultados equivalentes (exceto metadados de tempo real explicitamente separados); JSON/CSV legíveis e consistentes; smoke de CLI automatizado; comando de reprodução documentado. **Dep.:** M1.06; ampliar após M1.07.

**Cenários e métricas.** O CLI oferece `diagnostic-duel`, `pve-solo`, `pve-trio` e `pvp-trio` para as combinações de versões das M1.06 e M1.07. O trio PvP é espelhado e usa o prazo experimental de 180.000 ms. A referência alterna lados no duelo e no PvP. `simulator-combat-seed-v1` deriva a semente da execução pelo cenário, pela semente base e pelo índice iniciado em zero. A pontuação esperada tem intervalo conservador de 95% por Hoeffding. O TTK considera as vitórias de cada equipe. A opção `measureControl` do motor com habilidades acumula a união dos intervalos de atordoamento e provocação efetiva por combatente. A fração de controle do relatório usa a duração total multiplicada pelo tamanho da equipe. O custo de consumíveis fica indisponível enquanto o motor carecer dessa métrica. O README documenta as fórmulas, a reprodução e o limite de célula que pode afetar CSV com trace.

**Verificação em 28/11/2026.** Uma cópia temporária passou em `pnpm install --frozen-lockfile`, `pnpm run typecheck`, `pnpm run lint` e `pnpm run test`, que também executou o build. Os 134 testes passaram com Node.js 26.13.1 e pnpm 11.25.0. `test/simulator.test.ts` cobre os quatro cenários nas duas combinações de versões, seeds fora de ordem, invariância ao trace, métricas e isolamento de falhas. `test/workspace.test.ts` executa o CLI compilado. A comparação dos quatro cenários com dez execuções e trace confirmou JSON idêntico entre repetições e CSV equivalente campo a campo. O leitor de CSV precisou ampliar o limite por célula para o trio PvP.

**Benchmark serial em 28/11/2026.** Em macOS arm64 com Node.js 26.13.1, cada cenário rodou em processo próprio com o motor `0.1.0-experimental.4`, conteúdo `0.1.0-experimental.2`, schema 1 e semente base `benchmark-m1.08`. As 40.000 execuções concluíram sem falha técnica. O tempo cobre simulação e agregação com trace desligado. O RSS é o pico do processo até esse ponto.

| Cenário | Execuções | Tempo real | Execuções/s | Pico de RSS |
| --- | ---: | ---: | ---: | ---: |
| `diagnostic-duel` | 10.000 | 446 ms | 22.400 | 92 MiB |
| `pve-solo` | 10.000 | 335 ms | 29.850 | 89 MiB |
| `pve-trio` | 10.000 | 439 ms | 22.790 | 93 MiB |
| `pvp-trio` | 10.000 | 1.931 ms | 5.178 | 121 MiB |

```sh
pnpm --silent --filter @medieval-rpg/simulator start --scenario pvp-trio --seed benchmark-m1.08 --runs 10000 --benchmark
```

O simulador permanece serial para essas fixtures. A próxima tarefa é a M1.09.

### M1.09 — Checkpoint e retomada de combate

- [x] Introduzir contratos de avanço parcial e retomada, com snapshot inicial, relógio, fila, sequência, estado RNG, efeitos, conjurações, recargas, recursos, resíduos e estatísticas.
- [x] Garantir versão compatível e serialização sem perda. Comparar execução integral com cortes arbitrários, cortes no instante de eventos, repetição da restauração e trace opcional.
- [x] Preparar fronteira de retomada para atividades idle, sem persistência nem dependências de infraestrutura.

**Aceite:** resultado final e eventos relevantes equivalentes aos da execução integral; checkpoints independentes e sem referências mutáveis às entradas; versão incompatível falha explicitamente. **Dep.:** M1.07, M1.05.

`advanceCombat` e `resumeCombat` compartilham a execução de `simulate` e `simulateDiagnosticDuel` nos motores `0.1.0-experimental.3` e `0.1.0-experimental.4`. O corte absoluto é exclusivo e pode coincidir com um evento. O instante é processado inteiro na retomada, incluindo reações de tempo zero. O agendamento continua usando o prazo do encontro. O trace é opcional por segmento e fica disponível no resultado da chamada. Os limites de eventos e a medição de controle vêm do checkpoint. Uma pausa devolve `in-progress`, o encerramento devolve `completed` e uma falha devolve `technical-failure`. O checkpoint pode ser armazenado com o cursor de uma atividade quando houver persistência.

O schema JSON do checkpoint começa em 1 e preserva entrada inicial, fila, sequência, PRNG, recursos, efeitos, conjurações, recargas, resíduos e métricas. Quantidades reservadas, resíduos e totais BigInt usam strings decimais canônicas. A retomada valida versões, referências e eventos, restaura cópias independentes e recompõe os atributos efetivos com o catálogo injetado. As reservas de consumíveis ficam preservadas até a etapa em que o motor implementar seu uso. Regras e conteúdo seguem a versão registrada na entrada inicial.

Em 28/11/2026, `pnpm run typecheck`, `pnpm run lint`, `pnpm run build` e `pnpm run test` passaram com Node.js 26.13.1 e pnpm 11.25.0. Os 150 testes incluem 15 em `test/checkpoint.test.ts` e casos de retomada de habilidades em `test/skills.test.ts`. As verificações cobrem corte exato, empate simultâneo, trace por segmento, ordem de barreiras e ticks, resíduos, recarga de gatilhos, limites de eventos e versões incompatíveis. Nos pacotes compilados, os quatro cenários da M1.08 nas duas combinações de versões reproduziram resultados, métricas e traces para as sementes `checkpoint-m1.09-0` a `checkpoint-m1.09-31`, totalizando 256 combates e 3.426 restaurações JSON. A próxima tarefa é a M1.10.

### M1.10 — Regressão, calibração inicial e entrega do marco

- [x] Executar regressões matemáticas, de determinismo, limites, imutabilidade, simetria e retomada. Registrar resultados, seeds, regras/versões e comandos; separar bugs de hipóteses de balanceamento.
- [x] Executar Monte Carlo nas fixtures e builds de referência/extremas; investigar VIT dominante, AGI pouco eficiente, desigualdade de nível, sustain e empates. Não afirmar balanceamento global a partir de duelos ou de três classes.
- [x] Consolidar casos de regressão e identificar bloqueios do Vertical Slice. Documentar performance e necessidade (ou não) de paralelismo.

**Aceite M1:** typecheck/build/test/lint pertinentes aprovados; CLI executável; combate determinístico e retomável; pelo menos um caso de cada família de efeito implementada validado; resultados experimentais reproduzíveis e pendências explicitadas. Ainda não há jogo persistente nem catálogo final. **Dep.:** M1.08, M1.09.

#### Regressão funcional

Em 28/11/2026, `pnpm run typecheck`, `pnpm run lint` e `pnpm run test` passaram com Node.js 26.13.1 e pnpm 11.25.0. O comando de testes rodou o build e passou em **164 testes**. A suíte separa fórmulas e limites numéricos (`test/attributes.test.ts`, `test/combat-math.test.ts`), PRNG e tempo virtual (`test/random.test.ts`, `test/timeline.test.ts`), imutabilidade e simetria (`test/basic-combat.test.ts`, `test/skills.test.ts`) e retomada (`test/checkpoint.test.ts`). Há regressões para dano, cura, barreira, modificador, controle, periódicos, dissipação, interrupção e gatilhos. `test/simulator.test.ts` valida orçamento e equipagem das fixtures, isolamento da cura e classificação de empates. `test/workspace.test.ts` executa o CLI compilado. A regressão cobre as duas combinações de versões das M1.06 e M1.07. Os coeficientes do motor continuam experimentais.

Nos pacotes compilados, as oito variantes reproduziram recursos, métricas e trace ao trocar ataque e defesa. As sementes `m1.10-regression-0` a `m1.10-regression-3` deram 32 combates e 727 restaurações JSON com resultados idênticos aos da execução contínua.

#### Monte Carlo

Foram 5.000 execuções por cenário com a semente base `m1.10-main` e 5.000 com `m1.10-validation`. As duas amostras somaram **120.000 combates concluídos e zero falhas técnicas**. O CLI usou `simulator-combat-seed-v1`, motor `0.1.0-experimental.4`, conteúdo `0.1.0-experimental.2` e schema 1. A referência alternou entre ataque e defesa no duelo e no PvP.

Uma repetição das 60.000 execuções da amostra principal reproduziu todos os campos determinísticos dos 12 relatórios.

Os quatro cenários da M1.08 mantêm as fixtures originais. As oito variantes em `apps/simulator/src/calibration.ts` calculam os atributos com as fórmulas do motor e usam armas de treino sem bônus extras de equipamento. Os duelos do nível 30 concentram os 58 pontos livres no atributo indicado e equipam apenas a arma. Os trios de referência dividem os pontos livres entre VIT e FOR, INT ou ESP conforme a classe e mantêm o mesmo conjunto de habilidades de rank 1 nos níveis 20, 25 e 30. Os trios de sustentação investem todos os pontos livres em ESP no nível 30. Seus Clérigos equipam Heal, Renewal e Cleanse. O cenário de controle retira Heal e Renewal dos dois lados. O prazo experimental dessas variantes é de 180 s.

V/D/EP/EM representa vitórias da referência, derrotas, empates por prazo e empates por eliminação mútua. A pontuação vale 1 por vitória e 0,5 por empate. O intervalo conservador de 95% usa Hoeffding por cenário.

| Cenário | V/D/EP/EM principal | Pontuação principal % [IC 95%] | p50 / p95 principal (s) | V/D/EP/EM validação |
| --- | ---: | ---: | ---: | ---: |
| `diagnostic-duel` | 4054 / 946 / 0 / 0 | 81,08 [79,16–83,00] | 15,61 / 17,34 | 4001 / 999 / 0 / 0 |
| `pve-solo` | 5000 / 0 / 0 / 0 | 100,00 [98,08–100,00] | 7,57 / 9,57 | 5000 / 0 / 0 / 0 |
| `pve-trio` | 5000 / 0 / 0 / 0 | 100,00 [98,08–100,00] | 5,20 / 6,78 | 5000 / 0 / 0 / 0 |
| `pvp-trio` | 2361 / 2406 / 0 / 233 | 49,55 [47,63–51,47] | 49,12 / 69,56 | 2416 / 2324 / 0 / 260 |
| `warrior-vitality-vs-strength` | 4040 / 340 / 0 / 620 | 87,00 [85,08–88,92] | 15,03 / 16,53 | 4049 / 359 / 0 / 592 |
| `warrior-agility-vs-strength` | 197 / 4803 / 0 / 0 | 3,94 [2,02–5,86] | 9,02 / 11,68 | 193 / 4807 / 0 / 0 |
| `mage-vitality-vs-intelligence` | 4218 / 104 / 0 / 678 | 91,14 [89,22–93,06] | 8,09 / 10,12 | 4259 / 122 / 0 / 619 |
| `pvp-reference-mirror` | 2077 / 2098 / 825 / 0 | 49,79 [47,87–51,71] | 63,33 / 180,00 | 2144 / 2041 / 815 / 0 |
| `pvp-level-gap-5` | 4949 / 36 / 15 / 0 | 99,13 [97,21–100,00] | 20,18 / 58,53 | 4945 / 43 / 12 / 0 |
| `pvp-level-gap-10` | 5000 / 0 / 0 / 0 | 100,00 [98,08–100,00] | 18,07 / 21,08 | 5000 / 0 / 0 / 0 |
| `pvp-sustain-mirror` | 1465 / 1418 / 2117 / 0 | 50,47 [48,55–52,39] | 30,28 / 180,00 | 1394 / 1379 / 2227 / 0 |
| `pvp-sustain-no-healing` | 2347 / 2305 / 0 / 348 | 50,42 [48,50–52,34] | 46,22 / 78,97 | 2280 / 2369 / 0 / 351 |

- A build VIT venceu 80,80% no duelo físico e 84,36% no mágico, com direções semelhantes na validação. O Guerreiro ganhou HP e defesa física. Os Magos tinham a mesma defesa mágica, e o lado VIT iniciou com 1.240 HP contra 544. Esses resultados justificam testar alocações mistas e outros níveis.
- O Guerreiro AGI ganhou velocidade e evasão. A referência fez 68,63 DPS contra 106,83 de FOR e venceu 3,94% na amostra principal e 3,86% na validação. A eficiência de AGI com habilidades e outros perfis de classe permanece em aberto.
- Os trios de nível 30 venceram 98,98% contra nível 25 e todos os encontros amostrados contra nível 20. Os trios de nível 30 espelhados pontuaram perto de 50%. A discrepância deve informar testes futuros de elegibilidade e poder de combate.
- No nível 30 espelhado de referência, o prazo gerou 16,50% de empates na amostra principal. Na build de sustentação com cura, o prazo gerou 42,34% e 44,54% nas duas amostras, com 43,53 HPS efetivos na referência principal. Retirar as duas curas levou a zero empates por prazo, com 6,96% e 7,02% de eliminações mútuas. O p95 caiu de 180 s para 78,97 s, embora o p50 tenha subido de 30,28 s para 46,22 s. A troca de habilidades também altera as ações executadas quando há um slot livre.
- As fixtures PvE venceram todas as amostras contra o Lobo. O Lobo ficou sob controle por 34,23% do tempo no trio PvE principal. Em PvP, a maior fração média de controle por equipe foi 6,42% no trio de nível 20. A distribuição de inimigos ainda precisa crescer para avaliar produtividade e sustentação da atividade.

Os achados acima são hipóteses de balanceamento para os confrontos medidos. A regressão funcional e as amostras executadas passaram com o motor e o conteúdo existentes. A base experimental cobre três classes, um inimigo PvE, armas fixas, poucos níveis e um conjunto reduzido de habilidades.

```sh
pnpm run build
out="$(mktemp -d)"
for sample in main validation; do
  for scenario in diagnostic-duel pve-solo pve-trio pvp-trio \
    warrior-vitality-vs-strength warrior-agility-vs-strength mage-vitality-vs-intelligence \
    pvp-reference-mirror pvp-level-gap-5 pvp-level-gap-10 pvp-sustain-mirror pvp-sustain-no-healing; do
    node apps/simulator/dist/cli.js --scenario "$scenario" --seed "m1.10-$sample" --runs 5000 \
      --engine-version 0.1.0-experimental.4 --content-version 0.1.0-experimental.2 \
      --schema-version 1 --benchmark > "$out/$sample-$scenario.json" || exit 1
  done
done
printf '%s\n' "$out"
```

Nos 60.000 combates da amostra principal, a soma dos tempos de simulação e agregação foi de 7,74 s em macOS arm64, com o trace desligado. Cada cenário rodou em processo próprio. O throughput foi de 2.306 execuções/s no espelho de sustentação a 38.924 execuções/s no duelo de Magos. O maior pico de RSS foi de 129 MiB no espelho de referência de nível 30. O volume medido cabe na execução serial. A matriz completa de composições e as simulações de atividades longas pedem nova medição quando estiverem disponíveis.

#### Reequilíbrio experimental de VIT e cura

O conteúdo `0.1.0-experimental.3` usa o motor `0.1.0-experimental.4` e schema 1. É o padrão do simulador. A combinação histórica com conteúdo `0.1.0-experimental.2` continua disponível e reproduziu integralmente os 24 relatórios da M1.10, com os campos de benchmark excluídos da comparação. Os checkpoints são retomados com a mesma versão de conteúdo registrada na entrada.

- O HP máximo dos personagens segue `172 + 3 × VIT`, antes `100 + 12 × VIT`. A âncora preserva 196 HP com VIT 8. O Guerreiro de nível 1 passa de 244 para 208 HP. A defesa física continua derivada de VIT com o coeficiente anterior. As fixtures PvE recalculam o HP máximo e conservam a proporção inicial de vida, arredondada para o inteiro mais próximo.
- Heal e Renewal usam 20% do coeficiente anterior de poder de cura em todos os ranks. A parcela fixa é ajustada com referência a 34 de poder de cura do Clérigo de nível 1. No rank 1, Heal usa `31 + 0,20 × poder de cura`. Cada tick de Renewal usa `9 + 0,05 × poder de cura`. Os custos passam a 7 mais 39% do MP máximo para Heal e 7 mais 22% para Renewal. As recargas e a conjuração seguem o catálogo anterior.

Os 12 cenários da M1.10 rodaram na versão nova com 5.000 execuções por cenário em cada semente, `m1.10-main` e `m1.10-validation`. Os **120.000 combates** terminaram sem falhas técnicas.

| Cenário ou indicador | Conteúdo .2, principal / validação | Conteúdo .3, principal / validação |
| --- | ---: | ---: |
| Pontuação do Guerreiro VIT contra FOR | 87,00% / 86,90% | 49,94% / 50,17% |
| Pontuação do Mago VIT contra INT | 91,14% / 91,37% | 49,79% / 50,02% |
| Empates por prazo no espelho de referência, nível 30 | 16,50% / 16,30% | 0% / 0% |
| Empates por prazo no espelho de sustentação, nível 30 | 42,34% / 44,54% | 0% / 0% |
| p50 / p95 do espelho de referência, amostra principal | 63,33 s / 180 s | 22,96 s / 91,60 s |
| p50 / p95 do espelho de sustentação, amostra principal | 30,28 s / 180 s | 18,16 s / 46,88 s |

Nas 12 comparações de VIT pura ou mista contra a alocação ofensiva pura, nos níveis 20, 30 e 50, a pontuação média caiu de 85,13% para 50,07%. Os duelos básicos da M1.10 terminam mais cedo com a nova curva. No nível 30, a eliminação mútua chegou a cerca de 49% no duelo físico e 79% no mágico. Em um controle que alternou qual duelista recebia 300 BPS extras de velocidade, a pontuação média ficou em 50% e as eliminações mútuas zeraram.

Nos testes adicionais, os mesmos trios espelhados foram recalculados no nível 50 com todas as habilidades equipadas no rank 1 ou no rank 5, com 5.000 execuções por cenário em cada semente. Os empates por prazo da configuração final ficaram entre 0% e 0,42%. O p50 do espelho de referência de nível 50 no rank 5 chegou a 136,89 s, acima da faixa experimental de 30–90 s. No controle assimétrico, o trio de sustentação de nível 30 e rank 1 com cura venceu 63,26% e 64,18% contra o mesmo trio sem Heal e Renewal.

O PvE solo e o trio venceram todos os encontros contra o Lobo e conservaram seus p50 e p95. A mana gasta pelo trio PvE subiu de cerca de 42 para 81 por encontro. O espelho PvP de nível 1 continuou com zero empates por prazo e passou de 4,66–5,20% para 10,02–10,86% de eliminações mútuas. Esses efeitos e o consumo de mana entre encontros ainda precisam ser avaliados em sequências de PvE e composições variadas.

Use o comando da M1.10 com `--content-version 0.1.0-experimental.3` para reproduzir os 12 cenários. Typecheck, lint, build e 171 testes passaram na versão final. Os testes registram os coeficientes, a seleção pelo CLI, a vida inicial das fixtures e a retomada com o catálogo original.

#### Pendências do Vertical Slice

| Entrega | Dependência para concluir |
| --- | --- |
| M2.04 | D-286 aprovada. Versões, checkpoint, cursor, reservas e liquidação idempotente verificados na M2.04. |
| M2.05 | D-287 aprovada. Localidade, recuperação, consumíveis entre encontros, curva de XP e recompensas verificados na M2.05. Uso de consumíveis dentro do combate segue para a M3. |
| Porta M2 | Verificada em 28/11/2026: equivalência de 12 h contínuas e segmentadas com progressão (M2.04 e M2.05), retomada após falha ou versão ausente (M2.04), relatório offline e fluxo completo pela interface com dados reais (M2.06 a M2.08). |

## 4. Marco 2 — Vertical Slice

Referências: seções 2, 9, 10, 11, 14C, 14D, 14E, 14F. Introduzir componentes gradualmente e apenas o necessário para uma localidade jogável.

| ID / estado | Entrega | Dependências / critérios de aceite |
| --- | --- | --- |
| M2.01 [x] | NestJS/Fastify, Drizzle, PostgreSQL e migrations iniciais; configuração local reproduzível | M1; API de saúde e banco testável; nenhum Redis obrigatório |
| M2.02 [x] | Autenticação e contas; personagens, atributos e builds mínimas | M2.01; e-mail/senha, credenciais protegidas, autorização, exclusão lógica; constraints de slots/classes |
| M2.03 [x] | Inventário compartilhado, equipamentos, carteira e movimentos | M2.02; propriedade, exclusividade, saldo não negativo e atomicidade |
| M2.04 [x] | Atividades, participantes, reservas, checkpoint e liquidação | M2.03 + M1.09; simular 12h, persistir XP/ouro/loot uma vez; retomada após falha |
| M2.05 [x] | PvE solo numa localidade, recuperação, encontros e progressão | M2.04; HP/MP persistentes; XP/nível intermediário afeta apenas tempo posterior; consumíveis reservados |
| M2.06 [x] | Contratos públicos Zod, Vue/Vite/Tailwind/Pinia, início/equipe/inventário | M2.02–05; mobile e desktop; sem import de engine/content privado |
| M2.07 [x] | Cena Phaser mínima, replay/visualização, relatório offline | M2.05–06; animação não altera resultado; modo simplificado e aba oculta; teste de escala de sprites |
| M2.08 [x] | Fluxo completo e testes de integração | M2.01–07; login → personagem → atividade → retorno → recompensa → equipar → reiniciar |
| M2.09 [x] | Expedições solo contínuas e presença por conta | D-288. Limite de 12h por ausência, encerramento por morte ou falta de poções e compatibilidade com o executor anterior |

**Regras críticas:** a atividade é limitada por timestamps de servidor e cursor persistido; processar em lotes fora de transações longas e revalidar revisão e recursos antes do commit. Expiração não equivale a liquidação. Alterações relevantes encerram a atividade após reconciliação. Em trio, toda a atividade compartilhada é afetada. Separar reservas e recursos livres para não depender da ordem de processamento. Não duplicar bônus ou recompensas em retries, acessos simultâneos ou falha após commit.

**Porta M2:** primeiro ciclo jogável com dados reais, relatório offline e testes de concorrência/retomada; equivalência de 12h integrais e segmentadas sob as mesmas condições. REST/polling moderado antes de WebSocket. Validar versão antiga ainda necessária a atividade expirada e não liquidada.

### M2.01 — Bootstrap do Vertical Slice

`apps/api` inicia NestJS com Fastify e consulta PostgreSQL por Drizzle em `GET /health`. A rota retorna `200` quando a consulta funciona e `503` quando falha. O Compose local usa somente PostgreSQL 18.7. A migration `0000_bootstrap` cria o schema `game`. O comando `db:migrate` registra migrations aplicadas e serializa execuções concorrentes com um lock por banco. As tabelas de contas e personagens entram na M2.02. A configuração e os comandos locais estão no README.

**Verificação em 28/11/2026.** Com Node.js 26.13.1 e pnpm 11.25.0, passaram a instalação limpa com `pnpm install --frozen-lockfile`, `pnpm run typecheck`, `pnpm run lint`, `pnpm run build` e os 188 testes de `pnpm run test`. `pnpm --filter @medieval-rpg/api db:check` validou o histórico. Em PostgreSQL 18.7 iniciado pelo Compose, `db:migrate` funcionou no banco local e `pnpm --filter @medieval-rpg/api test:db` verificou migrations concorrentes em banco vazio, reaplicação sem duplicidade, suporte nativo a UUID v7 e saúde da API. Por HTTP, a API compilada respondeu `200 → 503 → 200` ao parar e reativar o PostgreSQL durante a mesma execução. Os três testes de `node --test harness/harness.test.mjs` também passaram.

### M2.02 — Autenticação, contas e personagens

A migration `0001_accounts_characters` cria contas, sessões, personagens e builds com UUID v7. Cadastro e login validam os dados na API. O e-mail é normalizado e as senhas de 15 a 128 caracteres Unicode são armazenadas com Argon2id e salt individual. O login emite um token Bearer opaco de 24 horas. PostgreSQL armazena seu hash SHA-256 e registra a revogação no logout. O limite de tentativas de cadastro e login é local por rota e IP. [Parâmetros de Argon2id](https://www.rfc-editor.org/rfc/rfc9106.html#section-7.4)

O servidor determina a conta pela sessão em todas as operações de personagens. Índices únicos parciais impedem slot ou classe repetidos entre personagens ativos da mesma conta. A exclusão lógica libera os dois e preserva o histórico. Cada personagem recebe uma build PvE e uma PvP na transação de criação. Os perfis de ataque básico de Guerreiro, Mago e Clérigo usam o catálogo experimental `0.1.0-experimental.3`. O motor calcula os atributos derivados. A alocação grava os totais dos cinco atributos sob lock de linha e o banco verifica o orçamento a partir do nível. A API serializa XP como string decimal.

**Verificação em 28/11/2026.** Passaram a instalação limpa pelo lockfile, `pnpm run typecheck`, `pnpm run lint`, o build executado por `pnpm run test`, 191 testes do workspace, `db:check` e os três testes da harness. Com PostgreSQL 18.7, os quatro testes de `pnpm --filter @medieval-rpg/api test:db` cobriram migrations, cadastro concorrente, autenticação, isolamento entre contas, expiração e revogação, exclusão lógica, integridade de slots e classes, XP acima da precisão de `number` e concorrência na alocação. A atualização sequencial da M2.01 para a M2.02 registrou duas migrations. A API compilada completou por HTTP cadastro, login, criação de personagem e logout no banco atualizado.

### M2.03 — Inventário, equipamentos e carteira

A migration `0002_inventory_equipment_economy` separa pilhas, instâncias e carteira por conta. Chaves estrangeiras compostas impedem equipar bens de outra conta. Restrições impedem múltiplos itens no mesmo slot, o uso simultâneo da mesma instância e saldos ou estoques negativos. `GET /inventory` lê um snapshot consistente da conta autenticada e serializa ouro e quantidades como strings decimais. Contas preexistentes começam com saldo zero e inventário vazio.

As rotas de equipar e desequipar exigem uma chave idempotente vinculada ao pedido. O servidor verifica slot, classe e nível. Uma mudança efetiva atualiza as revisões das duas builds e registra os movimentos na mesma transação. A exclusão lógica libera os equipamentos para a conta e registra a devolução. A operação interna `applyAssetChanges` agrega ouro, pilhas, concessões de instâncias e lançamentos sob um lock por conta, com uma chave estável por operação de origem. A M2.04 deve obter o lock da conta antes de bloquear personagens ou bens e integrar a liquidação à mesma transação. Mutações que afetam atividades exigirão reconciliação e encerramento antes de aplicar a mudança.

**Recorte experimental.** O catálogo versionado do Vertical Slice usa os nomes de slots sugeridos na seção 11.2, as três armas básicas de referência, botas de treino para validar nível e uma pilha de material de treino. A definição final dos slots, requisitos e regras de duas mãos segue pendente. As builds mantêm o ataque básico de referência quando o slot principal está livre. Os ganhos jogáveis dependem das atividades e recompensas das próximas tarefas.

**Verificação em 28/11/2026.** Passaram `pnpm run typecheck`, `pnpm run lint`, o build executado por `pnpm run test`, 191 testes do workspace, `db:check` e os três testes da harness. Em PostgreSQL 18.7, os sete testes de `pnpm --filter @medieval-rpg/api test:db` verificaram migrations concorrentes, isolamento, precisão de BigInt, integridade das referências, disputa pela mesma instância, substituição, exclusão, saldos e estoques não negativos, rollback parcial e repetição idempotente. A atualização de um banco com as duas migrations anteriores preservou conta, sessão, personagem e builds, e a API compilada retornou inventário inicial vazio.

### M2.04 — Atividades, reservas e liquidação

A migration `0003_activity_settlements` registra cada atividade, seu participante, as reservas, os recursos do personagem e as liquidações. Um personagem só pode ocupar uma atividade produtiva. O início exige uma chave idempotente e registra semente do servidor, versões, checkpoint, cursor e prazo fixo de 12 horas. A expiração limita a simulação e o participante só é liberado após a liquidação. Um início explícito após o fechamento abre outro período.

`ActivitiesService` simula até 15 minutos virtuais por lote fora da transação de escrita. Ao liquidar, revalida revisão, cursor, participante e reservas sob o lock da conta. XP, HP, MP, ouro, itens, consumos, checkpoint e cursor são gravados na mesma transação. Reservar retira os itens do estoque livre. No encerramento só o saldo reservado restante volta ao estoque. Falhas deixam o último lote confirmado disponível para retomada.

**D-286.** A expiração e as mudanças efetivas de equipamento ou atributos cortam um encontro ainda aberto sem recompensa, preservando HP, MP e consumos anteriores ao corte. A exclusão lógica também reconcilia e encerra a atividade antes de liberar o personagem. O adaptador de combate usa o corte exclusivo da M1.09. O executor de integração usa o Game Engine com regras experimentais. A M2.05 conecta a primeira localidade e define recuperação, curva de XP, recompensas jogáveis e gatilhos de consumíveis. O suporte a trios segue na M3.03.

**Verificação em 28/11/2026.** Passaram `pnpm run typecheck`, `pnpm run lint`, o build executado por `pnpm run test`, 192 testes do workspace, `db:check` e três testes da harness. Os 11 testes de integração passaram em PostgreSQL 18.7. Eles compararam 12 horas contínuas com a reconciliação segmentada e concorrente para a mesma semente, verificaram renovação, encerramento no corte, preservação de recursos, disputa por reservas, rollback e retomada após falha ou ausência de versão.

### M2.05 — PvE solo em Campos Verdes

`advancePveActivity` e `startPveActivity`, no Game Engine, executam o ciclo da atividade a partir de um checkpoint JSON de schema 1 com fases `ready`, `searching`, `recovering`, `fighting` e `ended`. O motor sorteia o monstro por peso, avança o combate pelo corte exclusivo da M1.09, concede XP, ouro e drops e aplica o nível novo somente aos encontros seguintes. Antes de cada encontro, decide entre recuperação após derrota, poção e descanso. A recuperação interpola HP e MP pelo tempo decorrido, o que preserva a equivalência entre lotes. O PRNG da atividade (`pve-activity`, localidade) fica no checkpoint, e cada combate usa a semente `<semente>:<índice>`. A curva `50·L²` resolve o nível por busca binária sobre o XP acumulado em BigInt.

O conteúdo `0.1.0-experimental.4` acrescenta o Javali ao catálogo `0.1.0-experimental.3`. As regras `pve-activity-0.1.0-experimental.1` e a localidade `green-fields` seguem D-287. O inventário `inventory-0.1.0-experimental.2` acrescenta pele, presa e poção e dá atributos às botas de treino. As instâncias da versão 1 continuam válidas e sem atributos. A API aplica os modificadores de todo o equipamento aos atributos exibidos e ao combate, e passa a exibir HP e MP persistidos.

O executor `pve-solo:green-fields:pve-activity-0.1.0-experimental.1` declara localidade, nível mínimo e itens reserváveis. A liquidação grava o nível com `greatest`, registra totais de vitórias, derrotas, empates e interrupções no resumo e fixa `stop_ms` quando três falhas encerram a atividade antes do prazo. Rotas: `POST /activities` com `Idempotency-Key`, `GET /activities`, `GET /activities/:id`, que reconcilia, e `POST /activities/:id/stop`.

**Calibração observada.** Em 12 horas desde o nível 1, com duas sementes, Guerreiro e Mago chegaram ao nível 13, com 2.870 a 3.282 vitórias, cerca de 7.000 a 8.000 de ouro e 121 a 144 poções obtidas. O Clérigo, sem habilidades, chegou ao nível 9, com 942 a 961 vitórias e 3 a 11 derrotas. O ritmo supera a estimativa da proposta (nível 10 em 8–10 horas) porque o descanso fica raro com o nível. A oferta de poções excede o uso entre encontros, e o ouro ainda não tem destino. Avaliar esses pontos com habilidades na M3.02 e com a economia da M4, sem alterar D-287 sem nova aprovação. Uma execução de 12 horas levou de 0,14 a 0,6 s em Node.js 26.

**Verificação em 28/11/2026.** Passaram `pnpm run typecheck`, `pnpm run lint`, o build executado por `pnpm run test`, 203 testes do workspace e `db:check`. `test/pve-activity.test.ts` cobre curva, determinismo, imutabilidade, equivalência de 12 horas com cortes de 15 minutos e irregulares, corte D-286 em combate e em descanso, poção, derrotas consecutivas, subida de nível, equipamento e rejeições. Em PostgreSQL 18.7, os 15 testes de `test:db` incluem `apps/api/test/pve-activity.integration.ts`. Eles conferiram por HTTP 12 horas reconciliadas em cortes intermediários contra a execução contínua do mesmo executor, com nível, XP, HP, MP, ouro, loot, poções e totais. Também verificaram validações, parada manual, botas das duas versões e encerramento por três derrotas com liberação do personagem e devolução da reserva.

### M2.06 — Contratos públicos e interface

`packages/contracts` reúne os schemas Zod públicos de autenticação, personagens, equipamentos, inventário, atividades, localidades, relatório e replay. A API valida as entradas com esses schemas e a interface valida cada resposta. `contracts.integration.ts` e `vertical-slice-flow.integration.ts` conferem as respostas reais. `GET /inventory` informa `slot`, `classes`, `minimumLevel` e `modifiers` de cada instância, para a interface filtrar e comparar itens sem importar o catálogo.

`apps/web` usa Vue, Vite, Tailwind CSS, Pinia e Vue Router e consome apenas os contratos. Expedições mostra o estado das atividades, permite iniciar ou reiniciar por personagem com escolha de localidade e reserva de poções e oferece renovação coletiva com resultado individual (D-215 e D-216). Cada expedição em andamento ou encerrada abre uma tela de detalhe, que usa o mesmo formulário e exibe combate, resultado confirmado e parada com confirmação. Em Equipe, a ficha abre em Atributos e oferece as abas Equipamento e Habilidades. Trocar equipamento ou aplicar pontos avisa que a atividade será encerrada (D-286). O conteúdo do Início fica para uma etapa futura. Inventário tem sua própria tela em grade com comparação de modificadores.

Abaixo de 48rem a navegação fica na base e os diálogos abrem como bottom sheet. A partir de 48rem a navegação é lateral e o modal de expedição fica centralizado. A partir de 80rem a coluna de 13rem à direita resume nome, classe e nível da equipe. Em larguras menores, o atalho para expandir a equipe aparece no cabeçalho. `AdaptiveDialog` usa `<dialog>` nativo e exibe a equipe expandida num painel à direita a partir de 48rem. A largura mínima é de 320 px.

**Recorte experimental.** Os tokens seguem a paleta de referência da seção 14C.3, com tons auxiliares para contraste AA. Os títulos usam Grenze Gotisch e os textos Alegreya Sans. Molduras com cantos em degraus de pixel e ícones próprios em grade 12×12 são propostas visuais, não assets definitivos. O token da sessão fica no `localStorage`. A interface sincroniza a cada 60 s com a página visível. `apps/web` fixa TypeScript 6.0.3 porque `vue-tsc` depende da API JavaScript ausente no TypeScript 7.

**Verificação em 28/11/2026.** Ver M2.08.

**Verificação da atualização em 29/11/2026.** Passaram 95 testes com API simulada. Foram revisadas as capturas do Início, do painel da equipe, da preparação e do reinício em 320, 390, 768, 1280 e 1440 px. Os testes também cobrem reserva de poções, nova tentativa após falha e foco ao fechar os diálogos. Os dois fluxos com API e PostgreSQL de testes confirmaram o início e o reinício pelo Início em 320 e 1280 px.

**Navegação de Expedições em 30/11/2026.** Passaram typecheck, lint, build web, 233 testes do workspace, os 105 testes de Playwright com API simulada e os quatro fluxos com API e PostgreSQL de testes. A cobertura inclui Início vazio, ficha com Atributos selecionados, lista e detalhe de expedições em andamento e encerradas, e retorno do replay. As capturas foram revisadas em 320, 390, 768, 1280 e 1440 px.

### M2.07 — Replay, cena Phaser e relatório offline

`advancePveActivity` devolve em `lastEncounter` a entrada do último encontro iniciado e concluído no lote. A liquidação grava esse registro no resumo, e `GET /activities/:id/replay` reproduz o encontro no servidor com trace, confere duração e desfecho e devolve só combatentes e eventos públicos. A semente derivada não sai do servidor. A interface não recalcula resultados: `frameAt` aplica os eventos confirmados, e o estado final independe de velocidade, pausa ou salto.

A primeira cena do replay usava resolução lógica de 256×144 e sprites provisórios desenhados em código. O detalhe da expedição abre automaticamente um campo de 512×288 em perspectiva superior oblíqua. A clareira e os cinco sprites em `apps/web/src/assets/combat` são arte original gerada para Campos Verdes. A mesma cena apresenta o replay com controles de reprodução. O modo simplificado usa texto e respeita a preferência de movimento reduzido na primeira visita.

`GET /activities/:id/scene` projeta o checkpoint e as reservas até o relógio do servidor. Durante o encontro retorna a linha do tempo pública até esse corte. Entre encontros informa busca ou recuperação. A interface consulta enquanto a aba está visível e mantém um pequeno atraso de apresentação para animar os golpes confirmados. Não é necessário gravar o trace de cada encontro. As consultas normais de cena não liquidam o combate. Uma defasagem superior a dois minutos aciona a reconciliação existente em lotes antes da leitura. A cadência e o atraso visual são parâmetros experimentais.

`GET /activities/report` soma, por personagem, as liquidações gravadas após `since` (D-223). As liquidações passaram a registrar o horário pelo relógio do serviço, o mesmo do relatório. `GET /activities/latest` devolve a última atividade de cada personagem, para a interface manter o resultado encerrado após recarregar a página.

**Hipóteses experimentais.** O relatório só abre quando a última visualização neste navegador tem ao menos 10 minutos; intervalos menores ficam no painel da atividade. A marca de visualização é local ao navegador. Uma liquidação que confirme depois de um relatório já gerado, com horário anterior a ele, não volta a aparecer no relatório, embora as recompensas sejam entregues. O replay guarda um encontro por lote de 15 minutos.

**Verificação da cena contínua em 28/11/2026.** Passaram typecheck, lint, build, 211 testes do workspace, 22 testes de integração com PostgreSQL e os dois fluxos de navegador com API real. Os 80 casos de Playwright com API simulada cobrem as cinco larguras de referência. As capturas do campo foram revisadas em 320, 390, 768, 1280 e 1440 px. O fluxo com API real acompanha o primeiro encontro diretamente na aba Atividade.

**Aparência do equipamento em 29/11/2026.** Guerreiro, Mago e Clérigo têm sprites-base em pixel art. Espada de treino, Cajado de aprendiz, Maça de acólito e Botas de treino usam camadas posicionadas no mesmo quadro da prévia de equipamento e da cena Phaser. O registro do participante guarda os IDs e versões das definições equipadas ao iniciar a atividade, na mesma transação que grava o checkpoint. A cena e o replay recebem apenas esses dados públicos. Atividades anteriores à migração usam o inventário durante a cena ao vivo e o sprite-base no replay. O catálogo atual ainda não oferece escudos ou peças de armadura para os demais slots. A integração valida o registro durante a busca e o combate e a reprodução após uma troca de botas. O Playwright valida a mudança da prévia, a diferença no canvas do replay e os diálogos adaptativos. Passaram typecheck, lint, build, 211 testes do workspace, 22 de PostgreSQL, 80 de navegador e os dois fluxos com API real.

**Protótipo visual em 29/11/2026.** Campos Verdes usa quadros de corte, fogo e gelo com fonte editável em Aseprite e um esqueleto experimental do Mago com o runtime oficial do Spine para Phaser 4. O esqueleto reutiliza as imagens de corpo, cajado e botas. A linha do tempo visual usa o campo opcional `casts` para preparação e liberação e aplica vida conforme os eventos de dano e cura. A avaliação do Spine está habilitada em desenvolvimento e pode ser ativada em um build de teste com `VITE_SPINE_EVALUATION=1`. Para adoção na distribuição pública, permanece a confirmação da licença do Spine. Passaram typecheck, lint, 233 testes do workspace, 33 de PostgreSQL, 105 de Playwright em desenvolvimento e no build com Spine e quatro fluxos com API real no build padrão. As capturas do impacto foram revisadas nas cinco larguras de referência.

### M2.08 — Fluxo completo e testes de integração

`vertical-slice-flow.integration.ts` percorre pela API, com relógio controlado, cadastro, login, personagem, início com reserva, retorno após duas horas, relatório, replay, recompensa, equipamento obtido com encerramento da atividade e devolução das poções, e reinício. `e2e-flow/vertical-slice.spec.ts` percorre o mesmo ciclo pela interface em 320 e 1280 px, com a API compilada e PostgreSQL. `apps/api/test/e2e-server.mjs` só existe para esse teste: aplica as migrations, registra uma variante de Campos Verdes com botas garantidas e permite avançar o relógio.

**Verificação em 28/11/2026.** Passaram `pnpm run typecheck`, `pnpm run lint`, o build executado por `pnpm run test`, 207 testes do workspace e os três testes da harness. Em PostgreSQL 18.7 passaram os 18 testes de `test:db`. Os 70 testes de `pnpm --filter @medieval-rpg/web test:e2e` (14 cenários em 320, 390, 768, 1280 e 1440 px) usam a API simulada e verificam fluxos, ausência de rolagem horizontal, geometria dos diálogos, zoom inteiro do canvas, pausa com a aba oculta e o mesmo resultado no modo simplificado. As capturas foram revisadas. Os dois testes de `test:flow` passaram com a API real. O bundle principal não contém o motor, o conteúdo nem o Phaser.

### M2.09 — Expedições solo contínuas

D-288 aplica a novas expedições de Campos Verdes o limite de 12 horas por ausência. `/presence` recebe o token no primeiro frame e usa ping WebSocket a cada 30 s. Cada aba conta enquanto sua conexão estiver confirmada. Fechamento e logout encerram a presença correspondente, e perdas silenciosas expiram após 90 s sem confirmação. Antes de aceitar uma nova conexão, a transação por conta fixa qualquer corte offline já atingido. A sincronização reconcilia automaticamente até o corte e entrega o saldo.

A migração `0005_expedition_presence` guarda a presença em PostgreSQL e amplia os cursores de atividade e liquidação. Expedições anteriores mantêm o executor e o prazo original. O executor `pve-activity-0.1.0-experimental.2` encerra na primeira morte ou ao precisar de uma poção reservada que acabou. A interface apresenta o estado, o motivo do encerramento e a opção de reiniciar manualmente.

**Verificação em 29/11/2026.** Passaram typecheck, lint, build, `db:check`, 215 testes do workspace, 26 testes com PostgreSQL e três testes da harness. Passaram 85 testes do Playwright nas cinco larguras de referência e dois fluxos com API real. Os fluxos confirmaram a renovação de presença com a aba oculta. A integração confirmou mais de 12 horas conectadas, o retorno antes, exatamente no corte e depois dele, a liquidação concorrente e a compatibilidade com o executor anterior. As capturas da atividade e dos diálogos foram revisadas.

**Correções da revisão em 29/11/2026.** A expedição mantém o combate em aberto quando o prazo do encontro coincide com o corte exclusivo. O empate só é registrado ao avançar além desse instante. A parada no mesmo milissegundo gera interrupção com HP e MP preservados, inclusive após uma reconciliação aberta. Se a primeira tentativa do WebSocket falhar antes da confirmação, a tentativa bem-sucedida reconcilia e carrega o resumo depois de qualquer sincronização em curso. Os testes de regressão cobrem o replay no corte, a recuperação após falha inicial e o retorno exatamente no limite offline por WebSocket real com relógio controlado.

Passaram typecheck, lint, build, `db:check`, 215 testes do workspace, 28 testes com PostgreSQL, 90 testes do Playwright nas cinco larguras de referência e dois fluxos com API real. As capturas do resumo e do encerramento foram revisadas.

## 5. Marco 3 — Alpha fechada

| ID / estado | Entrega | Critério de aceite |
| --- | --- | --- |
| M3.01 [x] | Aprovar a seleção e a distribuição das 60 habilidades do MVP (D-289) | Seis classes, três caminhos cada; nenhuma alteração estrutural sem decisão registrada |
| M3.02 [x] | Habilidades completas de referência e especializações; pontos, respec, condições, builds PvE/PvP | Limites de pontos/ranks, requisitos e slots testados; sinergias reais |
| M3.03 [x] | Atividades em trio, renovação coletiva, posições e regras de derrota | Um ou três participantes, nunca dupla; alterações de build encerrando atividade relevante |
| M3.04 [ ] | Dungeon Normal e chefes; acesso, sequência de encontros, loot | Trio obrigatório; recompensas e recuperação consistentes em reinícios |
| M3.05 [ ] | Arena de treinamento e snapshots PvP | Trio/trio sem normalização/consumíveis; HP/MP iniciais completos; treino não gera Elo, XP ou recompensas |
| M3.06 [ ] | Interfaces de estratégia, equipamento, mapa e tutorial inicial | Fluxos principais validados com usuários em desktop/mobile |
| M3.07 [ ] | Simulações com seis classes e alpha convidada | Solo viável; matriz de 20 composições e relatório de builds/matchups; problemas críticos triados |

**Porta M3.** Validar qualitativamente diversão, progressão e variedade estratégica. D-289 aprova a seleção inicial e a distribuição de quatro ativas, três passivas e três supremas por classe.

### M3.01 — Seleção das 60 habilidades

**Aprovação em 29/11/2026.** D-289 confirma a seleção das 60 habilidades e os 12 adiamentos abaixo. A partir das 72 candidatas da [seção 8.6.2](medieval-rpg-projeto.md#862-catálogo-de-referência--72-candidatas-e-18-alternativas), ficam 10 por classe, com quatro ativas, três passivas e três supremas. Em cada classe, um caminho oferece duas ativas e os demais oferecem uma. Cada caminho conserva uma passiva e uma suprema. São 24 ativas, 18 passivas e 18 supremas no catálogo, para os seis slots de build já aprovados (3/2/1). Coeficientes, níveis mínimos e requisitos específicos de armas seguem para especificação e calibração.

| Classe / caminho | Ativas no MVP | Passiva no MVP | Suprema no MVP | Ativa a adiar e motivo |
| --- | --- | --- | --- | --- |
| Guerreiro / Defesa | Provocação | Pele de Ferro | Fortaleza Inabalável | **Golpe de Escudo.** A referência propõe exigir escudo, item ainda ausente do catálogo jogável. Provocação preserva a opção de redirecionar ataques no trio. |
| Guerreiro / Ofensiva | Golpe Brutal, Redemoinho | Fúria | Ira do Berserker | — |
| Guerreiro / Tática | Quebra de Guarda | Comandante | Investida Devastadora | **Grito de Guerra.** Priorizar a redução de defesa, que tem utilidade solo e favorece o dano físico do trio. |
| Arqueiro / Pontaria | Disparo Preciso, Flecha Perfurante | Atirador Experiente | Flecha da Ruína | — |
| Arqueiro / Velocidade | Disparo Duplo | Cadência | Rajada Implacável | **Chuva de Flechas.** Priorizar dano sustentado de alvo único nas ativas. Campo de Armadilhas já cobre dano em área. |
| Arqueiro / Armadilhas | Armadilha Enredante | Sobrevivente | Campo de Armadilhas | **Armadilha de Espinhos.** A suprema já oferece dano periódico. Enredante mantém uma opção de controle na rotação de ativas. |
| Mago / Fogo | Bola de Fogo | Combustão | Meteoro | **Explosão Flamejante.** Meteoro mantém a opção de dano em área no caminho. |
| Mago / Gelo | Lança de Gelo, Prisão Glacial | Armadura de Gelo | Nevasca | — |
| Mago / Arcano | Barreira Arcana | Fluxo Arcano | Sobrecarga Arcana | **Míssil Arcano.** Bola de Fogo e Lança de Gelo cobrem dano individual. A barreira dá ao Mago uma defesa ativa própria. |
| Ladino / Assassinato | Ataque Furtivo | Lâmina Mortal | Dança das Lâminas | **Execução.** Priorizar a opção de atingir a retaguarda para pressionar alvos protegidos. |
| Ladino / Venenos | Lâmina Envenenada, Toxina Debilitante | Toxicologia | Epidemia | — |
| Ladino / Evasão | Bomba de Fumaça | Instinto de Sobrevivência | Véu das Sombras | **Golpe Desorientador.** Bomba de Fumaça mantém a evasão como opção ativa de sobrevivência. |
| Clérigo / Cura | Cura | Fé Inabalável | Milagre Divino | **Regeneração.** Concentrar a cura ativa individual em Cura. O experimento abaixo testa esse recorte no trio de referência. |
| Clérigo / Dano sagrado | Julgamento Sagrado, Chama Divina | Convicção | Ira Celestial | — |
| Clérigo / Bênçãos | Dissipar | Harmonia | Consagração | **Bênção de Poder.** Consagração mantém o fortalecimento coletivo. Dissipar dá uma resposta ativa a efeitos negativos. |
| Paladino / Proteção | Escudo Sagrado | Aura Protetora | Bastião Sagrado | **Proteção Divina.** Escudo Sagrado oferece prevenção para um alvo e Bastião Sagrado amplia a proteção para o trio. |
| Paladino / Justiça | Golpe Justo, Martelo Divino | Cruzado | Julgamento Final | — |
| Paladino / Purificação | Purificar | Pureza | Redenção | **Luz Restauradora.** Manter a sustentação centrada em prevenção de dano e preservar a purificação ativa. |

#### Builds solo para validar o recorte

As combinações abaixo orientam os testes de elegibilidade. A M3.02 implementa os perfis experimentais de arco, adaga e maça de Paladino e valida as três ativas de cada classe com sua arma inicial.

| Classe | Arma de referência | Três ativas para o teste solo | O que verificar |
| --- | --- | --- | --- |
| Guerreiro | Espada de treino | Golpe Brutal, Redemoinho, Quebra de Guarda | Redemoinho funciona com um inimigo e as três ativas são elegíveis sem escudo. |
| Arqueiro | Arco | Disparo Preciso, Flecha Perfurante, Disparo Duplo | O mesmo arco atende aos três disparos. Testar Disparo Preciso contra evasão e Flecha Perfurante contra defesa elevada. |
| Mago | Cajado de aprendiz | Bola de Fogo, Lança de Gelo, Barreira Arcana | A barreira funciona no próprio Mago. Avaliar se o controle e a defesa compensam o custo de mana entre encontros. |
| Ladino | Adaga | Ataque Furtivo, Lâmina Envenenada, Bomba de Fumaça | Ataque Furtivo também tem alvo elegível contra um inimigo frontal isolado. Toxina Debilitante oferece uma troca contra inimigos que se curam. |
| Clérigo | Maça de acólito | Cura, Julgamento Sagrado, Chama Divina | Cura inclui o próprio Clérigo entre os alvos elegíveis. As duas ativas de dano precisam sustentar a progressão contra inimigos comuns. |
| Paladino | Maça de uma mão | Escudo Sagrado, Golpe Justo, Martelo Divino | A barreira pode proteger o próprio Paladino. As duas ativas de Justiça são elegíveis com a mesma arma. |

Na M3.02, validar o alvo de efeitos de grupo em solo e os três pares possíveis de passivas por classe. Especificar a redução de cura recebida junto à Toxina Debilitante. Na M3.07, medir vitórias, mortes, duração e produtividade ao longo de expedições solo com as seis classes. Nos trios, testar formações sem Guerreiro, Clérigo ou Paladino e respostas a controle, cura, evasão e barreiras.

#### Controle experimental de Regeneração

Executado com `createScenario('pvp-sustain-mirror', { contentVersion: '0.1.0-experimental.3' })` e `runExperiment` do simulador, motor `0.1.0-experimental.4` e schema 1. Trios de Guerreiro, Mago e Clérigo no nível 30, ranks 1, armas de treino, todos os pontos livres em ESP e prazo de 180 s. O controle filtra apenas `renewal` das ações do Clérigo nas equipes indicadas e mantém Cura, Dissipar e o resto da fixture. Foram 5.000 execuções por variante em cada semente (`m3.01-renewal-main` e `m3.01-renewal-validation`), alternando os lados e usando as mesmas sementes derivadas entre variantes. Os 30.000 combates terminaram sem falha técnica.

| Configuração | Vitórias / derrotas / empates (principal) | Vitórias / derrotas / empates (validação) | p50 / p95 de duração (s), principal e validação |
| --- | ---: | ---: | --- |
| Espelho com Cura e Regeneração | 2.304 / 2.344 / 352 | 2.361 / 2.289 / 350 | 18,16 / 46,88 nas duas sementes |
| Espelho com Cura | 2.230 / 2.321 / 449 | 2.256 / 2.257 / 487 | 18,99 / 46,96 nas duas sementes |
| Cura contra Cura e Regeneração | 3.280 / 1.720 / 0 | 3.353 / 1.647 / 0 | 18,16 / 39,18 e 18,16 / 37,25 |

Os empates foram por eliminação mútua. O espelho manteve p95 semelhante e retirar Regeneração de um lado deu a esse trio 65,60% e 67,06% de vitórias. O resultado sustenta adiar Regeneração nessa seleção inicial. Tirar uma ação da rotação afeta as janelas de ataque, os alvos e o consumo de mana, e este recorte usa apenas uma composição com parâmetros experimentais. A calibração das outras habilidades e da progressão solo permanece aberta.

**Verificação da seleção.** Uma checagem em Node.js comparou as tabelas com a seção 8.6.2 e confirmou os 18 caminhos, as 60 habilidades distintas, os 12 adiamentos e a presença de três ativas selecionadas para cada build solo proposta.

**Conclusão da M3.01.** A aprovação está registrada em D-289. A implementação versionada segue na M3.02.

### M3.02 — Catálogo executável e progressão de habilidades

**Primeiro incremento em 29/11/2026.** `mvp-skills-1` registra as 60 identidades aprovadas com IDs estáveis, classe, caminho e tipo. O conteúdo de combate `0.1.0-experimental.5`, com o motor `0.1.0-experimental.4` e schema 1, executa 12 habilidades de Guerreiro, Mago e Clérigo. Sete são reutilizadas das versões de calibração. Golpe Brutal, Quebra de Guarda, Lança de Gelo, Julgamento Sagrado e Chama Divina têm definições novas com cinco ranks. Neste incremento, o dano sagrado usa o tipo mágico e o nível mínimo, os custos e os coeficientes são experimentais. O cenário `pve-mvp-trio` seleciona esse conteúdo para calibração no simulador.

```sh
pnpm --filter @medieval-rpg/simulator start --scenario pve-mvp-trio --runs 1000 --seed m3.02-reference
```

**Verificação.** Os 60 nomes conferem com D-289 e a distribuição foi testada por classe e caminho. O cenário compilado executou 1.000 combates contra o Lobo sem falhas técnicas. O trace confirmou o uso das novas habilidades no trio, e `test/mvp-skills.test.ts` cobre conteúdo versionado, incompatibilidade de versões e repetição determinística. Passaram typecheck, lint, build, 218 testes do workspace e três da harness.

**Progressão e builds.** A migração `0006_character_skills` guarda os ranks por personagem e adiciona às builds um conjunto vazio de habilidades por padrão. O servidor calcula um ponto por nível confirmado desde o nível 2, com zero no nível 1 como hipótese da Alpha. Cada rank custa um ponto, do desbloqueio ao rank 5. As duas builds compartilham os ranks aprendidos e guardam separadamente habilidades, ordem das ações e condições. O servidor valida classe, nível, arma, habilidades aprendidas e os limites de slots.

| Rota autenticada | Operação |
| --- | --- |
| `GET /characters/:id/skills` | Consulta o saldo, o catálogo executável da classe e os ranks aprendidos. |
| `PUT /characters/:id/skills/:skillId` | Recebe `rank` alvo e cobra a diferença. Repetir um rank já atingido devolve o estado atual. |
| `PUT /characters/:id/builds/:mode` | Recebe `actions`, `passives` e `revision`. Cada ação tem `skillId` e uma condição. As passivas são IDs. Uma revisão antiga com conteúdo diferente gera conflito. |

O executor `pve-activity-0.1.0-experimental.3` usa o catálogo de combate `0.1.0-experimental.6` para novas expedições em Campos Verdes. Ele fixa a build PvE resolvida no checkpoint, com os ranks e a arma, para usar a mesma configuração no combate e no replay. Mudanças efetivas na build PvE ou nos ranks que ela equipa reconciliam e encerram a expedição antes de gravar a alteração. Edições exclusivas da build PvP seguem com a expedição em andamento. A configuração de PvP será usada na arena de treinamento da M3.05.

**Verificação.** Passaram typecheck, lint, build, `db:check`, 221 testes do workspace e 30 testes com PostgreSQL. `character-skills.integration.ts` cobre gasto concorrente, repetição de rank e build, propriedade, revisão, separação PvE/PvP e replay após mudança de rank. `test/pve-activity.test.ts` verifica o uso de uma habilidade e a equivalência entre avanço integral e segmentado após serializar seu checkpoint.

**Builds solo das seis classes.** O conteúdo `0.1.0-experimental.7`, no motor `0.1.0-experimental.5` e schema 1, executa 22 habilidades de classe. Acrescenta Redemoinho e as três ativas de referência de cada uma das classes Arqueiro, Ladino e Paladino. As seis classes podem ser recrutadas e as builds de referência usam três pontos no nível 4 com a arma inicial. As três classes acrescentadas usam o sprite provisório existente. O quarto executor de Campos Verdes (`pve-activity-0.1.0-experimental.4`) usa esse conteúdo nas novas expedições.

**Interações experimentais.** O Redemoinho aplica um impacto por inimigo vivo em ordem de formação. Ataque Furtivo prioriza a retaguarda com retorno à ordem normal se ela estiver vazia e respeita provocação. Disparo Preciso ignora uma fração da evasão, e Flecha Perfurante aplica penetração à defesa do alvo. Disparo Duplo sorteia dois impactos independentes no mesmo instante. O veneno acumula até duas camadas por origem e alvo, com ticks independentes. No limite, a camada mais próxima de expirar é substituída. Escudo Sagrado inclui o próprio Paladino entre os alvos elegíveis.

```sh
pnpm --filter @medieval-rpg/simulator start --scenario pve-solo-reference-archer --runs 1000 --seed m3.02-solo
```

Use o sufixo `warrior`, `archer`, `mage`, `rogue`, `cleric` ou `paladin` no simulador. Esses cenários isolam um encontro. A amostra de expedição usou `startPveActivity` e `advancePveActivity` com o mesmo conteúdo e personagem `reference-<classId>` no nível 4 com 700 XP, HP e MP cheios, três ativas de rank 1 e a arma inicial. Os pontos de atributos livres ficaram acumulados. A configuração ficou fixa durante 43.200.000 ms, sem modificadores de equipamento ou poções, com as sementes `m3.02-solo-primary` e `m3.02-solo-validation`. As 12 expedições chegaram ao corte sem morte.

| Classe | Nível final | Vitórias na amostra principal / validação |
| --- | ---: | ---: |
| Guerreiro | 11 | 1.932 / 1.939 |
| Arqueiro | 12 | 2.450 / 2.457 |
| Mago | 12 | 2.466 / 2.477 |
| Ladino | 12 | 2.492 / 2.500 |
| Clérigo | 10 | 1.214 / 1.202 |
| Paladino | 11 | 1.816 / 1.824 |

O Clérigo morreu no nível 5 nas duas sementes quando Cura era priorizada abaixo de 60% de HP. O limiar de 45% passou nessas condições e foi usado na build experimental. Nos controles que começaram no nível 1 só com ataques básicos, as duas expedições de Clérigo e uma de Paladino morreram no nível 4. A progressão inicial e as diferenças de produtividade continuam em calibração.

**Verificação.** Passaram typecheck, lint, build, `db:check`, 232 testes de workspace, 33 com PostgreSQL e três da harness. `test/solo-reference.test.ts` exercita as builds e a retomada com pilhas de veneno. A API testou recrutamento, aprendizado, expedição e replay de Arqueiro, Ladino e Paladino. Passaram 95 testes de Playwright com API simulada e os dois fluxos com API real em 320 e 1280 px. O recrutamento e a seleção do Paladino foram revisados nas capturas de 320, 390, 768, 1280 e 1440 px.

**Interface de habilidades.** A ficha mostra nome, ícone, descrição, requisitos e rank de cada habilidade executável da classe. O jogador pode gastar pontos e editar separadamente as configurações PvE e PvP, com ordem das ações e condições predefinidas. A interface usa as rotas autenticadas e avisa antes de alterações que encerram a expedição em andamento. O recrutamento mostra as seis classes em uma grade de duas colunas. Uma instalação local do Vertical Slice precisa da migração `0006_character_skills` e de reiniciar a API compilada para carregar as novas classes e rotas.

**Verificação da interface.** As 22 habilidades executáveis têm descrição e ícone. A suíte passou em 100 testes Playwright, com revisão das capturas de recrutamento e habilidades em 320, 390, 768, 1280 e 1440 px. O fluxo com a API real, em 320 e 1280 px, recrutou Arqueiro, Ladino e Paladino, aprendeu Disparo Preciso e verificou que a configuração persistiu após recarregar e encerrou a expedição PvE.

**Passivas e supremas em 30/11/2026.** O conteúdo `0.1.0-experimental.8` executa as 60 habilidades de D-289, com o motor `0.1.0-experimental.6` e schema 1. Fecha o catálogo com as 18 passivas, 18 supremas e as ativas Armadilha Enredante, Toxina Debilitante e Purificar. Cada habilidade tem cinco ranks. A interface exibe descrições e ícones e permite ordenar a suprema junto às ativas. O quinto executor de Campos Verdes (`pve-activity-0.1.0-experimental.5`) usa esse conjunto para novas expedições. Os executores anteriores continuam registrados para retomada e replay. A migração `0006_character_skills` atende ao novo conteúdo.

**Políticas experimentais.** As novas passivas podem ser aprendidas desde o nível 1 conforme o saldo de pontos. As supremas exigem nível 7, custam mana fixa mais 15% da mana máxima, com arredondamento para cima, e têm recarga entre 32 e 38 s. Efeitos coletivos incluem o conjurador em solo e os aliados vivos em trio. Auras passivas perdem efeito no nocaute da origem. Sobrevivente e Instinto de Sobrevivência reduzem o dano abaixo de 40% e 35% de HP, respectivamente. Combustão, Toxicologia e Convicção aumentam apenas dano da afinidade declarada na habilidade. Toxina Debilitante reduz a cura recebida entre 24% e 40%, conforme o rank, por 5 s e pode ser dissipada. As reduções são avaliadas nos lotes de impacto e os cálculos mantêm os resíduos fracionários no checkpoint. Níveis mínimos, magnitudes, custos, tempos e requisitos de arma seguem em calibração.

```sh
pnpm --filter @medieval-rpg/simulator start --scenario pve-mvp-build-mage-1 --runs 1000 --seed m3.02-build-primary
```

Os cenários `pve-mvp-build-<classe>-<1|2|3>` exercitam as três duplas de passivas e as três supremas de cada classe. Cada personagem começa no nível 7 com três ativas de referência, duas passivas e uma suprema, todas de rank 1. A tabela mostra vitórias em Campos Verdes em duas amostras de até 12 h, com `startPveActivity`, `advancePveActivity`, `experienceForLevel(7, curva)`, os snapshots dos cenários e as sementes `m3.02-build-primary` e `m3.02-build-validation`. Os recursos começam cheios, os pontos de atributos livres ficam acumulados, e o teste usa a arma inicial, sem modificadores de equipamento nem poções. A dupla de passivas e a suprema variam juntas.

| Classe | Build 1 | Build 2 | Build 3 |
| --- | ---: | ---: | ---: |
| Guerreiro | 1.835 / 1.805 | 1.218 / 1.216 | 1.311 / 1.306 |
| Arqueiro | 1.868 / 1.869 | 1.385 / 1.371 | 1.471 / 1.465 |
| Mago | 2.180 / 2.179 | 1.790 / 1.785 | 1.661 / 1.654 |
| Ladino | 1.759 / 1.743 | 1.352 / 1.348 | 1.333 / 1.329 |
| Clérigo | 1.576 / 1.558 | 1.730 / 85 | 1.128 / 1.125 |
| Paladino | 1.278 / 1.272 | 1.751 / 1.745 | 1.205 / 1.198 |

Em 35 das 36 expedições os personagens chegaram ao corte sem morrer. O Clérigo com Ira Celestial morreu no nível 7 após 85 vitórias na semente de validação. Colocar Cura acima de Ira Celestial na prioridade reproduziu o mesmo resultado nas duas sementes. Tirar Ira Celestial da rotação levou a 1.400 e 1.385 vitórias com o Clérigo vivo no nível 11. A próxima calibração da suprema em solo deve medir o consumo de mana e a disponibilidade de Cura.

**Verificação.** Passaram typecheck, lint, build, `db:check`, 262 testes do workspace, 34 com PostgreSQL e três da harness. O comando do simulador acima completou 1.000 combates sem falhas técnicas. `test/mvp-combat-skills.test.ts` cobre conjuração, custo, recarga e limites das 18 builds, alvos coletivos, aura após nocaute, sinergias de dano e cura, espelhamento e retomada segmentada. `character-skills.integration.ts` cobre aprendizado, slots, checkpoint, encerramento por mudança de passiva e suprema no replay. Passaram 105 testes Playwright com API simulada e quatro execuções de fluxo com API real. As capturas do diálogo de configuração foram revisadas em 320, 390, 768, 1280 e 1440 px.

**Calibração da progressão e do Clérigo.** A Alpha concede um ponto de habilidade no nível 1, além do ponto ganho a cada novo nível. O conteúdo `0.1.0-experimental.9` aumenta o multiplicador de Julgamento Sagrado de 110% para 130% e reduz a parcela fixa de mana de Ira Celestial de 14 para 8, mantendo a parcela de 15% da mana máxima. O sexto executor de Campos Verdes (`pve-activity-0.1.0-experimental.6`) usa o novo conteúdo nas novas expedições.

Os cenários `pve-mvp-starter-<classe>` disponibilizam um combate com a arma inicial e uma ativa de rank 1 por classe. `pve-mvp-build-cleric-2` aceita `--content-version 0.1.0-experimental.9` para comparar com a versão histórica que o cenário usa por padrão.

```sh
pnpm --filter @medieval-rpg/simulator start --scenario pve-mvp-starter-cleric --runs 1000 --seed m3.02-build-primary
pnpm --filter @medieval-rpg/simulator start --scenario pve-mvp-build-cleric-2 --content-version 0.1.0-experimental.9 --runs 1000 --seed m3.02-build-primary
```

Na amostra de 30 expedições de uma hora, 11 Clérigos só com ataques básicos chegaram ao nível 4, ante 24 com Julgamento Sagrado a 110% e 27 com a versão a 130%. Com 30 expedições de até 12 h por versão e a build de nível 7, o conteúdo anterior teve quatro mortes e mediana de 1.717,5 vitórias. O novo conteúdo teve duas mortes e mediana de 1.944 vitórias. Nas duas sementes do incremento anterior, a build atual alcançou 1.955 e 1.941 vitórias.

A amostra usou `m3.02-build-primary`, `m3.02-build-validation`, `m3.02-alpha-1` a `m3.02-alpha-8` e `m3.02-confirm-1` a `m3.02-confirm-20`. A simulação seguiu o procedimento da tabela anterior no Game Engine, com recursos cheios, pontos de atributos livres acumulados e sem equipamento com bônus ou poções. Em outra amostra com as mesmas sementes, uma nova expedição começou a cada 15 minutos ou após uma morte, transportando XP, HP e MP e derivando a próxima semente como `<semente>:<índice a partir de 0>`. O Clérigo usou Julgamento Sagrado a partir do nível 1, Chama Divina a partir do 2 e Cura abaixo de 45% de HP a partir do 3. As 30 trajetórias chegaram ao nível 4 em 45 a 54 minutos e ao nível 10 em 12 horas. O percurso pressupõe retorno para aplicar pontos e reiniciar a atividade.

**Redefinições pagas.** Na Alpha, redefinir atributos custa 20 de ouro mais 2 por ponto livre investido. Redefinir habilidades custa 20 de ouro mais 5 por rank aprendido, incluindo o primeiro. Com apenas um rank aprendido, a operação custa 25 de ouro. Nas dez primeiras sementes descritas acima, todas as 60 expedições de até dez minutos do conjunto `pve-mvp-starter-<classe>` juntaram esse valor. A mediana por classe variou de 35,5 a 62,5 de ouro. Esses preços servem para testar mudanças de build e serão avaliados junto à economia da M4.

A redefinição de atributos devolve os pontos livres e limita o HP e o MP persistidos aos novos máximos. A de habilidades devolve os pontos investidos, remove os ranks e esvazia as configurações PvE e PvP. Alterações que afetam o PvE reconciliam e encerram a expedição antes da mudança. Uma redefinição com a build PvE vazia permite continuar a expedição.

As abas consultam a cotação em `GET /characters/:id/resets/:kind` e confirmam em `POST` na mesma rota, com `Idempotency-Key`. O servidor revalida o custo, a distribuição e o saldo antes de aplicar. A migração `0007_character_point_resets` guarda a revisão que invalida cotações antigas após redefinição. Cada débito fica no histórico da carteira e é gravado na mesma transação que as mudanças do personagem.

**Verificação de encerramento da M3.02.** Passaram typecheck, lint, build, `db:check`, 269 testes do workspace, 37 com PostgreSQL, três da harness, 115 testes Playwright com API simulada e quatro fluxos com API real em 320 e 1280 px. Os dois comandos do simulador completaram 1.000 combates cada, sem falhas técnicas. A integração verificou débito único em requisições concorrentes, saldo insuficiente, cotação antiga, devolução de pontos, preservação dos recursos e encerramento seletivo do PvE. Os diálogos foram revisados em 320, 390, 768, 1280 e 1440 px. A calibração com jogadores, os trios e a economia continuam nos marcos previstos.

### M3.03 — Expedições em trio

Campos Verdes em trio requer três personagens livres da mesma conta, a partir do nível 1. A formação ocupa uma posição frontal, uma intermediária e uma de retaguarda, sem restrição de classe. Os ataques comuns priorizam a primeira posição viva quando nenhuma habilidade muda a seleção. A migração `0008_trio_activities` guarda a posição e a aparência de cada integrante e mantém a exclusividade por personagem. Atividades anteriores recebem a posição frontal.

O executor experimental `pve-trio:green-fields-trio:pve-activity-0.1.0-experimental.7` usa o catálogo de combate da M3.02. Os encontros mantêm os pesos de Campos Verdes e acrescentam dois lobos à criatura sorteada. Uma vitória concede o XP do encontro a cada integrante e faz um único sorteio de ouro e loot para a conta. O prazo fixo de 12 horas começa no início da atividade. HP e MP persistem por integrante. Poções reservadas são compartilhadas e avaliadas entre encontros na ordem da formação. Se a reserva acabar, o descanso continua disponível.

Um integrante nocauteado sai do encontro e os demais continuam. Entre encontros, o nocauteado se recupera por 120 s, inclusive depois de uma vitória. Quem ainda está de pé aplica os próprios limiares de descanso. Três eliminações consecutivas de todo o trio encerram a expedição. Uma eliminação mútua conta para esse limite e aparece como empate no replay. Empate com sobreviventes zera a sequência. Formação inimiga, emissão de recompensas, recuperação e limite de derrotas são parâmetros experimentais da Alpha.

Uma alteração efetiva de build PvE, equipamento ou atributos de qualquer integrante reconcilia e encerra a atividade compartilhada com o corte de D-286. A build exclusiva de PvP pode mudar enquanto o trio está ativo. A liquidação grava XP e recursos individuais, recompensas e reservas da conta, checkpoint e liberação dos três na mesma transação. O relatório da conta mostra as recompensas compartilhadas uma vez.

A tela de Expedições permite definir posições, reservar poções, acompanhar o combate e consultar o replay. A renovação coletiva repete a formação e a localidade do último trio quando os três estão livres e têm a mesma atividade encerrada. Esse atalho abre um novo período manual sem reservar poções. A preparação de trio permite ajustar posições e fazer nova reserva. A renovação das atividades solo mantém o resultado individual de cada tentativa.

**Verificação em 30/11/2026.** Passaram typecheck, lint, build, `db:check`, 274 testes do workspace, 40 com PostgreSQL, três da harness, 120 testes Playwright com API simulada e seis fluxos com API real em 320 e 1280 px. As capturas de formação, combate e renovação foram revisadas em 320, 390, 768, 1280 e 1440 px. `test/pve-party.test.ts` cobre posições, um trio sem Guerreiro, Clérigo ou Paladino, recuperação, empates, eliminação e equivalência entre lotes. `apps/api/test/pve-activity.integration.ts` cobre elegibilidade, reserva, idempotência, corte, liberação coletiva e mudanças de build por modo. A calibração com jogadores segue na M3.07.

## 6. Marco 4 — Beta fechada

| ID / estado | Entrega | Critério de aceite |
| --- | --- | --- |
| M4.01 [ ] | Oito profissões, coleta, crafting e filas | XP individual, receitas da conta, reservas e cancelamento devolvem somente insumos não consumidos |
| M4.02 [ ] | Aprimoramento probabilístico até +10, reciclagem e NPCs | Sem perda de nível na falha; ouro/itens movimentados atomicamente |
| M4.03 [ ] | Marketplace a preço fixo de materiais/equipamentos | Custódia, compra/cancelamento e taxa ajustável; evitar venda dupla, estoque negativo e replay de operação |
| M4.04 [ ] | Arena ranqueada contínua, Elo, tentativas, matchmaking e limites defensivos | Uma partida pendente por conta; snapshots atuais; débito/resultado/Elo idempotentes; sem adversário elegível não consumir tentativa; recuperação após falha |
| M4.05 [ ] | Rankings, títulos e emblemas competitivos | Critérios aprovados antes da implementação; sem temporadas/reset sazonal |
| M4.06 [ ] | Conteúdo completo do MVP | Capital + 2 regiões, 8 comuns/4 elites/2 chefes, 1 dungeon Normal, 60 habilidades, 40–60 equipamentos-base, 20–40 receitas; missões introdutórias |
| M4.07 [ ] | Simulação econômica e balanceamento de PvE/PvP/idle | Medir emissão e remoção de ouro, oferta, demanda, consumo, preços e produtividade por hora-personagem; versão e seeds registradas |
| M4.08 [ ] | Beta convidada e observabilidade básica | Métricas de retenção e uso; auditoria, logs e testes de carga iniciais; priorização dos problemas reais |

**Porta M4:** economia íntegra sob concorrência, PvP sem bots disfarçados, regras e parâmetros aprovados, conteúdo completo. Nenhuma temporada, monetização ou sistema social avançado. Redis/BullMQ/Piscina/Socket.IO somente se evidências de carga, filas ou UX justificarem; R2/CDN conforme necessidades de assets.

## 7. Marco 5 — MVP público

| ID / estado | Entrega | Critério de aceite |
| --- | --- | --- |
| M5.01 [ ] | Segurança e testes de abuso | Autorização por recurso, validação, rate limits pertinentes, proteção contra duplicação, exposição de estratégias e manipulação de rating |
| M5.02 [ ] | Testes de carga e otimização | Orçamento de latência, memória e throughput definido por benchmarks e população esperada; lotes não bloqueiam API |
| M5.03 [ ] | Deploy e recuperação | Docker/Nginx, HTTPS, secrets, migrations, backups e restauração ensaiada; rollback/compatibilidade de versões |
| M5.04 [ ] | QA web e acessibilidade | Playwright nos fluxos críticos, desktop/mobile, teclado, contraste, indicadores além da cor e modo sem animações |
| M5.05 [ ] | Calibração final e revisão de lançamento | Simulações reproduzíveis, métricas e problemas de alpha/beta revistos; riscos aceitos explicitamente |

**Porta M5:** nenhum defeito crítico conhecido de integridade, segurança ou recuperação; conteúdo e fluxos essenciais completos; operação documentada; critérios de desempenho e população definidos e testados. Lançamento depende de revisão humana, não apenas de testes verdes.

## 8. Experimentos e decisões pendentes

Os números abaixo são referências experimentais do planejamento, não condições de aprovação automáticas. Não ajustar coeficientes somente para atingir um número nem declarar sucesso sem tamanho amostral, distribuição de adversários, equipamento, versões e seeds.

| Experimento / indicador | Referência e procedimento |
| --- | --- |
| PvP trio | Mediana 30–90s; máximo experimental 180s; investigar empates acima de 5% |
| PvE | Comum 5–20s; chefe 30–120s; dungeon 3–10min |
| Controle e produtividade | Investigar controle médio acima de 25% e diferenças solo superiores a 20% em cenários comparáveis |
| Composições | Investigar mais de 65% de vitórias contra suíte representativa; alternar lados, reportar empate e pontuação esperada |
| Monte Carlo | 20 × 20 pares ordenados de trios, 1.000 por célula é exemplo, não obrigação; usar seeds independentes para validação |
| Idle | 12h contínuas versus cortes arbitrários; recompensas, consumos, estados e progressão equivalentes |
| Economia | Diferenciar emissão, remoção e transferência; medir oferta, demanda e horas-personagem, sem antecipar dashboard avançado |
| Produto | Metas internas: tutorial ≥80%; D1 ≥40%, D7 ≥20%, D30 ≥10%; PvP semanal ≥50%, três personagens ≥70%, mercado semanal ≥30% entre jogadores elegíveis (conforme população e definições do evento) |

### Questões a resolver no momento apropriado

| Questão | Quando | Evidência necessária |
| --- | --- | --- |
| PRNG, desempate simultâneo, arredondamentos, resíduos, agregação de modificadores | M1.03–05 | Testes determinísticos e de simetria |
| Bases de atributos, coeficientes, intervalos, mitigação, mana, controle e custos | M1 e calibrações posteriores | Fixtures, experimentos, regressão |
| Política de cancelamento de encontro parcial, curva XP, recuperação, reservas de consumíveis, desbloqueios regionais por profissão/combate | M2 antes dos fluxos afetados | Regras aprovadas e testes de equivalência |
| Requisitos de armas, níveis mínimos, custo de redefinição, conteúdo de monstros, receitas e equipamentos | M3–M4 | Catálogo e builds validados, testes de variedade e calibração. Seleção das 60 habilidades aprovada em D-289. |
| Poder de combate, Elo, limite defensivo, elegibilidade, tolerância de matchmaking e recompensas | Antes de M4.04–05 | Simulação de população, teste de abuso e aprovação; não assumir limite defensivo numérico já decidido |
| Taxa do marketplace, arredondamento, política de venda parcial e consumo de materiais | Antes de M4.03 | Simulação econômica, transações e validação de regras |
| Versionamento, retenção de replays e recuperação de partidas/atividades pendentes | M2 e M4 | Testes de deploy, falhas e restauração |
| Pipeline de arte, escala, layouts, acessibilidade e orçamento de performance | M2–M5 | Cena de referência e validação em dispositivos reais |

## 9. Definição de pronto por tarefa

- [ ] Escopo e dependências atendidos, sem funcionalidades postergadas introduzidas incidentalmente.
- [ ] Testes pertinentes aprovados e comandos/resultados registrados; erros e limitações informados.
- [ ] Contratos, versões e documentação atualizados quando aplicável; decisões novas aprovadas antes de alterar o documento principal.
- [ ] Dados e cálculos validados, sem dependências circulares ou violações das fronteiras de pacotes.
- [ ] Nenhum segredo, artefato gerado desnecessário ou mudança destrutiva incluído.

Formato sugerido de registro: `ID | estado | evidência (comandos/arquivos) | pendências | próximo passo`.

## 10. Fora do escopo inicial

Não implementar monetização, loja, assinaturas, passe, pagamentos, temporadas e reset sazonal, guildas, torneios, chat, amigos, mensagens, eventos mundiais, conjuntos de equipamentos, gemas, encantamentos, dificuldades superiores de dungeon, ordens de compra, comércio direto ou apps nativos. Funcionalidades desejáveis (bestiário, auto-reciclagem, fragmentos, rankings secundários, conquistas gerais) somente após o essencial e com revisão de prioridade. Não criar infraestrutura antecipada para a visão futura.

**Próxima tarefa do plano** — M3.04. Implementar a dungeon Normal, acesso, sequência de encontros, chefes e loot.
