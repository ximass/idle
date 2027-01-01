# Plano incremental de implementação — RPG Idle Medieval

> Versão do plano: 1.0.0 · 28/11/2026
> Baseline: `medieval-rpg-projeto.md` v0.54.0 (D-001 a D-351)
> Estado de implementação: M1.01 a M1.10, M2.01 a M2.09, M3.01 a M3.08 e M4.01 a M4.05 concluídas; a M3.06 foi concluída por D-341, sem validação com jogadores externos. A M4.06 foi concluída em 17/12/2026, com os fluxos com API real (`test:flow`) adaptados ao redesign da interface. A ativação da arena ranqueada foi transferida para a M4.07. A estrutura da M4.07 foi proposta em 17/12/2026 (subtarefas a a i), e a M4.07.a e a M4.07.b foram concluídas no mesmo dia; E-11 foi decidida em D-342, e a M4.07.c e a M4.07.d foram concluídas em 18/12/2026, E-01 foi decidida em D-343, E-06 em D-344 e E-04, E-05 e E-10 em D-345. E-02, E-03 e E-07 a E-09 seguem pendentes.

## 1. Objetivo e modo de uso

Transformar as decisões aprovadas em entregas testáveis. Este plano operacional não aprova novas regras de jogo. As tarefas, nomes de scripts, fixtures e divisões de trabalho são propostas de execução; o documento principal continua sendo a fonte de verdade.

O primeiro marco é detalhado em tarefas pequenas, utilizáveis por agentes de codificação. Os marcos posteriores têm escopo e portas de qualidade, mas serão refinados com a evidência obtida no motor. Não atribuir prazos sem conhecer equipe, disponibilidade, pipeline artístico e benchmarks.

Estados: `[ ]` pendente; `[x]` concluída com evidência; bloqueios e decisões pendentes devem ser registrados na própria tarefa. IDs de tarefas permanecem estáveis. Executar uma tarefa por vez ou paralelizar somente as que não disputam contratos e arquivos. Ao concluir, registrar comandos, resultados, limitações e referência ao commit, se houver.

## 2. Marcos e dependências

| Marco | Entrega | Dependência / porta de entrada |
| --- | --- | --- |
| M1 — Game Engine | Motor puro, CLI, testes e evidências reproduzíveis | Planejamento v0.19.0 |
| M2 — Vertical Slice | Primeiro ciclo jogável com persistência e interface | M1 aprovado |
| M3 — Alpha interna | Seis classes, builds, trio, dungeon e treino | M2 estável |
| M4 — Beta interna | Economia, mercado, ranqueada contínua e conteúdo completo | M3 concluída |
| M5 — MVP público | Produto testado, balanceado e operacional | M4 e critérios de lançamento |

**Sem jogadores externos (D-341, 17/12/2026).** Por ora não há beta convidada nem validação com outros jogadores. Alpha e Beta são marcos internos: os critérios que dependiam de usuários passam a usar testes automatizados (Vitest, PostgreSQL e Playwright nas larguras de referência), simulações reproduzíveis e revisão interna das capturas. Métricas de retenção e uso ficam para quando houver jogadores.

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

**Recrutamento por classe (D-337).** `POST /characters` recebe `classId` e `slot`. A interface identifica pela classe tanto os recrutas novos quanto os personagens existentes. A migração `0022_characters_without_names` torna a coluna histórica opcional e preserva os valores existentes no banco. A API deixa de expor o campo nas respostas.

**Verificação de D-337.** Passaram typecheck, lint, build, 735 testes do workspace e `db:check`. Os 180 testes de integração passaram após a repetição da verificação do histórico. Os 525 casos de navegador com API simulada passaram entre a suíte e as repetições. As capturas do recrutamento foram revisadas nas cinco larguras de referência, de 320 a 1440 px. Os 16 fluxos com API e PostgreSQL reais passaram entre execuções. O ciclo completo de desktop passou isolado após o limite de login na rodada conjunta.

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

Abaixo de 48rem a navegação fica na base e os diálogos abrem como bottom sheet. A partir de 48rem a navegação é lateral e o modal de expedição fica centralizado. A partir de 80rem a coluna de 13rem à direita resume classe e nível da equipe. Em larguras menores, o atalho para expandir a equipe aparece no cabeçalho. `AdaptiveDialog` usa `<dialog>` nativo e exibe a equipe expandida num painel à direita a partir de 48rem. A largura mínima é de 320 px.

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

**Encerramento em 01/01/2027.** A avaliação do Spine foi encerrada sem adoção. O rig, o atlas, o runtime e `VITE_SPINE_EVALUATION` saíram do repositório; o Mago usa o mesmo sprite em camadas das demais classes. As menções ao rig nas entregas anteriores são histórico.

**Apresentação contínua em 30/11/2026.** A cena compartilhada da expedição, da dungeon e dos replays combina aproximação, movimento entre ações, avanço, recuo e queda. Na dungeon, os aliados mantêm sua posição visual ao trocar de fase. As conjurações publicam o nome da habilidade e aparecem com efeitos e legendas, inclusive em ações de proteção ou cura. O cliente mantém o encontro concluído até mostrar o efeito final. Os tempos experimentais de entrada e saída ficam em `apps/web/src/replay/timeline.ts` e são mais curtos ao vivo. `choreography.test.ts` verifica deslocamento, continuidade e encontros instantâneos. Passaram 323 testes do workspace, 49 casos de PostgreSQL e 155 testes de navegador com Spine habilitado, incluindo bloqueio seguido de dano, habilidades sem dano e troca de etapa nas cinco larguras de referência. A revisão visual incluiu as cinco capturas da dungeon e uma gravação com um trio simulado. Sete fluxos com API real passaram juntos e o último passou isolado após um 429 no login durante a execução conjunta.

**Direção de arte dos combatentes em 30/11/2026 (D-302).** As seis classes, o lobo e o javali seguem o [guia de sprites](arte/direcao-dos-sprites.md). A prévia e o replay usam os novos corpos e encaixes de equipamento. Os 16 quadros de cada fonte Aseprite do paladino e do lobo foram comparados pixel a pixel com os PNGs do cliente. O atlas e o rig de avaliação do mago acompanham a mudança. Passaram lint, typecheck e build web e 13 testes unitários do cliente. No Playwright padrão passaram 159 de 160 casos na suíte e o caso de reconexão em 390 px passou isolado. Com Spine habilitado passaram os dez casos de reconexão e replay do mago. As capturas da dungeon foram revisadas em 320, 390, 768, 1280 e 1440 px.

Após o ajuste dos tempos ao vivo, passaram os 70 cenários de expedição, dungeon e arena nas cinco larguras, com build e servidor isolados.

**Primeiros efeitos próprios de habilidade.** A Lança de Gelo forma um cristal, percorre a distância até o alvo e se fragmenta ao acertar. Escudo Sagrado e Bastião Sagrado desenham uma placa por beneficiário confirmado. A projeção do trace publica alterações de barreira e dano absorvido em campos opcionais para PvE e arena. O histórico de ações identifica o autor abaixo do campo. Os números de combate procuram espaço acima do alvo. A regressão em `test/replay-barriers.test.ts` cobre sobreposição, reposição, dissipação e esgotamento de barreiras. Passaram typecheck, lint, build, 331 testes do workspace e 165 casos de navegador com API simulada. Outros dez casos passaram com o rig Spine habilitado. A revisão visual comparou o escudo individual e o Bastião nas cinco larguras de referência.

### M2.08 — Fluxo completo e testes de integração

`vertical-slice-flow.integration.ts` percorre pela API, com relógio controlado, cadastro, login, personagem, início com reserva, retorno após duas horas, relatório, replay, recompensa, equipamento obtido com encerramento da atividade e devolução das poções, e reinício. `e2e-flow/vertical-slice.spec.ts` percorre o mesmo ciclo pela interface em 320 e 1280 px, com a API compilada e PostgreSQL. `apps/api/test/e2e-server.mjs` só existe para esse teste: aplica as migrations, registra uma variante de Campos Verdes com botas garantidas e permite avançar o relógio.

**Verificação em 28/11/2026.** Passaram `pnpm run typecheck`, `pnpm run lint`, o build executado por `pnpm run test`, 207 testes do workspace e os três testes da harness. Em PostgreSQL 18.7 passaram os 18 testes de `test:db`. Os 70 testes de `pnpm --filter @medieval-rpg/web test:e2e` (14 cenários em 320, 390, 768, 1280 e 1440 px) usam a API simulada e verificam fluxos, ausência de rolagem horizontal, geometria dos diálogos, zoom inteiro do canvas, pausa com a aba oculta e o mesmo resultado no modo simplificado. As capturas foram revisadas. Os dois testes de `test:flow` passaram com a API real. O bundle principal não contém o motor, o conteúdo nem o Phaser.

### M2.09 — Expedições solo contínuas

D-288 aplica a novas expedições de Campos Verdes o limite de 12 horas por ausência. `/presence` recebe o token no primeiro frame e usa ping WebSocket a cada 30 s. Cada aba conta enquanto sua conexão estiver confirmada. Fechamento e logout encerram a presença correspondente, e perdas silenciosas expiram após 90 s sem confirmação. Antes de aceitar uma nova conexão, a transação por conta fixa qualquer corte offline já atingido. A sincronização reconcilia automaticamente até o corte e entrega o saldo.

A migração `0005_expedition_presence` guarda a presença em PostgreSQL e amplia os cursores de atividade e liquidação. Expedições anteriores mantêm o executor e o prazo original. O executor `pve-activity-0.1.0-experimental.2` encerra na primeira morte ou ao precisar de uma poção reservada que acabou. A interface apresenta o estado, o motivo do encerramento e a opção de reiniciar manualmente.

**Verificação em 29/11/2026.** Passaram typecheck, lint, build, `db:check`, 215 testes do workspace, 26 testes com PostgreSQL e três testes da harness. Passaram 85 testes do Playwright nas cinco larguras de referência e dois fluxos com API real. Os fluxos confirmaram a renovação de presença com a aba oculta. A integração confirmou mais de 12 horas conectadas, o retorno antes, exatamente no corte e depois dele, a liquidação concorrente e a compatibilidade com o executor anterior. As capturas da atividade e dos diálogos foram revisadas.

**Correções da revisão em 29/11/2026.** A expedição mantém o combate em aberto quando o prazo do encontro coincide com o corte exclusivo. O empate só é registrado ao avançar além desse instante. A parada no mesmo milissegundo gera interrupção com HP e MP preservados, inclusive após uma reconciliação aberta. Se a primeira tentativa do WebSocket falhar antes da confirmação, a tentativa bem-sucedida reconcilia e carrega o resumo depois de qualquer sincronização em curso. Os testes de regressão cobrem o replay no corte, a recuperação após falha inicial e o retorno exatamente no limite offline por WebSocket real com relógio controlado.

Passaram typecheck, lint, build, `db:check`, 215 testes do workspace, 28 testes com PostgreSQL, 90 testes do Playwright nas cinco larguras de referência e dois fluxos com API real. As capturas do resumo e do encerramento foram revisadas.

**D-338 em 05/12/2026.** O executor solo `pve-activity-0.1.0-experimental.12` passa a iniciar as expedições de Campos Verdes e do Bosque de Eldoria. Após a busca inicial, cada encontro começa no instante em que o anterior termina com o personagem vivo. HP, MP, resíduo de regeneração de mana e recargas compõem o estado de entrada do próximo combate. A primeira morte encerra a expedição. Um início manual com HP zero restaura HP e MP na entrada. O registro conserva os executores anteriores para liquidação e replay. O simulador de produção conta todos os encontros devolvidos pelo motor no lote.

**Verificação.** Passaram typecheck, lint, build, `db:check`, 737 testes do workspace, 13 integrações de PvE com PostgreSQL e 525 testes Playwright nas cinco larguras de referência. Os fluxos com API real de expedição e habilidades passaram em 320 e 1280 px. A cobertura do motor compara a execução contínua e segmentada e reproduz o segundo encontro a partir da entrada gravada.

**Amostra para a M4.07.** A primeira expedição em Campos Verdes terminou por morte nas 144 simulações do executor `.12` (24 sementes `d338-recruit:<classe>:<índice>` por classe, índices 0 a 23, limite de 30 minutos). Cada personagem começou no nível 1, com a arma inicial, sem poções, pontos distribuídos ou habilidades equipadas. As medianas por classe ficaram entre 21 e 28 s. Cinco Guerreiros e dois Ladinos chegaram ao nível 2 na primeira expedição. Calibrar os encontros iniciais e medir os ganhos por personagem-hora na M4.07.

**Poções instantâneas (D-339).** Os executores solo `.13` e de dungeon `.8` recebem o limiar na preparação, de 1% a 100%, com padrão de 50%. A Poção de vida menor mantém a cura experimental de 40% da vida máxima. O solo com reserva inicial verifica o encerramento por falta de poções na transição entre encontros, conforme o fluxo de D-288. O checkpoint mantém o total usado por encontro e a liquidação desconta só o consumo novo. A entrada privada do replay registra o limiar, a cura e a reserva disponível no início do encontro. Os alvos de produção do simulador usam as novas versões.

Passaram build, typecheck, lint, os 741 testes do workspace, 14 integrações de PvE com PostgreSQL e 75 testes Playwright de expedição, dungeon e Guia nas cinco larguras de referência. As capturas de preparação foram revisadas. Os testes comprovam que a cura precede outro golpe do mesmo instante, que o nocaute impede o uso, que a retomada liquida o consumo uma única vez e que o replay preserva a cura.

## 5. Marco 3 — Alpha interna

| ID / estado | Entrega | Critério de aceite |
| --- | --- | --- |
| M3.01 [x] | Aprovar a seleção e a distribuição das 60 habilidades do MVP (D-289) | Seis classes, três caminhos cada; nenhuma alteração estrutural sem decisão registrada |
| M3.02 [x] | Habilidades completas de referência e especializações; pontos, respec, condições, builds PvE/PvP | Limites de pontos/ranks, requisitos e slots testados; sinergias reais |
| M3.03 [x] | Atividades em trio, renovação coletiva, posições e regras de derrota | Um ou três participantes, nunca dupla; alterações de build encerrando atividade relevante |
| M3.04 [x] | Dungeon Normal e chefes; acesso, sequência de encontros, loot (D-290, D-291) | Trio obrigatório; sem XP; recompensas e recuperação consistentes em reinícios; trio fora da dungeon sem novos inícios |
| M3.05 [x] | Arena de treinamento e snapshots PvP | Trio/trio sem normalização/consumíveis; HP/MP iniciais completos; treino não gera Elo, XP ou recompensas |
| M3.06 [x] | Interfaces de estratégia, equipamento, mapa e tutorial inicial | Fluxos principais cobertos por Playwright em desktop/mobile, com capturas revisadas (D-341; antes, validação com usuários) |
| M3.07 [x] | Simulações com seis classes | Solo viável; matriz de 20 composições e relatório de builds/matchups; problemas críticos triados |
| M3.08 [x] | Patamar inicial de equipamentos, arma inicial, mãos secundárias, famílias de armas e raridade (D-294 a D-299) | Seis armas iniciais concedidas e equipadas na criação e no backfill; 28 itens novos com loot versionado; habilidades por família; raridade sorteada por fonte na instância; atividades e treinos anteriores reproduzíveis |

**Porta M3.** Revisar internamente diversão, progressão e variedade estratégica, com apoio das simulações da M3.07 (D-341; antes, validação qualitativa com jogadores). D-289 aprova a seleção inicial e a distribuição de quatro ativas, três passivas e três supremas por classe.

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

**Identificação visual das habilidades.** Os cartões exibem etiquetas Ativa, Passiva e Suprema separadas do nível e rank. O Guia do jogo descreve as etiquetas. O teste `apps/web/e2e/skills.spec.ts` verifica os três tipos nas cinco larguras de referência. As capturas foram revisadas e os 195 testes da suíte web passaram.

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

**D-290 em 30/11/2026.** Expedições passam a ser sempre individuais e o trio atua somente na dungeon, sem XP. Campos Verdes em trio deixa de aceitar novos inícios na M3.04. O executor `pve-activity-0.1.0-experimental.7` continua registrado para liquidar e reproduzir atividades existentes. O motor de trio, a formação, a reserva compartilhada e a liquidação coletiva da M3.03 servem de base para a dungeon.

### M3.04 — Dungeon Normal

O Covil das Presas (`fang-den`) é a dungeon Normal da Alpha. Exige três personagens livres da conta, de classes distintas, cada um a partir do nível 6, sem item de acesso. O executor `pve-trio:fang-den:pve-dungeon-0.1.0-experimental.1` usa o conteúdo `0.1.0-experimental.10` com o motor `0.1.0-experimental.6`. O prazo fixo de 12 horas começa no início e a renovação é manual, como no trio da M3.03.

Cada run tem três etapas e o chefe, sempre em trio contra trio:

| Etapa | Formação inimiga (frente, meio, retaguarda) | Ouro | Drops |
| --- | --- | --- | --- |
| 1 | Lobo do Covil ×3 (nível 6) | 16–27 | 5 peles 80%, poção 25% |
| 2 | Javali Cerdas-de-Ferro (elite, nível 7), Lobo do Covil ×2 | 21–37 | 4 presas 80%, 2 peles 80%, poção 25% |
| 3 | Javali Cerdas-de-Ferro ×2, Lobo do Covil | 27–43 | 5 presas 80%, 3 peles 60%, poção 30% |
| Chefe | Presa Ancestral (nível 9), Lobo do Covil ×2; limite de 120 s | 80–134 | 2 fragmentos e 3 presas garantidos, poção 50%, Amuleto de presas 10%, Elmo da Presa Ancestral 6% |

O Javali Cerdas-de-Ferro usa um sangramento periódico. A Presa Ancestral alterna uma investida que atordoa a retaguarda e um golpe em área. As três são habilidades de monstro. O catálogo `inventory-0.1.0-experimental.3` acrescenta o fragmento e os dois equipamentos. As concessões novas usam essa versão, e as anteriores continuam válidas.

`advancePveParty` aceita o modo `dungeon`. O checkpoint guarda `stageIndex`, e o encontro registrado informa a etapa. As etapas não consomem o PRNG para escolher o encontro. Cada vitória sorteia ouro e drops da etapa, sem XP (D-290). A vitória sobre o chefe conclui a run, soma `clears`, volta à primeira etapa e zera as falhas consecutivas. Uma eliminação total ou um empate falha a run e volta à primeira etapa. As vitórias em etapas não zeram a contagem: três runs fracassadas seguidas encerram a atividade com `defeat-limit`. Entre etapas e entre runs, valem a reserva compartilhada de poções, o descanso por limiar e os 120 s do nocauteado, como na M3.03.

**Hipóteses experimentais.** O empate com sobreviventes falha a run e conta como falha para evitar um impasse indefinido contra o chefe. A ausência de chave, o nível mínimo, as formações, os atributos dos monstros, o limite de 120 s do chefe e as recompensas são parâmetros da Alpha. A arte dos novos monstros reaproveita as bases de lobo e javali até a M4.06.

**D-290 na interface e na API.** `GET /activities/locations` publica apenas a dungeon como localidade em trio, com `dungeon.stages`. Campos Verdes em trio responde 404 a novos inícios e o executor anterior continua liquidando e reproduzindo. A tela de Expedições oferece "Entrar na dungeon" e "Repetir dungeon". O detalhe, intitulado Dungeon, mostra a etapa atual, o chefe e as runs concluídas no lugar da XP. A renovação coletiva só repete o trio quando a localidade anterior ainda aceita inícios. Caso contrário, renova os três em expedições solo.

**Calibração (D-292).** O comando abaixo compara a dungeon com expedições solo de Campos Verdes (`pve-activity-0.1.0-experimental.6`) dos mesmos personagens, no mesmo nível, por personagem-hora. Cada amostra cobre as 20 composições sem repetir classe e as seis classes no solo. Os personagens usam `soloReferenceBuilds` em rank 1, sem pontos livres, equipamento ou poções. As sementes seguem `simulator-activity-seed-v1` por localidade e composição ou classe. Itens contam as unidades de pilhas mais os equipamentos. Na expedição solo, o personagem sobe de nível durante as 12 horas; na dungeon, não.

```sh
pnpm --silent --filter @medieval-rpg/simulator start --activity dungeon-vs-solo --level 8 --hours 12 --seed m3-dungeon
```

| Nível | Semente | Ouro | Itens | Equipamentos | Runs por hora | Encerradas antes do prazo |
| --- | --- | --- | --- | --- | --- | --- |
| 6 | `m3-dungeon` | 1,62× | 1,64× | 1,55× | 10,9 | 2 de 20 |
| 8 | `m3-dungeon` | 2,00× | 1,98× | 1,92× | 14,4 | 0 |
| 10 | `m3-dungeon` | 2,28× | 2,26× | 2,23× | 17,4 | 0 |
| 6 | `m3-dungeon-validacao` | 1,61× | 1,61× | 3,30× | 10,8 | 3 de 20 |
| 8 | `m3-dungeon-validacao` | 1,99× | 1,95× | 4,05× | 14,4 | 0 |
| 10 | `m3-dungeon-validacao` | 2,27× | 2,23× | 4,62× | 17,4 | 0 |

A meta de 2× foi ajustada no nível 8, no meio da faixa de 6 a 10. A média dos três níveis fica em 1,97× para ouro e 1,96× para itens. O retorno da dungeon cresce com o nível porque os monstros têm nível fixo e as runs ficam mais rápidas. A razão de equipamentos varia entre sementes porque as botas solo caem com 0,5% de chance. Entre composições, a razão de ouro no nível 8 vai de 1,25× (Ladino, Clérigo e Paladino) a 3,02× (Guerreiro, Ladino e Clérigo). As falhas se concentram em composições com Clérigo e Paladino, e no nível 6 Mago, Clérigo e Paladino encerrou antes do prazo. Na amostra de diagnóstico de 2 horas, todas as falhas ocorreram no chefe. Cada comparação de 12 horas leva de 8 a 11 s em Node.js 26. A dispersão entre composições e o efeito de pontos livres, ranks e equipamento seguem na M3.07 e na economia da M4.07.

**Ritmo dos encontros em 30/11/2026.** Atividades novas usam busca experimental de 4 s em Campos Verdes (`pve-activity-0.1.0-experimental.9`) e de 1 s no Covil das Presas (`pve-dungeon-0.1.0-experimental.3`). A espera de busca anterior era de 5 s. A cena ao vivo anuncia o desfecho por até 800 ms, consulta a API a cada 500 ms durante o combate e usa 240 ms de aproximação e 320 ms após o golpe final. Os checkpoints preservam a busca da versão com que a atividade começou. `test/gear-content.test.ts` verifica o corte da busca, a janela de desfecho e o início do encontro ou etapa seguinte.

O comparador `compareDungeonWithSolo` foi executado com o catálogo de equipamentos da M3.08, o perfil de referência, nível 8, 12 h e as sementes `m3-dungeon` e `m3-dungeon-validacao`. Nas duas amostras, a dungeon rendeu 2,01× o ouro e entre 1,98× e 1,99× os itens da expedição por personagem-hora, com 15,45 a 15,48 runs por hora. Na primeira semente, a busca solo de 2 s testada inicialmente levou a razão de ouro a 1,74×.

O ajuste de ritmo passou por typecheck, lint, build, 323 testes do workspace, 12 integrações PvE com PostgreSQL, 155 cenários Playwright e quatro fluxos de expedição e dungeon com API real. As capturas de combate foram revisadas em 320, 390, 768, 1280 e 1440 px.

**Recursos entre ondas (D-300).** O executor `pve-dungeon-0.1.0-experimental.4` carrega o HP e o MP ao vencer cada onda, inclusive na passagem do chefe para a primeira onda da próxima run. Um integrante nocauteado inicia a próxima onda com HP zero. A preparação aplica uma poção de vida reservada por integrante vivo abaixo do limiar de uso, respeitando a reserva compartilhada. O intervalo após vitória é a busca de 1 s. A recuperação automática é aplicada na entrada e após uma run fracassada. Os executores anteriores liquidam e reproduzem as atividades que começaram com eles. `test/gear-content.test.ts` cobre o avanço após a vitória, o consumo da reserva, a retomada do checkpoint e a recuperação após derrota.

**Calibração de D-300.** Com o catálogo da M3.08, nível 8, perfil de referência e as sementes `m3-dungeon` e `m3-dungeon-validacao`, as 20 composições sem poções atingiram o limite de falhas antes de concluir uma run em ambas as janelas de 12 h. A razão por personagem-hora ficou em 1,31× para ouro e entre 2,11× e 2,13× para itens. Em uma amostra de 1 h com a primeira semente, 24 poções reservadas permitiram que 9 das 20 formações de referência derrotassem o chefe ao menos uma vez. As 20 formações com o perfil `equipped` concluíram runs e atingiram o prazo de 1 h, com ou sem reserva. A meta de D-292 precisa ser reavaliada com equipamento e reservas representativos na M4.07.

O ajuste passou por typecheck, lint, build, 325 testes do workspace, 12 integrações PvE com PostgreSQL e dois fluxos de dungeon com API real em 320 e 1280 px.

**Verificação em 30/11/2026.** Passaram typecheck, lint, build, `db:check`, 282 testes do workspace, 40 com PostgreSQL em três execuções seguidas (uma execução anterior falhou uma vez no teste de migrations concorrentes e não reproduziu), duas da harness (o teste do Codex CLI foi ignorado por ausência da ferramenta), 120 testes Playwright com API simulada e seis fluxos com API real em 320 e 1280 px. As capturas da entrada e do combate na dungeon foram revisadas em 320, 390, 768, 1280 e 1440 px. `test/simulator.test.ts` cobre a comparação reproduzível e as validações do CLI. `test/pve-dungeon.test.ts` cobre ordem fixa das etapas, repetição da run, ausência de XP, fragmento por conclusão, limite do chefe, equivalência entre lotes, falha por eliminação e por empate, limite de falhas e validação. `apps/api/test/pve-activity.integration.ts` cobre lista de localidades, 404 para o trio de Campos Verdes, nível mínimo, reserva, idempotência, ausência de XP na liquidação, corte, liberação e prazo. O fluxo com API real usa uma variante de teste de nível mínimo 1 em `apps/api/test/e2e-server.mjs`.

**Restauração ao final da run (D-301).** Novas atividades do Covil das Presas usam `pve-dungeon-0.1.0-experimental.5`. Derrotar o chefe ou fracassar a run restaura o HP e o MP máximos dos três integrantes antes da busca seguinte ou da liquidação do limite de falhas. A restauração não gasta poções. Entre ondas da mesma run, vale D-300. `test/gear-content.test.ts` cobre a restauração após vitória, após derrota e no limite de falhas, além de verificar o carregamento de recursos entre ondas.

**Preparação no mapa.** O diálogo do Covil das Presas reúne os requisitos, a formação, a reserva de poções e as etapas. As posições são trocadas por arraste ou pela seleção de duas posições. Ao entrar ou renovar o trio, a interface abre o combate ao vivo pelo personagem da linha frontal. A renovação coletiva mantém a formação anterior sem reservar poções. `apps/web/e2e/world.spec.ts` e `apps/web/e2e/trio.spec.ts` cobrem a navegação pelo mapa, a troca por teclado, mouse e toque, a validação da reserva e o foco no combate após o início e a repetição.

A mudança passou por typecheck, lint, build, 327 testes do workspace, 12 integrações PvE com PostgreSQL e dois fluxos de dungeon com a API real em 320 e 1280 px.

**Entrada e tela própria (D-304).** Novos inícios e repetições do Covil das Presas usam `pve-dungeon-0.1.0-experimental.6`. O checkpoint nasce com HP e MP máximos para todo o trio e segue para a busca de 1 s da primeira onda, sem recuperação ou gasto de poções na entrada. Atividades em andamento continuam pelo executor original. `DungeonView.vue` usa `/dungeons/:activityId` e concentra a formação, o combate e os resultados do trio. O mapa e a lista de Expedições continuam sendo o ponto de acesso. Links anteriores por personagem encaminham para a dungeon quando ela é a última atividade dele.

Typecheck, lint, build, 338 testes do workspace e 12 integrações PvE com PostgreSQL passaram. A suíte Playwright com API simulada passou com 195 testes. Após o ajuste visual da formação, os 15 cenários de mapa e dungeon passaram novamente, com capturas revisadas em 320, 390, 768, 1280 e 1440 px. O fluxo de dungeon com API real passou em 320 e 1280 px. `test/gear-content.test.ts` cobre a entrada com recursos gastos e integrante nocauteado, a ausência de consumo da reserva e a preservação do comportamento no executor anterior.

### M3.05 — Arena de treinamento

**D-293 em 30/11/2026.** A arena de treinamento oferece somente trios de referência do conteúdo; não haverá treinamento contra outras contas, que só se enfrentam na arena ranqueada da M4.04. A conta guarda os 20 treinos mais recentes e espera 10 s entre dois treinos. A tela Arena cobre formação, escolha do adversário, resultado, histórico e replay.

A conta salva uma formação única de arena (`arena_configurations`, migração `0009_arena_training`) com três personagens próprios e ativos, um por posição. A formação usa revisão otimista. As habilidades vêm da build PvP de cada personagem e o equipamento é o atualmente equipado. Não há equipamento virtual por configuração.

`createPvpTrioInput` monta os dois trios a partir do nível, dos pontos alocados, dos modificadores de equipamento e da build ranqueada. Os snapshots começam com HP e MP máximos e não aceitam consumíveis nem normalização. A entrada é ordenada por posição e validada antes de simular. `simulatePvpMatch` exige o prazo das regras. As regras `pvp-training-0.1.0-experimental.1` usam o conteúdo `0.1.0-experimental.10` com o motor `0.1.0-experimental.6` e prazo de 180 s. O empate no prazo é aprovado; a eliminação mútua também empata, como no motor da M1.06.

O adversário de referência escolhe três classes distintas, uma por posição, e um nível de 1 a 100. Cada membro usa `soloReferenceBuilds` em rank 1, sem pontos livres nem equipamento, como na calibração da M3.04. O limite de 100 é técnico e não é limite de design.

O servidor captura o trio sob o lock da conta, simula fora da transação e grava a partida numa segunda transação, sob o lock da formação. Nessa transação, revalida a chave idempotente e o intervalo. `arena_training_matches` guarda a entrada imutável com a semente, as versões, o adversário, a aparência do equipamento, o desfecho e a duração. A mesma chave devolve a mesma partida e outra intenção com a mesma chave responde `409`. A falha técnica responde `503` e não grava partida. O replay é reproduzido no servidor e confere desfecho e duração. A resposta não inclui semente, condições ou prioridades. O treino não altera atividades, recursos, XP, ouro, itens ou rating, e personagens em expedição ou dungeon podem treinar.

**Hipóteses experimentais.** Prazo de 180 s, intervalo de 10 s e retenção de 20 partidas (parâmetros de D-293), faixa de nível e builds dos adversários de referência. A interface calcula a espera a partir de `trainingAvailableInMs`, para não depender do relógio do navegador. Abaixo de 768 px, a Arena fica no menu Mais, porque a barra inferior comporta quatro seções e Mais em 320 px.

**Verificação em 30/11/2026.** Passaram typecheck, lint, build, `db:check`, 292 testes do workspace, 44 com PostgreSQL (três execuções seguidas do arquivo da arena), 135 testes Playwright com API simulada e oito fluxos com API real em 320 e 1280 px. As capturas de formação, treino, replay e estado sem trio foram revisadas em 320, 390, 768, 1280 e 1440 px. `test/pvp-match.test.ts` cobre recursos iniciais, equipamento, ordem por posição, diferença de nível sem normalização, validações, imutabilidade, determinismo, trace, espelhamento de lados, empate no prazo e as 20 composições de referência nos níveis 1 e 30. `apps/api/test/arena.integration.ts` cobre propriedade, revisão e concorrência da formação, snapshots com build PvP e equipamento, ausência de efeitos sobre PvE e economia, privacidade do replay, idempotência, intervalo sob concorrência, retenção e personagem excluído. Numa execução completa da suíte, `replay do último combate` falhou por tempo em duas larguras e passou na seguinte. A falha também ocorre com o `ReplayView` anterior: em 4x, o replay de teste termina antes do clique em "Ir ao resultado". A replicação das 20 composições em PvP fica na M3.07.

### M3.06 — Interfaces de estratégia, equipamento, mapa e tutorial

**Concluída em 17/12/2026 (D-341).** Sem validação com jogadores externos por ora, o critério de aceite passa a ser a cobertura automatizada dos fluxos principais em desktop e mobile com capturas revisadas, já registrada nas verificações abaixo (30/11 e 01/12) e nos cortes posteriores.

**Estado em 30/11/2026.** Interfaces implementadas e verificadas com testes automatizados e revisão de capturas. O critério de aceite exige validação com usuários em desktop e mobile, ainda não realizada; a tarefa continua aberta até essa rodada.

- **Mapa (D-222).** A tela Expedições abre com um mapa em pixel art (SVG gerado em `apps/web/src/content/world-map.ts`) e um marcador por localidade, com os personagens em atividade sobre cada uma. O marcador abre um diálogo adaptativo com grupo, nível mínimo, recompensas, duração, envio de personagem (passo seguinte reutiliza `ActivityStartForm`) ou formação do trio, encontros e chances de drop. `GET /activities/locations` passa a publicar `encounters`, derivados da definição versionada do executor (`describeEncounters` em `apps/api/src/activities/pve-runner.ts`): monstros e níveis, XP, faixa de ouro e drops por vitória. Nas expedições, `chanceBps` é a parcela truncada do peso do encontro; na dungeon, as etapas vêm em ordem fixa, com `stage`, `boss` e XP zero (D-290). Drops de 100% aparecem como garantidos (seção 13.5).
- **Estratégia (D-220, D-221).** A aba Habilidades agrupa o catálogo nos três caminhos da classe, em três colunas quando o painel tem ao menos 42rem e empilhado abaixo disso. Cada habilidade mostra tipo, nível exigido, rank em texto e em marcadores e em quais configurações está equipada. A configuração de combate mostra a ordem de ações com condições, os contadores 3/1 de ativas e suprema e os dois espaços de passivas.
- **Equipamento (D-218).** Inventário em grade e comparação já existiam; os blocos de equipamento passam a listar os modificadores.
- **Tutorial inicial.** A tela Início traz o guia Primeiros passos (recrutar, expedição, atributos, habilidade, trio, dungeon, arena) e o estado da equipe. Cada passo é concluído pelo estado confirmado da conta, sem regra nova nem recompensa (`apps/web/src/tutorial.ts`). O navegador guarda só os passos já concluídos e a preferência de ocultar o guia; sem armazenamento, o progresso é recalculado.
- **Guia do jogo.** A rota autenticada `/guia` reúne as funcionalidades implementadas em seções com links diretos. O índice filtra por título, texto e palavras-chave sem exigir acentos. A navegação lateral e o menu Mais no celular dão acesso ao guia. A seção da arena ranqueada explica que a modalidade depende de ativação.

**Primeiro corte de interface, 06/12/2026.** O Acampamento substitui o painel inicial: local da atividade ou cena da fogueira, elenco, resultado confirmado e ação contextual antecedem o tutorial e o Diário de missões. A navegação principal prioriza Acampamento, Mundo, Heróis, Bolsa e Arena; o Mundo oferece acesso à Capital e às Profissões. Sem alterações nos endpoints, nas regras de simulação ou na persistência do progresso.

**Segundo corte de interface, 06/12/2026.** A Arena usa quadros de frente, meio e retaguarda para visualizar as formações sem alterar como são salvas. Heróis mostra a companhia com retratos e estado de atividade; na ficha, os espaços de equipamento cercam o retrato quando há largura e ficam em grade abaixo nas telas estreitas. A Bolsa usa espaços compactos e mantém detalhes, comparação e ações no diálogo do item. Os rótulos Heróis e Bolsa não alteram as rotas.

**Grade de habilidades da ficha, 21/12/2026.** A aba mostra as três especializações e todas as habilidades da classe juntas, com ícones próprios, tipo Ativa/Passiva/Suprema, indicação de aprendida e rank. O ponteiro ou foco abre uma prévia; clicar ou tocar abre efeito, requisitos e a ação de aprendizado ou aprimoramento com confirmação de custo. Configuração de combate e Redefinir habilidades ficam acessíveis separadamente. Sem alterações em progressão, requisitos ou builds salvas.

**Comparação de equipamento da equipe, 21/12/2026.** Abrir uma peça pelos Drops ou pela Bolsa mostra o equipamento do mesmo espaço de cada herói, mesmo se a nova peça não atende ao nível ou à classe. A consulta não modifica a equipe, e a comparação usa as instâncias da Bolsa, não os bônus genéricos do catálogo.

**Lista de equipamentos por espaço na ficha, 21/12/2026.** A peça atual permanece separada das opções livres. Antes de paginar, a lista prioriza itens equipáveis, depois as peças bloqueadas só pelo nível e, por fim, as incompatíveis com a classe; dentro de cada grupo, vem a maior raridade. Hover e foco mostram uma prévia, clique ou toque abre a comparação completa e equipar continua sendo uma ação explícita.

**Ambiente de combate, 06/12/2026.** A cena compartilhada em Phaser compõe a pintura, luz e sombra de fundo, partículas distantes, atores e folhagem periférica. O ritmo é visual: em combate ao vivo continua entre ondas; no replay deriva do tempo exibido e congela junto com a pausa. A preferência de movimento reduzido desativa essas camadas, e o modo simplificado não monta o canvas. Reaproveita os PNGs atuais e não muda a simulação ou os contratos.

**Locomoção de combate, 07/12/2026.** Os combatentes não flutuam em torno da formação quando estão parados. As classes com arte estática alternam o apoio dos pés a partir da distância percorrida, usando as texturas já equipadas. Paladino e Lobo mantêm suas folhas de animação; o Mago mantém o rig quando habilitado. A cena ao vivo preserva os integrantes do trio também durante busca e recuperação, antes dos eventos da próxima onda. Sem mudanças no motor, no tempo confirmado dos impactos ou nas recompensas. Passaram 16 testes unitários de replay e 95 testes Playwright em cinco larguras, incluindo verificação de composição das pernas e de repouso da formação no Covil.

**Investidas em trio, 16/12/2026.** As laterais avançam por fora da frente. A pose de ataque tem prioridade no contato, com 64 ms de sustentação e recuo gradual. O rastro curto respeita movimento reduzido. Absorções totais na janela visual de 780 ms aparecem agrupadas por alvo. Apenas apresentação, sem alterar a ordem dos eventos. Passaram 32 testes unitários da web e 95 casos Playwright de atividade, trio, ambiente e guia nas cinco larguras. Capturas do Covil com três lobos e do replay com escudos em `trio.spec.ts` e `activity.spec.ts`.

**Estocada do Ladino, 18/12/2026.** No Covil, o Ladino da retaguarda podia golpear na pista do lobo de cima enquanto o lobo central recebia o dano. A estocada agora acompanha o alvo em movimento, contorna a frente e mantém o brilho junto à lâmina. As barras de vida passam atrás das silhuetas. A trajetória, o alcance em pixels e a duração do brilho são ajustes visuais experimentais. O instante e o resultado do ataque continuam definidos pelo motor. Evidências em `apps/web/src/replay/choreography.test.ts` e `apps/web/e2e/trio.spec.ts`. Passaram o build com typecheck da web, 65 testes unitários e 205 casos Playwright com API simulada em cinco larguras de 320 a 1440 px. Capturas do contato revisadas nas cinco larguras. O lint mantém o aviso anterior em `test/body-art-v2.test.ts`.

**Golpe pesado, investida e esquiva, 18/12/2026.** O Guerreiro prepara o corte alto e sustenta o impacto. O Paladino projeta o Escudo de madeira equipado e usa o gesto anterior quando está sem escudo. O Ladino desvia de ataques diretos com `hit: false`, preservando a mira original e a prioridade da própria estocada. Movimento reduzido desativa o passo de esquiva e os rastros. Os tempos, alcances e ângulos são ajustes visuais experimentais. Sem mudança no motor, nos itens ou nas habilidades. Passaram o build com typecheck da web, 91 testes de web e arte e 225 casos Playwright com API simulada entre 320 e 1440 px. O lint mantém o aviso anterior em `test/body-art-v2.test.ts`. Evidências em `apps/web/src/replay/hero-motion.test.ts`, `choreography.test.ts` e `apps/web/e2e/hero-motion.spec.ts`.

**Conjuração e tiro com arco, 18/12/2026.** O Mago e o Clérigo concentram luz na arma ou na mão. A cura aparece no alvo conforme o valor confirmado. O Arqueiro puxa a corda dos três arcos v2, solta a flecha e acompanha o recuo. Movimento reduzido desativa o brilho da preparação. Os ângulos, a trajetória e a duração dos efeitos são ajustes visuais experimentais, sem mudanças no motor ou no instante do impacto. Passaram o build com typecheck da web, 99 testes de web e arte e 195 casos Playwright com API simulada. Revisadas as capturas do Covil e de preparação e soltura em 320, 390, 768, 1280 e 1440 px. Evidências em `apps/web/src/replay/hero-motion.test.ts`, `apps/web/e2e/hero-motion.spec.ts` e `apps/web/e2e/trio.spec.ts`. Permanecem os avisos de variável sem uso em `test/body-art-v2.test.ts` e de tamanho do pacote da cena no Vite.

**Reações aos golpes, 18/12/2026.** Primeira etapa da [apresentação de combate](arte/direcao-dos-sprites.md#animações-de-combate). O alvo reage conforme a direção e o tipo do golpe direto. O crítico sustenta brevemente a pose do alvo. O bloqueio produz faíscas na guarda. O dano periódico e a absorção total preservam seus próprios sinais. A primeira versão afastou o lobo da adaga em 1 a 2 px além do limite no teste do Covil. A correção limita o recuo numa troca simultânea e mantém a verificação de contato original. Tempos, cores e distâncias experimentais, sem alteração do motor ou do relógio do replay. Evidências em `apps/web/src/replay/battle-feedback.test.ts`, `apps/web/e2e/hit-reaction.spec.ts` e `apps/web/e2e/trio.spec.ts`. Passaram o typecheck da web e 107 testes de web e arte. O build da web e os 220 casos Playwright com API simulada passaram. Capturas de impacto e do Covil revisadas em 320, 390, 768, 1280 e 1440 px. Permanecem os avisos anteriores de lint e tamanho do pacote da cena. A próxima etapa visual proposta é a movimentação em trio.

**Continuação das animações, 21/12/2026.** As etapas 2 a 6 ficam na apresentação: rotas e retornos no trio, assinaturas das 18 supremas e efeitos nos alvos confirmados, repouso por espécie ou classe, queda por anatomia e resposta do terreno a impactos simultâneos. Não alteram regras, formações salvas, dados dos replays nem duração dos contatos. As assinaturas de habilidades comuns não foram redesenhadas neste corte.

**Validação da continuação.** Passaram typecheck e build da web, lint dos arquivos de replay, Guia e testes focados, 82 testes Vitest, três testes do harness e 195 testes Playwright com API simulada em 320, 390, 768, 1280 e 1440 px. Com a API real e PostgreSQL de testes, os seis fluxos de Arena, Covil e primeiro ciclo passaram em 320 e 1280 px. Os testes da cena cobrem convergência e retorno, ponto da queda igual no avanço direto e na reprodução, suprema confirmada no mesmo instante do nocaute da fonte, repouso com os pés ancorados, efeitos simultâneos e movimento reduzido. Capturas de referência conferidas em celular e desktop. O build ainda avisa sobre tamanho dos pacotes.

**Correção do flanco do Ladino, 21/12/2026.** No meio e na retaguarda, a estocada mantém a passada de aproximação e recuo sob a pose do ataque, com apoio dos pés no contato. A entrada ou saída da janela de um contra-ataque deixou de trocar instantaneamente o lado da aproximação. Sem mudanças no motor. Passaram o typecheck web, 82 testes focados de unidade/arte e 140 testes de navegador nas cinco larguras, incluindo as duas posições, Covil, Arena e encaixe dos equipamentos.

**Fechamento da direção de combate, 21/12/2026.** As 24 ativas comuns receberam marcas distintas de preparação, movimento e resolução. Os eventos do replay continuam sendo a fonte dos alvos, danos, curas, barreiras e aflições; passivas não ganham lançamento. No Covil ao vivo, a cena mantém até 400 ms de margem no fluxo parcial com Ladino no meio ou na retaguarda para não pular a corrida antes de um contato recém-recebido. Ao confirmar o fim, a cena chega ao resultado e libera a próxima onda. O plano específico foi consolidado na [direção de arte](arte/direcao-dos-sprites.md#animações-de-combate). Passaram typecheck e build da web, 96 testes focados de unidade/arte e 160 testes Playwright nas cinco larguras, incluindo as seis classes, movimento reduzido e a transição do Covil ao vivo.

**Formação só na entrada, 21/12/2026.** A apresentação reconstrói as posições do encontro pelo trace. Combatentes corpo a corpo permanecem engajados entre ataques e se reposicionam a partir do ponto atual se o alvo mudar; ataques à distância e conjurações não forçam a volta ao slot inicial. A formação salva, a escolha de alvos, o motor, os resultados e o formato do replay permanecem iguais. A cena ao vivo reserva a antecipação de todos os combatentes em parciais e exibe todos os eventos confirmados no desfecho. Regras de arte em [Animações de combate](arte/direcao-dos-sprites.md#animações-de-combate).

**Golpe final nas expedições contínuas, 21/12/2026.** Como o encontro seguinte pode começar no mesmo instante, a consulta de cena pode informar o índice do encontro solo que o jogador acompanhava. Se o desfecho desse mesmo encontro ainda for recente, a API entrega os eventos confirmados, mesmo quando outra consulta já liquidou as recompensas. O palco conclui o impacto e a queda antes de mostrar o próximo encontro. O modo simplificado e a primeira consulta ao reabrir a aba não pedem esse desfecho. Sem mudanças no relógio do motor, no balanço de combate ou nas recompensas.

**Validação do engajamento.** Passaram o typecheck da web, 115 testes focados de unidade e arte, 220 cenários de navegador nas cinco larguras e quatro fluxos de Arena/Covil com API real e PostgreSQL de testes. Há cobertura para o segundo golpe sem volta à formação, troca de alvo, cura/conjuração do Clérigo, rajadas do Arqueiro e Mago, avanço entre parciais, instante zero e salto para o resultado após a queda.

**Gestos por classe, 16/12/2026.** A cena Phaser usa 16 poses articuladas por classe (sete de ataque, seis de conjuração e três de reação). A mão segue o ombro e a arma gira no punho. A capa do Paladino foi completada atrás do braço móvel. O disparo do Arqueiro e do Mago antecede o impacto confirmado em 270 ms. Os quadros são calculados pelo cursor com os sprites equipáveis, inclusive sem itens. Passaram 59 testes de web e arte e 130 casos Playwright em cinco larguras. A comparação com e sem equipamento fica em `e2e/hero-motion.spec.ts`. O recorte não inclui novas folhas de monstros nem gestos exclusivos por habilidade.

**Monstros em combate, 16/12/2026.** As 14 criaturas usam 13 folhas de 23 quadros. Os dois lobos compartilham a folha. O cursor do Phaser seleciona passo, preparação, golpe, reação e queda. As criaturas espectrais lançam projéteis e se dissipam. O instante confirmado da derrota fixa a posição da queda mesmo durante a investida. Nenhuma alteração na simulação. Passaram 70 testes de arte e web e 175 casos Playwright em cinco larguras, incluindo os duelos de `monster-motion.spec.ts`, o Covil ao vivo, a pausa do replay e o modo simplificado. As prévias usam dados de teste.

**Efeitos de habilidades, 17/12/2026.** A projeção pública dos combates em PvE e Arena sinaliza as 18 supremas pelo catálogo e publica o início e o fim de veneno, queimadura e congelamento confirmados. As extensões são opcionais para a leitura de replays antigos. O Phaser usa o cursor para exibir os estados, o selo da classe, a queda do Meteoro, o crítico e a cura. A aplicação sobreposta mantém um sinal por tipo e alvo até a última remoção. O motor e as liquidações permanecem inalterados. Passaram o build do workspace, os 43 testes focados de web e replay e os 205 casos Playwright de combate, Arena e guia em cinco larguras. A revisão final do Meteoro passou nas cinco larguras. Evidência em `test/replay-afflictions.test.ts` e `apps/web/e2e/combat-signals.spec.ts`. A suíte completa teve 778 aprovações e oito falhas reproduzidas no commit de partida em `test/pve-encounter-duration.test.ts` e `apps/api/test/region2-activity.test.ts`. O typecheck da raiz continua bloqueado por TS1543 em `test/armor-art.test.ts`.

**Impactos e conclusão de dungeon, 17/12/2026.** O Phaser usa o cursor do encontro para faíscas, partículas de queda e deslocamentos de até dois pixels por 128 ms em impactos diretos pesados ou críticos. A API sinaliza `dungeonCleared` somente ao confirmar vitória na etapa final. A comemoração dos sobreviventes ocupa até 1,6 s após o golpe, sem alterar o tempo do motor. Movimento reduzido preserva a faixa estática. A validação inclui a sequência real de quatro etapas em `test/replay-victory.test.ts`, o impulso em `battle-feedback.test.ts` e o fluxo ao vivo e em replay em `dungeon-victory.spec.ts` nas cinco larguras. Permanecem as oito falhas anteriores em `pve-encounter-duration` e `region2-activity` e o erro TS1543 em `armor-art.test.ts`.

**Luz e reação dos cenários, 17/12/2026.** As seis localidades têm feixes sob as copas ou luz localizada e partículas nas ruínas, na cripta e no carvalho. O Phaser projeta as silhuetas equipadas e desloca a vegetação nas bordas conforme a distância ao impacto. Os efeitos respeitam movimento reduzido e pausa. Validação da web com build, typecheck, lint com aviso anterior e 48 testes focados. No Playwright, 249 de 250 passaram inicialmente. Após sincronizar a troca de preferência com o evento do navegador, os 30 casos de iluminação passaram duas vezes nas cinco larguras. Capturas revisadas de 320 a 1440 px. Sem alteração no motor.

**HUD de combate, 18/12/2026.** Expedições, dungeons e replays de PvE e Arena usam `CombatFrame.vue` com o cenário em tela cheia. Os controles ficam nas bordas e a formação, os itens e o balanço abrem em Detalhes sem reduzir o campo. PV expande os valores exatos. O modo simplificado mantém os valores visíveis sem montar o Phaser. O enquadramento em retrato reserva as laterais para a entrada dos dois lados e para os avisos de impacto. As profissões mantêm a moldura anterior. Sem mudanças no motor, nas recompensas ou na arte. Passaram o typecheck da web, 62 testes unitários da web, 325 casos Playwright com API simulada e quatro fluxos com API e banco de testes (`trio` e `vertical-slice`, 320 e 1280 px). Capturas revisadas em 320, 390, 768, 1280 e 1440 px e no formato panorâmico de 1470 × 716. Evidência em `apps/web/e2e/trio.spec.ts`, `activity.spec.ts`, `activity-loot.spec.ts` e `apps/web/src/replay/choreography.test.ts`.

**Cenas de profissões, 07/12/2026.** Os oito ofícios usam pinturas próprias: mina, área de corte, horto e cinco oficinas. O braço do sprite equipado e a ferramenta compartilham a mesma animação; há gestos e efeitos de contato por ofício. Na fabricação, a bancada acompanha a receita da fila que contém a primeira unidade não confirmada. O tempo do ciclo de coleta é sinalizado como estimativa; contagens, reserva e resultado continuam confirmados apenas pelo servidor. Não há replay, canvas de combate ou consultas novas de andamento. A preferência de movimento reduzido desativa as animações da cena.

**Balanço e drops ao vivo, 07/12/2026.** O painel lateral de equipe dá lugar aos 30 drops PvE mais recentes; em telas menores, o botão Drops abre um diálogo adaptativo e novos itens recebem aviso. O histórico lê movimentos de inventário confirmados, exclui devoluções de reservas e conserva a identidade da instância após venda ou reciclagem. A comparação usa a peça exata ainda na Bolsa, mostra os bônus atuais por espaço e abre a ficha sem alterar o equipamento. Durante o combate, a liquidação limitada por atividade atualiza o feed no servidor sem enviar todos os resultados acumulados. O Balanço do Covil mostra a etapa máxima, a última tentativa concluída, a primeira queda aliada confirmada, as poções usadas e reservadas no início e o equipamento mais raro identificado. Registros antigos identificam recortes parciais. Não houve mudança de chances, recompensas, snapshots históricos nem migração.

**Hipóteses experimentais.** Geografia, posições e terreno do mapa são ilustrativos e sem significado mecânico. A ordem e os textos dos passos do tutorial, o truncamento da parcela dos encontros e o limite de 42rem para as colunas são escolhas de interface experimentais, revisáveis quando houver jogadores (D-341). Raridades não existem no catálogo e não foram exibidas.

**Verificação em 30/11/2026.** Passaram typecheck, lint, build, `db:check`, 296 testes do workspace (incluindo `apps/web/src/tutorial.test.ts`), 155 testes Playwright com API simulada nas cinco larguras (`e2e/world.spec.ts`, `e2e/home.spec.ts` e `e2e/skills.spec.ts` novos ou ampliados) e oito fluxos com API real em 320 e 1280 px. As capturas do mapa, dos diálogos de localidade e dungeon, do tutorial, das habilidades e do inventário foram revisadas em 320, 390, 768 e 1280 px. Com PostgreSQL, 43 de 44 testes passaram; `apps/api/test/pve-activity.integration.ts` e `vertical-slice-flow.integration.ts` cobrem a nova projeção das localidades. O teste da arena `treino usa snapshots reais…` falha só na suíte completa, porque compara `game.character_resources` de todas as contas enquanto outros arquivos rodam em paralelo; isolado, o arquivo passa.

**Verificação do Guia do jogo em 01/12/2026.** Passaram typecheck web, lint, 337 testes do Vitest, os três testes do harness e os 195 testes do Playwright com API simulada, com build Vite antes da suíte. `apps/web/e2e/guide.spec.ts` verifica menu, links diretos, foco, busca e ausência de rolagem horizontal. As capturas do índice e da busca foram revisadas em 320, 390, 768, 1280 e 1440 px. A validação com jogadores continuava pendente na M3.06 nesta data; D-341 a retirou em 17/12/2026.

### M3.07 — Simulações com seis classes

**Ferramentas em 30/11/2026.** O simulador ganhou dois relatórios e perfis de build para as atividades. Todos usam o Game Engine com os mesmos executores da API e a derivação `simulator-activity-seed-v1`.

```sh
pnpm --silent --filter @medieval-rpg/simulator start --activity solo-career --hours 24 --session-minutes 60 --profile planned --variant 1 --seed m3.07-solo --runs 0
pnpm --silent --filter @medieval-rpg/simulator start --activity solo-career --hours 1 --profile planned --variant 1 --seed m3.07-encounters --runs 200
pnpm --silent --filter @medieval-rpg/simulator start --activity pvp-matrix --level 10 --runs 50 --profile planned --variant 1 --seed m3.07-pvp
pnpm --silent --filter @medieval-rpg/simulator start --activity dungeon-vs-solo --level 8 --profile planned --variant 1 --seed m3-dungeon
```

- **Perfis** (`apps/simulator/src/builds.ts`). `reference` repete a M3.04 e o adversário da arena: três ativas de rank 1, sem pontos livres nem equipamento. `planned` gasta os pontos do nível. Aprende primeiro as ativas incondicionais, depois as condicionais, as duas passivas da variante e a suprema a partir do nível 7. Os pontos restantes sobem as ativas em rodízio. Os pontos livres seguem a proporção do crescimento da classe. `equipped` acrescenta as botas, o amuleto e o elmo permitidos no nível. As variantes 1 a 3 são as builds `pve-mvp-build-<classe>-<n>` da M3.02, com a suprema na primeira prioridade.
- **`solo-career`** simula cada classe desde o nível 1 em expedições consecutivas de Campos Verdes (`pve-activity-0.1.0-experimental.6`). Cada sessão recomeça com XP, HP e MP da anterior e com a build do nível atual. Uma morte encerra a sessão e a seguinte começa no mesmo instante, com a recuperação do motor. Com `--runs` acima de zero, o relatório amostra encontros isolados com recursos cheios nos níveis 1, 4, 7 e 10.
- **`pvp-matrix`** executa os 20 × 20 pares ordenados de trios sem classe repetida com as regras `pvp-training-0.1.0-experimental.1`. Cada composição joga como atacante e como defensora contra todas, incluindo o espelho, com semente própria por par e partida. As classes ocupam frente, meio e retaguarda na ordem do catálogo. O relatório traz vitórias, empates por prazo e por eliminação mútua, pontuação esperada, duração, parcela de controle e métricas por classe.
- **`dungeon-vs-solo`** aceita `--profile` e `--variant`. Sem esses parâmetros, reproduz a tabela da M3.04 (2,00×, 1,98×, 1,92× e 14,4 runs por hora no nível 8).

**Progressão solo.** Foram 48 trajetórias de 24 horas, com sessões de 60 minutos e as sementes `m3.07-solo` e `m3.07-solo-validacao`. Cobriram as três variantes de `planned` e a variante 1 de `equipped`. As duas sementes chegaram aos mesmos níveis finais. Houve quatro mortes, uma em cada trajetória: Arqueiro (variante 2), Clérigo (variante 3), Clérigo (variante 1, validação) e Guerreiro (variante 3, validação). A tabela mostra o desvio de XP por hora em relação à média das classes, na semente principal.

| Classe | Nível final (v1 / v2 / v3 / equipado) | Horas até o nível 10 (v1) | XP/h v1 | XP/h v2 | XP/h v3 | XP/h equipado |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Guerreiro | 14 / 12 / 13 / 15 | 8 | +7,5% | **−23,2%** | −3,1% | +7,6% |
| Arqueiro | 14 / 13 / 13 / 14 | 8 | −1,4% | −10,6% | +3,9% | −5,0% |
| Mago | 15 / 14 / 14 / 15 | 7 | +19,0% | +13,8% | **+30,1%** | +14,9% |
| Ladino | 14 / 13 / 13 / 14 | 8 | −0,8% | −16,0% | −4,0% | −4,2% |
| Clérigo | 14 / 14 / 12 / 15 | 10 | +1,2% | +19,7% | −18,5% | +12,2% |
| Paladino | 13 / 14 / 13 / 13 | 11 | **−25,5%** | +16,2% | −8,4% | **−25,5%** |

Nos encontros isolados (200 por monstro, variante 1), todas as classes venceram de 97% a 100% no nível 1. A mediana ficou entre 7,1 e 12,0 s, e o Clérigo perdeu em média 71% do HP contra o Javali. A partir do nível 7, Arqueiro e Ladino derrotam o Lobo com mediana de 1,2 a 1,6 s. No nível 10, todas as medianas ficam entre 1,2 e 7,9 s, porque os monstros de Campos Verdes têm nível fixo.

**Efeito da suprema no solo.** Nível 8, 12 horas, semente `m3-dungeon`, variante 1, ouro por hora em Campos Verdes:

| Classe | Referência | Planejada | Sem suprema | Suprema por último |
| --- | ---: | ---: | ---: | ---: |
| Guerreiro | 422 | 397 | 436 | 425 |
| Arqueiro | 545 | 391 | 586 | 583 |
| Mago | 616 | 477 | 821 | 821 |
| Ladino | 531 | 389 | 575 | 481 |
| Clérigo | 289 | 411 | 349 | 407 |
| Paladino | 394 | 289 | 557 | 458 |

**Matriz PvP.** Cada configuração teve 50 partidas por par ordenado, ou 20.000 partidas, sem falha técnica nem empate por prazo. A pontuação esperada vale 1 por vitória e 0,5 por empate. A média do lado atacante ficou entre 0,494 e 0,504 em todas as configurações.

| Configuração | p50 / p95 (s) | Empates | Controle | Pontuação mín.–máx. | Acima de 65% | Arqueiro, Mago e Ladino |
| --- | --- | ---: | ---: | --- | ---: | ---: |
| Referência, nível 10 | 11,9 / 23,7 | 1,7% | 1,2% | 0,10–0,88 | 5 | 0,83 |
| Referência, nível 30 | 7,7 / 18,3 | 1,8% | 1,2% | 0,08–0,91 | 5 | 0,76 |
| Planejada v1, nível 10 | 7,9 / 21,7 | 1,7% | 1,0% | 0,12–0,84 | 4 | 0,82 |
| Planejada v1, nível 10, validação | 7,9 / 21,7 | 1,9% | 1,0% | 0,12–0,86 | 4 | 0,81 |
| Planejada v2, nível 10 | 6,8 / 11,9 | 2,8% | 4,5% | 0,12–0,88 | 5 | 0,53 |
| Planejada v3, nível 10 | 8,6 / 17,8 | 1,1% | 0,9% | 0,07–0,96 | 5 | 0,44 |
| Planejada v1, nível 30 | 5,0 / 13,8 | 2,5% | 0,8% | 0,11–0,78 | 7 | 0,69 |
| Equipada v1, nível 10 | 12,3 / 29,0 | 1,2% | 1,2% | 0,08–0,82 | 5 | 0,78 |

A semente principal foi `m3.07-pvp` e a de validação, `m3.07-pvp-validacao`. A última coluna é a única composição sem Guerreiro, Clérigo ou Paladino. A pontuação média das composições que incluem cada classe foi:

| Configuração | Guerreiro | Arqueiro | Mago | Ladino | Clérigo | Paladino |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Referência, nível 10 | 0,58 | 0,64 | 0,53 | 0,49 | 0,33 | 0,42 |
| Planejada v1, nível 10 | 0,47 | 0,62 | 0,61 | 0,47 | 0,47 | 0,36 |
| Planejada v2, nível 10 | 0,37 | 0,46 | 0,44 | 0,63 | 0,62 | 0,49 |
| Planejada v3, nível 10 | 0,67 | 0,61 | 0,38 | 0,45 | 0,38 | 0,50 |
| Planejada v1, nível 30 | 0,58 | 0,58 | 0,57 | 0,48 | 0,43 | 0,36 |

As composições dominantes mudam com a variante. Na v1, Arqueiro, Mago e Clérigo chegou a 0,84. Na v2, Ladino, Clérigo e Paladino chegou a 0,88. Na v3, Guerreiro, Arqueiro e Paladino chegou a 0,96. Na referência e na v1, nos níveis 10 e 30, ao menos duas das três piores composições reúnem Clérigo e Paladino, com pontuação de 0,08 a 0,26. Nas respostas a cura e barreiras (v1, nível 10), o Clérigo curou 16,9 HP/s e o Paladino absorveu 3,1 de dano por segundo. Os demais absorveram até 2,0. O controle ocupou no máximo 4,9% do tempo dos combatentes. As métricas do motor não separam esquivas de erros e, por isso, a evasão não foi medida isoladamente.

**Dungeon com builds.** Nível 8, 12 horas, semente `m3-dungeon`:

| Perfil | Ouro | Itens | Runs por hora | Ouro por composição | Composições com run fracassada |
| --- | ---: | ---: | ---: | --- | ---: |
| Referência | 2,00× | 1,98× | 14,4 | 1,24×–2,98× | 4 |
| Planejada v1 | 3,49× | 3,46× | 21,4 | 2,34×–4,19× | 0 |
| Equipada v1 | 3,57× | 3,53× | 22,7 | 3,04×–4,05× | 0 |

**Triagem.** Nenhuma falha técnica ocorreu em 160.000 partidas PvP, 48 trajetórias solo e 60 atividades de dungeon. Os problemas abaixo são de balanceamento. As correções alteram coeficientes e conteúdo e dependem de decisão antes de uma nova versão.

| # | Severidade e destino | Problema | Evidência | Encaminhamento proposto |
| --- | --- | --- | --- | --- |
| 1 | Alta; bloqueia a M4.04 | Partidas PvP muito curtas | p50 de 5,0 a 12,3 s e p95 de até 29 s, ante a referência de 30 a 90 s. O nível 30 encurta as partidas. | Decidir a durabilidade no PvP, por exemplo com um multiplicador de HP ou mitigação própria da arena. Recalibrar com esta matriz antes da arena ranqueada. |
| 2 | Alta; bloqueia a M4.04 e a M4.05 | Composições dominantes | De 4 a 7 composições acima de 65% em todas as configurações; pontuação de 0,07 a 0,96. A variante de build troca quem domina. | Calibrar supremas e passivas por classe contra a matriz. Repetir v1 a v3 e a referência com duas sementes. |
| 3 | Alta; calibração da Alpha | A suprema na primeira prioridade piora o solo | No nível 8, a build com suprema rende de 32% a 48% menos ouro por hora que a mesma build sem ela para Arqueiro, Mago, Ladino e Paladino, e de 23% a 28% menos que a referência. O Clérigo ganha com Milagre Divino condicional. | Decidir entre reduzir o custo percentual de mana das supremas e orientar a ordem ou a condição na interface. Também cabe mudar a build planejada. |
| 4 | Média; M4.07 | Dispersão solo acima de 20% | Paladino −25,5% (v1 e equipada), Guerreiro −23,2% (v2), Mago +30,1% (v3). Clérigo de −18,5% a −19,8% (v3). | Ajustar dano e sustentação por classe junto à economia, mantendo a viabilidade solo. |
| 5 | Média; M4.07 | A razão de D-292 depende das builds | 2,00× com referência; 3,49× com a planejada e 3,57× com a equipada, no nível 8. | Recalibrar a meta com builds representativas antes da simulação econômica. |
| 6 | Baixa; M4.06 | Encontros comuns curtos com níveis altos | Medianas de 1,2 a 1,6 s para Arqueiro e Ladino a partir do nível 7, ante a referência de 5 a 20 s. | Resolver com as regiões e monstros de nível maior da M4.06. |

Os demais indicadores ficaram dentro das referências do plano. O controle médio ficou abaixo de 25%. Os empates ficaram entre 1,1% e 2,8%, todos por eliminação mútua, abaixo de 5%. Os lados ficaram simétricos, e as seis classes chegaram ao nível 12 ou mais em 24 horas de expedições solo.

**Hipóteses experimentais.** A ordem de aprendizado, a distribuição proporcional dos pontos livres e a formação na ordem do catálogo são hipóteses da simulação. Também são hipóteses a suprema na primeira prioridade, as sessões de 60 minutos com reinício imediato e o equipamento completo. Não são recomendações de build nem regras do jogo. O nível de PvP de referência (10 e 30) não representa a população de jogadores.

**Verificação em 30/11/2026.** Passaram typecheck, lint, build e 305 testes do workspace. `test/six-classes.test.ts` cobre pontos e ranks monotônicos nos níveis 1 a 40 e a distribuição dos pontos livres. Cobre também o equipamento por nível, a equivalência entre a referência e o adversário da arena e a progressão solo reproduzível. Inclui ainda encontros isolados, a conservação da pontuação na matriz 20 × 20, a comparação da dungeon com perfis e as validações do CLI. Em Node.js 26, cada matriz de 20.000 partidas levou de 40 a 54 s. Cada conjunto de seis trajetórias de 24 horas levou de 27 a 35 s.

### M3.08 — Patamar inicial de equipamentos e arma inicial

D-294 concede a cada personagem novo a arma inicial da classe como instância real do inventário, já equipada na mão principal: Espada de treino, Arco de treino, Cajado de aprendiz, Adaga de treino, Maça de acólito e Maça de iniciado. A criação adquire o lock econômico da conta e registra a operação `assets`/`starter-weapon`, com o ID do personagem como chave, a concessão e o equipamento. A migração `0010_starter_weapons` aplica a mesma operação, com a mesma impressão digital, aos personagens ativos sem arma. Ela não altera as revisões das builds, porque o perfil de combate não muda. Sem arma equipada, o ataque básico continua usando o perfil da arma inicial.

O catálogo `inventory-0.1.0-experimental.4` (`gearInventoryContent`, agora `currentInventoryContent`) mantém as definições anteriores e acrescenta 25 itens de raridade Comum. São eles:

- as três armas iniciais que faltavam;
- seis armas de patamar 2 no nível 6: Machado de ferro, Espada longa de ferro (Guerreiro e Paladino), Arco de caçador, Cajado rúnico, Adaga de aço e Maça de ferro (Clérigo e Paladino);
- o Escudo de madeira (Guerreiro e Paladino, nível 6);
- armaduras pesada, leve e de tecido para cabeça, peito, pernas e pés, nos níveis 2 a 4;
- Anel de cobre, Pingente de presa de javali e Anel de prata, universais.

Com isso, cada classe tem pelo menos duas armas e peças para todos os slots, exceto a mão secundária, até o nível 6. O comportamento de duas mãos segue indefinido, por isso o escudo é restrito a classes de armas de uma mão.

`mvp-gear.ts` define o conteúdo `0.1.0-experimental.11`, com os perfis das armas novas. Habilidades restritas a uma arma inicial aceitam a arma da mesma família: arco, adaga e cajado. As novas regras são `pve-activity-0.1.0-experimental.8` em Campos Verdes, `pve-dungeon-0.1.0-experimental.2` no Covil das Presas e `pvp-training-0.1.0-experimental.2` na arena. Campos Verdes passa a dropar armaduras de patamar 1, anel e colar. O Covil acrescenta armaduras na terceira etapa e armas de patamar 2, escudo e anel no chefe. O executor anterior do Covil fica aposentado e só liquida e reproduz runs existentes. A arena reproduz treinos antigos pela versão gravada. Os exports anteriores usados pela M3.07 (`mvpDungeon*`, `fangDen`, `greenFields`, `mvpAlpha*`, `mvpArenaTraining`, `dungeonInventoryContent`) não mudaram.

**Hipóteses experimentais.** Atributos, níveis mínimos, perfis das armas e chances de drop são experimentais. Na medição de referência (builds de referência, 30 expedições de 12 h no nível 4 e 10 dungeons de 12 h no nível 8), o resultado foi de 0,99 equipamento por personagem-hora na expedição e 1,80 na dungeon. Calibrar o valor e a proporção junto à M4.07 e à revisão de D-292. A compatibilidade de habilidades por família de arma, a raridade nas instâncias e a arte própria das armas novas continuam pendentes. As armas de patamar 2 reutilizam o desenho da família no sprite.

**Verificação em 30/11/2026.** Passaram typecheck, lint (biome), build e 313 testes do workspace, inclusive `test/gear-content.test.ts`. Esse teste cobre a validação do conteúdo, das localidades e da arena, as armas iniciais e a preservação dos catálogos e das versões anteriores. Cobre também a cobertura de slots por classe, as famílias de armas, as armas de patamar 2 em expedição e dungeon e os rótulos da interface. Os 46 testes com PostgreSQL passaram duas vezes seguidas. Eles incluem a concessão nas seis classes, a devolução ao excluir o personagem e a migração aplicada a um personagem sem arma, com a impressão digital da criação. Passaram 155 testes do Playwright com a API simulada. Com a API real, os oito fluxos passaram, mas o fluxo `vertical-slice` em 1280 px só passou isolado. Na execução conjunta, ele esbarra no limite de tentativas de login ("Muitas tentativas seguidas").

#### Pendências resolvidas em 30/11/2026

Após a primeira entrega, D-295 a D-297 fecharam as pendências registradas acima. A regra de duas mãos, a restrição das habilidades por família e a raridade da instância deixaram de estar em aberto.

- **Mãos secundárias (D-295).** Entram a Aljava de couro (Arqueiro) e o Livro de encantamentos (Mago e Clérigo), ambos no nível 6 e com 3% de chance no chefe do Covil, como o escudo. O catálogo `inventory-0.1.0-experimental.4` passa a ter 27 itens novos. O Ladino segue sem mão secundária.
- **Famílias (D-296).** `WeaponProfile.family` e `SkillDefinition.allowedWeaponFamilies` entram em `game-types`. A validação recusa a restrição por ID e por família ao mesmo tempo, listas vazias e famílias sem arma no catálogo. `skillAcceptsWeapon` decide a compatibilidade. O conteúdo `0.1.0-experimental.11` troca a restrição por ID pela família da arma inicial. Essa versão ainda não tinha sido publicada nem commitada, por isso foi alterada no lugar. Os conteúdos anteriores continuam com `allowedWeaponIds` e o mesmo resultado, sem nova versão do motor. A API valida builds e descreve habilidades com `currentCombatContent` (`mvpGearContent`), e não mais com `mvpAlphaContent`. Antes disso, um Arqueiro com Arco de caçador não conseguiria salvar a build. `GET /characters/:id/skills` publica `allowedWeaponFamilies` e os IDs resolvidos. A interface descreve o requisito pela família ("Usa cajados").
- **Raridade (D-297).** A migração `0011_equipment_rarity` cria `equipment_rarity` e a coluna `rarity` (padrão `common`) em `equipment_instances`. As concessões gravam Comum explicitamente. O inventário publica a raridade. O cartão e o diálogo do item mostram o nome da raridade com a cor da seção 14C, em tokens `--color-rarity-*`.
- **Arte.** Machado de ferro, Espada longa de ferro, Cajado rúnico, Maça de ferro, Escudo de madeira e Livro de encantamentos ganharam sprites derivados da arte existente. `characterLayers` desenha a mão secundária à frente do corpo, na mão traseira dos três corpos.

**Pendências.** A aljava, o arco e a adaga só aparecem quando houver corpos de Arqueiro e Ladino. O rig Spine do Mago no replay continua mostrando o cajado de aprendiz para o Cajado rúnico e não desenha o livro. Ficam também em aberto a mão secundária do Ladino, o sorteio de raridade por fonte e os intervalos de modificadores por raridade.

**Verificação em 30/11/2026.** Passaram typecheck, lint (biome), build e 315 testes do workspace. Os 47 testes com PostgreSQL passaram três vezes seguidas, e `db:check` passou. Também passaram 155 testes do Playwright com a API simulada e os oito fluxos com a API real. A integração cobre um Arqueiro de nível 6 com Arco de caçador e aljava que aprende Disparo Preciso e salva a build PvE. O teste de arena aceitava só `[200, 409]` na corrida entre dois `configure`. Ele passou a aceitar também `[200, 200]`, que ocorre quando o pedido idempotente chega primeiro. As capturas do inventário e do diálogo de item foram revisadas em 320 e 1280 px.

#### Segunda rodada de pendências, 30/11/2026

D-298 e D-299 fecharam a mão secundária do Ladino e a raridade experimental.

- **Bolsa de venenos (D-298).** Mão secundária do Ladino no nível 6, só com chance de crítico e evasão, com 3% de chance no chefe do Covil. O catálogo `inventory-0.1.0-experimental.4` passa a ter 28 itens novos.
- **Sorteio de raridade (D-299).** `ActivityDrop` aceita `rarityWeights`, com cinco pesos em BPS que somam 10.000, e o motor só sorteia quando eles existem. Por isso, os executores anteriores mantêm a mesma sequência do PRNG. O batch ganha `equipmentDrops`, na mesma ordem de `equipmentGrants`, que continua servindo ao simulador e aos relatórios. A liquidação confere a correspondência e concede cada instância com a raridade sorteada. `applyAssetChanges` aceita um ID (Comum) ou `{ definitionId, rarity }`. Concessões Comuns mantêm a forma anterior da impressão digital, então as liquidações refeitas por executores antigos não entram em conflito.
- **Atributos por raridade.** `equipmentModifiers` aplica `rarityBonusBps` do catálogo (+15% por nível) aos modificadores da definição, truncando em direção a zero. O perfil de combate e o inventário usam os valores da instância. As armas de patamar 2 ganharam atributos base, para que a raridade também tenha efeito nelas.
- **Versões.** Os pesos e os atributos das armas entraram no lugar em `0.1.0-experimental.11`, `pve-activity-0.1.0-experimental.8`, `pve-dungeon-0.1.0-experimental.2` e `inventory-0.1.0-experimental.4`. Essas versões ainda não foram publicadas nem commitadas.
- **Arte.** Paladino, Arqueiro e Ladino ganharam corpos derivados do Guerreiro e deixaram de usar o corpo do Guerreiro como substituto. Arcos, adagas, Maça de iniciado, aljava (nas costas) e bolsa de venenos (na mão traseira) também ganharam sprites. O rig Spine do Mago, carregado só em avaliação, ganhou o Cajado rúnico e o slot `off-hand` com o livro.

**Pendências.** Modificadores aleatórios por instância, itens Lendários, sorteio no crafting e intervalos por raridade seguem para a Marco 4 (M4.01, M4.06 e M4.07). Lá também devem ser calibrados os pesos e o bônus junto com a economia. A taxa de equipamentos por personagem-hora medida na primeira rodada não mudou de expectativa, mas não foi remedida após o sorteio adicional.

**Verificação em 30/11/2026.** Passaram typecheck, lint (biome), build e 318 testes do workspace, entre eles `test/gear-content.test.ts` (sorteio determinístico, pesos inválidos, escala por raridade) e `test/mage-rig-assets.test.ts`. Os 49 testes com PostgreSQL passaram duas vezes seguidas, e `db:check` passou. A integração cobre uma concessão Rara com atributos ampliados no inventário e no personagem, a impressão digital legada das Comuns e a liquidação de uma atividade com drop Raro garantido. Também passaram 155 testes do Playwright com a API simulada e os oito fluxos com a API real. A captura do replay da arena mostra os corpos novos dos adversários de referência.

**Exibição dos drops em 01/12/2026.** Os resultados de expedição e dungeon mostram o nome e a cor da raridade do equipamento e agrupam a quantidade por definição versionada e raridade. A API associa a liquidação à concessão registrada nos movimentos de inventário, inclusive para liquidações anteriores, e usa o catálogo versionado para publicar os atributos e requisitos. O diálogo adaptativo de cada drop também está disponível no relatório offline. Em registros sem concessão correspondente, a interface preserva a quantidade registrada e indica que a raridade está indisponível. A integração em `apps/api/test/pve-activity.integration.ts` confere o drop Raro no resultado, no inventário e no relatório offline. `apps/web/e2e/activity-loot.spec.ts` cobre as duas telas nas cinco larguras de referência.

**Verificação da exibição.** Passaram typecheck, lint, build, 338 testes do workspace, 57 testes com PostgreSQL e 205 cenários Playwright com a API simulada. As capturas das duas telas foram revisadas de 320 a 1.440 px. Sete fluxos com a API real passaram na execução conjunta. O oitavo atingiu o limite de tentativas de login e passou em execução isolada.

## 6. Marco 4 — Beta interna

| ID / estado | Entrega | Critério de aceite |
| --- | --- | --- |
| M4.01 [x] | Oito profissões, coleta, crafting e filas (D-305 a D-310) | XP individual, receitas da conta, reservas e cancelamento devolvem somente insumos não consumidos |
| M4.02 [x] | Aprimoramento probabilístico até +10, reciclagem e NPCs | Sem perda de nível na falha; ouro/itens movimentados atomicamente |
| M4.03 [x] | Marketplace a preço fixo de materiais/equipamentos | Custódia, compra/cancelamento e taxa ajustável; evitar venda dupla, estoque negativo e replay de operação |
| M4.04 [x] | Arena ranqueada contínua, Elo, tentativas, matchmaking e limites defensivos | Uma partida pendente por conta; snapshots atuais; débito/resultado/Elo idempotentes; sem adversário elegível não consumir tentativa; recuperação após falha |
| M4.05 [x] | Rankings, títulos e emblemas competitivos | Critérios aprovados antes da implementação; sem temporadas/reset sazonal |
| M4.06 [x] | Conteúdo completo do MVP | Capital + 2 regiões, 8 comuns/4 elites/2 chefes, 1 dungeon Normal, 60 habilidades, 40–60 equipamentos-base, 20–40 receitas; missões introdutórias |
| M4.07 [ ] | Simulação econômica e balanceamento de PvE/PvP/idle; ativação da arena ranqueada | Medir emissão e remoção de ouro, oferta, demanda, consumo, preços e produtividade por hora-personagem; versão e seeds registradas. Triar composições dominantes e duração no nível 30 antes de habilitar `RANKED_ARENA_ENABLED` |
| M4.08 [ ] | Observabilidade básica (D-341; antes, beta convidada) | Auditoria, logs e testes de carga iniciais. Sem beta convidada nem métricas de retenção e uso até haver jogadores |

**Porta M4:** economia íntegra sob concorrência, PvP sem bots disfarçados, regras e parâmetros aprovados, conteúdo completo. Nenhuma temporada, monetização ou sistema social avançado. Redis/BullMQ/Piscina/Socket.IO somente se evidências de carga, filas ou UX justificarem; R2/CDN conforme necessidades de assets.

### M4.01 — Profissões, coleta, crafting e filas

**D-305 a D-308 em 01/12/2026.** A fila de crafting é fixa no início, tem até 12 h e reserva todos os insumos e o ouro (D-305). Cada unidade consome seus insumos ao ser concluída. No cancelamento ou na expiração, a unidade em andamento e as não iniciadas devolvem insumos e ouro, sem produto parcial (D-306). A conta conhece as receitas iniciais e aprende as demais quando qualquer personagem atinge o nível da profissão; fabricar exige o nível do próprio fabricante (D-307). O catálogo é mínimo, com raridade fixa pela receita e sem modificadores aleatórios (D-308).

**Motor e conteúdo.** `packages/game-types/src/professions.ts` define profissões, pontos de coleta, receitas, checkpoints e lotes. `professionsContent` (`professions-0.1.0-experimental.1`) traz as oito profissões, seis pontos de coleta em Campos Verdes (dois por profissão de coleta, só com requisito profissional, D-115) e 14 receitas, cinco iniciais. Os equipamentos fabricados reaproveitam definições existentes, então o conteúdo de combate não muda. O catálogo `inventory-0.1.0-experimental.5` acrescenta 12 materiais e passa a ser o atual. O motor expõe `startGatheringActivity`/`advanceGatheringActivity`, `planCraftingQueue`/`startCraftingActivity`/`advanceCraftingActivity`, `remainingCraftingReservation`, a curva de XP (`professionLevelForExperience` e afins), `unlockedRecipeIds` e `validateProfessionContent`. O corte é absoluto e exclusivo nos lotes intermediários. O ciclo ou a unidade que termina exatamente no prazo de 12 h ou no instante de encerramento conta, e o que terminaria depois do prazo não conta (D-309). `gatheringStopAtMs` calcula o encerramento agendado da coleta, e o motor recusa encerrar no meio de um ciclo.

**API.** A migração `0014_professions` cria `character_professions` (XP por personagem e profissão; o nível é derivado da curva), `account_recipes` (receitas aprendidas por nível; as iniciais não têm linha) e `activity_gold_reservations`. Também acrescenta `completed` a `activity_end_reason`. O início debita insumos e ouro com `applyAssetChanges` na transação que cria a atividade. A liquidação consome do reservado, grava XP e receitas de forma idempotente e confere a reserva informada pelo motor contra a persistida; uma divergência recusa o lote com 503. O encerramento devolve exatamente o que resta. Os executores `gathering:` e `crafting:professions-0.1.0-experimental.1:professions-engine-0.1.0-experimental.1` são validados no boot contra o catálogo atual, inclusive os equipamentos produzidos. A fila vive no checkpoint; não há `crafting_jobs`. Rotas: `GET /professions`, `GET /characters/:id/professions`, `POST /professions/gathering`, `POST /professions/crafting` (com `Idempotency-Key`) e `POST /professions/crafting/quote`. O encerramento usa `POST /activities/:id/stop`. A atividade publica `kind`, o andamento e, no crafting, a reserva restante; cena e replay respondem 409. Equipar, atributos e habilidades não encerram coleta nem crafting (D-309). Parar a coleta grava em `stop_ms` o fim do ciclo em andamento, limitado ao prazo. Até esse instante a atividade liquida só até o relógio, e então fecha com o ciclo entregue (D-310). A exclusão do personagem responde 409 enquanto a coleta está aberta. No crafting, parar ou excluir encerra na hora e devolve a reserva.

**Interface.** A seção Profissões (`/profissoes`) fica na lateral do desktop e no menu Mais no celular. Tem abas Coleta e Fabricação com níveis, filtros e requisitos explicados. O diálogo da fila mostra a duração contra 12 h e a cotação do servidor por insumo, e só libera o início com reserva suficiente confirmada. A parada pede confirmação e explica a devolução. A ficha do personagem ganhou a aba Profissões. Início, Expedições e o relatório offline mostram as atividades de profissão sem cena nem replay.

**D-309 e D-310 em 01/12/2026.** Coleta e crafting têm prazo fixo de 12 h, sem a continuidade por presença de D-288. Mudanças de equipamento, atributos ou habilidades não os encerram, e produtos intermediários não alimentam entradas seguintes da mesma fila. Um ciclo de coleta iniciado não é interrompido: parar ou excluir o personagem aguarda o fim do ciclo.

**Hipóteses experimentais.** Curva de XP 50 + 25·L + 10·L² do nível L ao seguinte. Também são experimentais tempos, rendimentos, XP, ouro e chances de bônus do catálogo, o mínimo de 1 s por ciclo ou unidade e o limite de 16 entradas por fila. A produtividade não cresce com o nível. A unidade de crafting que termina exatamente no instante da parada conta. Uma parada agendada que alcança o prazo fecha como `time-limit`. A versão `professions-engine-0.1.0-experimental.1` é provisória. Uma receita acrescentada para um nível já atingido só é aprendida no próximo ganho de XP da profissão.

**Pendências.** Iniciar outra atividade logo após o encerramento agendado responde 409 até a reconciliação, como já ocorre nas expedições após o prazo; a interface sincroniza sozinha. Equipamentos como ingredientes (D-110), receitas por NPC, loot e mercado, modificadores aleatórios por instância, retornos decrescentes, reordenação da fila na interface e calibração na M4.07. O consumo da reserva fica em `activity_settlements.summary` e nas linhas de reserva, não no ledger, como no combate.

**Verificação em 01/12/2026.** Após D-309 e D-310, passaram typecheck (raiz, API e web), lint (306 arquivos), build, `db:check`, 407 testes do workspace e 80 com PostgreSQL, com a suíte completa repetida duas vezes pelo subagente e uma pelo orquestrador. Também passaram 270 testes Playwright com API simulada (54 × 5 larguras) e os dez fluxos com API real (`test:flow`). A integração cobre a parada agendada da coleta no meio do ciclo, na fronteira e perto do prazo, a parada repetida, a corrida com reconciliação e a exclusão recusada até o encerramento. Os testes Playwright confirmam que equipar, aplicar pontos e mudar habilidades não exibem aviso de encerramento durante coleta ou crafting e continuam exibindo durante expedições. `test/professions.test.ts` e `test/professions-content.test.ts` cobrem catálogo, curva, determinismo, consumo na conclusão, cancelamento no meio da unidade, limite de 12 h, desbloqueio e equivalência entre execução contínua e segmentada. `apps/api/test/professions.integration.ts` cobre XP individual e as receitas da conta com o requisito do fabricante. Também cobre reserva e devolução exata em parada, conclusão, prazo e exclusão de personagem, além de concorrência de estoque, ouro e parada com reconciliação. Completam a cobertura idempotência, inclusive após a troca do executor, o relatório com coleta e fabricação e o ledger igual a saldo e estoque. Uma revisão independente só de leitura não achou defeitos de integridade econômica; os achados de menor severidade foram corrigidos. Numa das execuções anteriores do `test:flow` completo, `vertical-slice` em 1280 px falhou no login e passou isolado, como a instabilidade já registrada. As capturas de profissões foram revisadas em 320 e 1280 px.

### M4.02 — Aprimoramento, reciclagem e NPCs

**D-313 a D-319 em 03/12/2026.** A tentativa de aprimoramento consome ouro e Pó de aprimoramento, e a falha preserva item e nível. A chance é fixa por nível-alvo, sem proteção contra azar (D-313). Cada nível soma 4% aos modificadores base, com a raridade (D-314). O pó só vem da reciclagem, que devolve pó por raridade e patamar mais 50% do pó dos sucessos (D-315). A reciclagem é manual ou por regras salvas, aplicadas só sob demanda (D-316). A Capital tem Ferreiro, Mercador e Vendedor de receitas (D-317). As armas iniciais existentes migram para a versão com ataque base (D-318). Aprimorar item equipado encerra expedição ou dungeon como equipar (D-319).

**D-340 em 07/12/2026.** O catálogo de NPCs `npc-0.1.0-experimental.3` elimina o estoque vendido pelo Mercador sem alterar os preços que ele paga. `POST /capital/merchant/purchases` foi desativado e o catálogo público não oferece mais compras de itens. O Vendedor de receitas e o Mercado entre jogadores continuam separados. Operações `npc-buy` anteriores permanecem no ledger e preservam o progresso histórico da missão; a instrução atual pede vender um item. O teste de anti-arbitragem dos catálogos históricos não é alterado e o antigo cálculo baseado na compra de insumos do NPC não se aplica à versão atual.

**Motor e conteúdo.** `packages/game-engine/src/{enhancement,recycling,npc-catalog,equipment-tier}.ts` expõem `quoteEnhancement`, `resolveEnhancementAttempt` (roll externo de 0 a 9.999, sucesso se `roll < chance`), `quoteRecycling`, `matchesRecyclingRule`, `npcEquipmentPurchasePrice` e os validadores. `equipmentModifiers` aceita o bônus de aprimoramento somado ao da raridade, com um único arredondamento. `validateNpcCatalog` recusa compra pelo NPC acima da venda e ciclos de lucro entre comprar, fabricar (inclusive em cadeia e com saída múltipla, por custo amortizado) e revender. O conteúdo novo é o inventário `inventory-0.1.0-experimental.7` (pó e ataque base 3 nas armas iniciais), `professions-0.1.0-experimental.3` (quatro receitas com origem `npc`), `enhancement-0.1.0-experimental.1`, `recycling-0.1.0-experimental.1` e `npc-0.1.0-experimental.1`.

**API.** A migração `0015_enhancement_npcs` acrescenta nível e pó investido em `equipment_instances`, `enhancement_attempts`, `recycling_rules` e `equipment_destructions`, além dos kinds `enhance`, `recycle`, `npc-buy`, `npc-sell` e `recipe-purchase` e do movimento `destroy`. Reciclar ou vender apaga a instância; o último estado fica em `equipment_destructions`, e o histórico de tentativas sobrevive. A `0016_starter_weapon_attack` aplica D-318. A `0017_enhancement_rules_version` grava na instância a versão das regras do bônus. Rotas: `GET /blacksmith/enhancement/:equipmentId`, `POST /blacksmith/enhancement`, `POST /blacksmith/recycling/preview`, `POST /blacksmith/recycling/confirm`, CRUD em `/blacksmith/recycling/rules`, `GET /capital`, `POST /capital/merchant/purchases`, `POST /capital/merchant/sales` e `POST /capital/recipe-vendor/purchases`. As operações mutáveis exigem `Idempotency-Key`. A tentativa confirma nível-alvo, ouro e pó da cotação, e as operações da Capital confirmam o total; divergência responde 409 sem efeito. O sorteio usa `randomInt` no servidor, e a fonte injetável de teste é recusada em produção. O boot valida regras, catálogo de NPC e a ausência do pó em drops, coleta e receitas.

**Interface.** A seção Capital (`/capital`) fica no Mundo, na lateral do desktop e no menu Mais do celular. Desde 07/12/2026 a Praça dos Ofícios reúne a forja, a banca do Mercador e a estante do Vendedor de receitas em uma cena de pixel art. Cada personagem ou placa seleciona o atendimento abaixo da praça, inclusive pelo teclado. As brasas, lanternas e gestos respeitam a preferência de movimento reduzido. Os links por `npc`, `servico` e para aprimorar diretamente pela Bolsa continuam válidos. O diálogo de aprimoramento mostra chance em texto, custo contra saldo, atributos antes e depois e o aviso de falha. Item equipado em expedição mostra o mesmo aviso de encerramento de equipar. A reciclagem tem seleção manual, regras salvas e prévia com confirmação. O Mercador e o Vendedor confirmam o total antes da operação. Itens aprimorados exibem "+N" no inventário, nos slots e nos diálogos, e as receitas de NPC desconhecidas apontam para o Vendedor.

**NPCs frontais da praça, 21/12/2026.** Os três NPCs agora têm arte própria, voltada ao jogador: Ferreiro com malho, Mercador com balança e Escriba com livro. Bigorna, moedas, livros e vela são camadas no pavimento; o posto selecionado recebe luz, e interação dá movimento aos objetos sem afetar o serviço. Movimento reduzido conserva os objetos estáticos. Tipo, build e 85 cenários Playwright da Capital passaram em 320, 390, 768, 1280 e 1440 px; passaram também os dois fluxos de venda, reciclagem e aprimoramento com API real e PostgreSQL de testes. Capturas de enquadramento, luz, silhuetas e atendimento foram revisadas nas cinco larguras. As [fontes de arte](arte/fontes/README.md) regeneram os NPCs sem depender do elenco jogável.

**Paginação das listas de itens, 21/12/2026.** O mesmo controle cobre a Bolsa, a seleção de equipamento na ficha, os atendimentos da Capital, a aba Vender do Mercado, as receitas de fabricação e o histórico expandido de drops. Filtros e ordenação operam sobre a lista completa; mudar de página não descarta o lote escolhido para venda ou reciclagem. A paginação por cursor já usada nas demais abas do Mercado e o limite de 30 drops recentes permanecem inalterados. Durante o combate no desktop, a lista da atividade fica embaixo à direita, acima dos comandos, com até cinco drops por página. Histórico abre os drops recentes da conta; nome, tipo e origem filtram antes de paginar, e a ordenação pode ser por data, nome ou raridade.

**Revisão visual da Capital, 07/12/2026.** A pintura da praça segue Eldoria; os três NPCs derivam das bases dos personagens de produção e mantêm as mesmas proporções. Passaram typecheck, lint dos arquivos alterados e os 90 testes Playwright da Capital com API simulada nas cinco larguras. As capturas foram revisadas em 320 e 1280 px. Nenhuma regra ou contrato foi alterado.

**Hipóteses experimentais.** São experimentais a tabela de chances, os custos por patamar (níveis mínimos 1–5, 6–9 e 10+, multiplicadores 1, 3 e 6), o pó por raridade, os preços do Mercador e das receitas e o ataque base 3 das armas iniciais. A parada da expedição ocorre em qualquer tentativa com item equipado, inclusive na falha. Instâncias de catálogos até `.5` seguem o arredondamento truncado do próprio catálogo. Uma instância aprimorada por outra versão de regras não é aprimorada de novo até haver migração ou regra de conversão. A confirmação da reciclagem exige o total de pó da prévia. Limites: 10 regras por conta, 100 itens por lote de reciclagem, 999 unidades por compra e 100 equipamentos e 32 pilhas por venda. A idempotência da criação de regra vale enquanto a regra existe e não foi editada.

**Pendências.** Com ataque base 3 e arredondamento ao inteiro mais próximo, o aprimoramento das armas iniciais só muda o atributo em +5 e rende +1 de ataque em +10, a um custo esperado de cerca de 4.023 de ouro e 415 de pó no patamar 1; a decisão fica para a calibração. O pó tem preço efetivo de 8 a 12 de ouro por unidade ao fabricar com insumos do Mercador e reciclar. A M4.07 deve calibrar chances, custos, preços e esse preço efetivo. O valor de itens aprimorados no marketplace fica com a M4.03.

**Verificação em 03/12/2026.** Passaram typecheck (raiz, API e web), lint (359 arquivos), build da web, `db:check`, 503 testes do workspace e 112 testes com PostgreSQL em duas execuções seguidas. Passaram também 365 testes Playwright com a API simulada (`--workers=2`) e os 12 fluxos com API real. `test/{enhancement,recycling,npc-content}.test.ts` cobrem tabela, fronteiras do roll, +10, imutabilidade, bônus com raridade, devolução de pó, regras e anti-arbitragem. `apps/api/test/blacksmith.integration.ts` e `npcs.integration.ts` cobrem sucesso e falha com roll controlado, saldo insuficiente sem efeito parcial, idempotência e replay após reciclar, concorrência de ouro, pó, estoque e instância, guarda de cotação e de preço, revalidação da prévia, parada da expedição e coleta preservada, receitas de NPC e o ledger reconciliado com saldo, estoque, tombamentos e pó investido. `enhancement-migration.integration.ts` cobre as migrações 0016 e 0017 com expedição aberta e treino de arena anterior. Uma revisão independente só de leitura não achou defeitos críticos nem altos; os médios e baixos foram corrigidos ou documentados. Sob carga alta, o `test:db` falhou de forma intermitente por migrações em paralelo, e com 4 workers alguns testes do Playwright sensíveis a tempo, anteriores à M4.02, falharam e passaram isolados. As capturas da Capital foram revisadas em 320 e 1280 px.

### M4.03 — Marketplace a preço fixo

**Estado em 04/12/2026.** Concluída. O desenho abaixo foi implementado nas seis fases, com as migrações `0018_account_username` e `0019_market`, o módulo `apps/api/src/market/`, as regras `market-0.1.0-experimental.1` e a seção `/mercado`. A verificação está no fim da seção.

**D-320 a D-327 em 03/12/2026.** Qualquer item do inventário pode ser anunciado, inclusive pó e fragmentos (D-320). A taxa é de 5%, paga pelo vendedor e fixada no anúncio, e não há taxa para anunciar (D-321). Empilháveis podem ser comprados em parte, equipamento é unitário e o anúncio não é editável (D-322). A duração é de 1, 3 ou 7 dias, e o anúncio expirado só é recolhido manualmente (D-323). Não há limite de anúncios, e a conta tem um anúncio por item empilhável (D-324). O anúncio mostra o username do vendedor, e a compra do próprio anúncio é proibida (D-325). O item anunciado fica em custódia, fora de qualquer uso (D-326). O username é obrigatório, público e não alterável (D-327).

**Ponto de partida no código.** Nenhuma operação econômica atual envolve duas contas: `applyAssetChanges` trata uma conta por chamada, e `wallet_transactions` admite um movimento de ouro por operação. Equipamentos só são concedidos ou destruídos, sem transferência. A idempotência usa `economy_operations` com fingerprint do payload e reconstrói a resposta pelo ledger. As reservas de crafting já debitam o estoque, então `inventory_stacks.quantity` é sempre livre. Não há limite de inventário nem jobs em segundo plano.

**Desenho.**

- **Custódia de empilháveis.** Anunciar debita `inventory_stacks`, e o estoque passa a viver em `market_listings.quantity_remaining`. Cancelar ou recolher devolve exatamente o restante.
- **Custódia de equipamentos.** `equipment_instances.account_id` passa a aceitar nulo e ganha `custody_listing_id`, com `CHECK ((account_id IS NULL) <> (custody_listing_id IS NULL))`. Os caminhos de equipar, aprimorar, reciclar, vender ao NPC e listar o inventário filtram pela conta, então o item em custódia fica fora deles sem checagens adicionais. A FK composta de `character_equipment` impede equipar. Anunciar item equipado responde 409.
- **Compra.** Lê o anúncio sem lock para obter o vendedor, que é imutável. Em seguida, aplica `lockEconomyAccount` nas duas contas em ordem crescente de UUID, trava o anúncio com `FOR UPDATE` e revalida estado, quantidade e expiração. Grava duas operações com a mesma `Idempotency-Key`: `market-buy` na conta compradora (débito do total) e `market-sale` na vendedora (crédito do líquido). A taxa fica em `market_trades.fee_gold` e sai da economia. O fingerprint inclui `listingId`, `quantity` e `expectedUnitPrice`. Divergência de preço responde 409 sem efeito.
- **Taxa.** As regras ficam em `game-content` (`market-0.1.0-experimental.1`): `feeBps`, durações permitidas e preço mínimo. O motor expõe uma função pura de cotação de compra parcial. A taxa da compra é `ceil(acumulado_depois × bps) − ceil(acumulado_antes × bps)`, de modo que a soma das parcelas é igual à taxa da venda inteira. `unit × qty` precisa caber em bigint.
- **Schema (migração seguinte à 0017).**
  - `accounts.username`: NOT NULL, com índice único em `lower(username)`. O banco da Alpha será zerado.
  - `market_listings`:
    - id v7, vendedor e `kind` (`stack` | `equipment`);
    - `item_id` ou `equipment_id`;
    - `quantity_listed`, `quantity_remaining`, `unit_price`, `fee_bps`, `rules_version`;
    - `status` (`active`, `sold`, `cancelled`, `reclaimed`), `expires_at` e `closed_at`.
  - Índice único parcial `(seller_account_id, item_id)` enquanto o anúncio de empilhável não for encerrado, aplicando D-324.
  - `market_trades`: quantidade, preço, total, taxa, líquido e as duas operações.
  - Kinds novos de operação: `market-list`, `market-cancel`, `market-buy` e `market-sale`.
  - Movimentos de custódia e transferência de equipamento.
  - Índice parcial de busca por item ou definição e preço.
- **Expiração preguiçosa.** Não há job. Anúncio com `now ≥ expires_at` não pode ser comprado e é recolhido pelo mesmo fluxo do cancelamento.
- **Rotas.** `POST /market/listings`, `POST /market/listings/:id/purchase` e `POST /market/listings/:id/cancel` exigem `Idempotency-Key`. Leituras: `GET /market/listings` (filtros e paginação por keyset), `GET /market/listings/mine` e `GET /market/trades`.
- **Interface.** Seção `/mercado` na lateral e no menu Mais, com abas Comprar, Vender, Meus anúncios e Histórico, e ação "Anunciar" no diálogo do item. O diálogo de anúncio mostra como referência o menor preço ativo, o preço do Mercador NPC e o líquido após a taxa. Avisa se o líquido ficar abaixo do que o Mercador paga. Equipamentos exibem "+N", raridade, modificadores e as versões de catálogo e de regras de aprimoramento, o que resolve a pendência da M4.02 sobre o valor de itens aprimorados. A interface avisa sobre anúncios expirados aguardando recolhimento.

**Fases.**

1. Username: migração, cadastro, contratos, validação de reservados, web e fixtures de teste.
2. Regras do mercado em `game-content`, cotação e validação no motor, testes de arredondamento e fatiamento.
3. Migração do mercado; anunciar, cancelar e recolher, com custódia de empilháveis e equipamentos.
4. Compra entre duas contas, locks ordenados, taxa e ledger.
5. Busca, anúncios da conta e histórico, com filtros, paginação e índices.
6. Seção `/mercado` e e2e nas larguras de referência.

**Critérios de verificação.** Testes com PostgreSQL devem cobrir:

- concorrência: dois compradores pela última unidade, compra contra cancelamento, cancelamento duplo, o mesmo equipamento anunciado duas vezes, anunciar contra equipar e duas contas comprando uma da outra ao mesmo tempo (sem deadlock);
- idempotência: replay e chave reutilizada com payload diferente;
- recusas: compra do próprio anúncio, anúncio expirado, segundo anúncio do mesmo item empilhável e overflow de bigint;
- ledger reconciliado com saldo, estoque e custódia, com débito do comprador igual ao crédito do vendedor mais a taxa;
- propriedade de fatiamento da taxa no motor;
- username: duplicado com outra caixa, reservado e caracteres fora do formato.

**Hipóteses experimentais.** São experimentais a taxa de 5%, as durações e o preço mínimo de 1. A busca filtra por item, slot, classe elegível, raridade, aprimoramento e nível, ordena por preço unitário e anúncio e pagina por keyset. A custódia por dono nulo é escolha técnica reversível.

**Pendências.** Ordens de compra e venda, faixas de preço por item, medidas contra múltiplas contas além da auditoria e notificações de venda. A M4.07 deve medir o preço de mercado do pó contra o custo de 8 a 12 de ouro por unidade de fabricar e reciclar, além da taxa como sumidouro de ouro.

**Verificação em 04/12/2026.** Passaram typecheck, lint, build, `db:check` e 578 testes do workspace, entre eles `test/market.test.ts` (cotação, fatiamento da taxa e limite de bigint). Passaram 165 integrações com PostgreSQL em três execuções seguidas no mesmo banco. `market.integration.ts`, `market-purchase.integration.ts` e `market-browse.integration.ts` cobrem os critérios acima: dois compradores pela última unidade, compra contra cancelamento, cancelamento duplo, o mesmo equipamento anunciado duas vezes, anunciar contra equipar, compra cruzada sem deadlock, replay e chave com outro corpo, recusas, overflow, ledger reconciliado e custódia. O username está em `accounts-characters.integration.ts`. Passaram 485 testes do Playwright com API simulada, entre eles `e2e/market.spec.ts` nas cinco larguras, Com a API real, 13 dos 14 fluxos passaram na execução conjunta, entre eles `e2e-flow/market.spec.ts` em 320 e 1280 px. O fluxo `vertical-slice` em 1280 px excedeu 90 s esperando a presença e passou na repetição isolada, nas duas larguras, como já registrado na M4.05. O Guia do jogo ganhou a seção Mercado, verificada em `e2e/guide.spec.ts` e nas capturas de 320 e 1280 px.

**Ajustes de teste.** A migração 0018 exige username e não migra contas antigas: os bancos `medieval_rpg` e `medieval_rpg_test` foram recriados. As fixtures da ranqueada (`ranked-arena` e `arena-ranking`) passaram a enviar username, e os nomes de borda do teste de username passaram a ser aleatórios. Os três arquivos de integração do mercado encerram, pelo serviço, os anúncios das próprias contas no `afterAll` (`closeMarketListings` em `capital-fixture.ts`). Sem isso, anúncios criados em relógios virtuais futuros continuavam compráveis no relógio real dos fluxos E2E, que usam o mesmo banco, e ocupavam a busca. A busca das integrações começa depois de qualquer anúncio ativo deixado por uma execução interrompida. A configuração de integração usa `testTimeout` de 15 s, porque os 20 arquivos rodam em paralelo contra o mesmo PostgreSQL e testes de 1 a 2 s isolados passavam de 5 s.

### M4.04 — Arena ranqueada

**Estado em 01/12/2026.** API, persistência, interface, replay e calibração experimental implementados. A ativação continua pendente pela duração no nível 30 e pela concentração de vitórias. A API inicia com `RANKED_ARENA_ENABLED=false`. O valor `true` expõe o perfil em um ambiente de teste controlado.

**Encerramento em 04/12/2026.** Concluída pelos critérios de aceite: uma partida pendente por conta, snapshots atuais, débito, resultado e Elo idempotentes, nenhuma tentativa gasta sem adversário elegível e recuperação após falha. A ativação para jogadores passou para a M4.07, com o experimento proposto abaixo: calibrar supremas e passivas por classe nas regras da ranqueada e repetir as duas sementes. A flag continua `false` até essa triagem. Em 04/12/2026, as 165 integrações com PostgreSQL passaram, entre elas as seis de `ranked-arena.integration.ts`.

**Perfil experimental.** As contas começam com Elo 1.500 e 12 tentativas. Elo usa K 32, escala 400, arredondamento simétrico e piso zero com transferência de soma zero. O matchmaking prioriza a menor diferença de Elo dentro de ±200 e favorece a menor exposição defensiva em caso de empate. O poder é a soma, por personagem, da raiz do produto entre o DPS do ataque básico e a vida efetiva contra a média das mitigações física e mágica. A razão do maior para o menor poder pode chegar a 1,50. A estimativa usa equipamento e atributos atuais. Sinergias, cura, controle e DPS de habilidades ficam para calibração posterior. O teto é de 24 defesas numa janela móvel de 24 h, com intervalo de 2 h entre as mesmas contas nos dois sentidos. Uma tentativa volta a cada 2 h, até 12.

**Implementação.** A migração `0012_arena_ranked` registra contas, partidas e reservas. A API captura os dois trios sob locks de conta ordenados e reserva os dois participantes antes de chamar o motor fora da transação. Uma reserva por conta cobre ataque e defesa. A tentativa fica vinculada à reserva e só é debitada na transação que confirma o resultado e atualiza os dois Elos. A chave idempotente repete a mesma partida. Falha técnica liquida como interrompida e libera as contas. Um processo periódico retoma reservas com mais de 30 s pelo snapshot e semente gravados. A arena mostra as 20 partidas mais recentes, com replays exclusivos para os participantes. Os registros permanecem disponíveis para auditoria e repetição idempotente.

**Experimento de combate.** `pvp-ranked-0.1.0-experimental.1` usa o motor `0.1.0-experimental.7`, o conteúdo `0.1.0-experimental.11`, prazo de 180 s e fator de 25% de dano após as demais reduções. Os atributos originais de ambos os trios constam dos snapshots. O simulador executou os mesmos oito cenários e sementes da M3.07, em 50 lutas por par ordenado, totalizando 160.000 partidas. Todas foram concluídas pelo motor. Para reproduzir, acrescente `--ranked` aos comandos `--activity pvp-matrix` da M3.07.

| Configuração | p50 / p95 (s) | Composições acima de 65% |
| --- | ---: | ---: |
| Referência, nível 10 | 41,5 / 90,9 | 6 |
| Referência, nível 30 | 24,3 / 79,0 | 6 |
| Planejada v1, nível 10 | 40,7 / 87,7 | 7 |
| Planejada v1, nível 10, validação | 40,6 / 87,7 | 7 |
| Planejada v2, nível 10 | 33,8 / 71,1 | 6 |
| Planejada v3, nível 10 | 34,3 / 75,1 | 7 |
| Planejada v1, nível 30 | 20,6 / 87,1 | 7 |
| Equipada v1, nível 10 | 55,7 / 113,8 | 5 |

Os empates ficaram entre 0,31% e 0,94%, todos por eliminação mútua. Uma variante temporária com fator de 18% de dano foi medida em 60.000 partidas. A mediana no nível 30 atingiu 34,3 s para a referência e 28,5 s para a planejada v1. Na planejada v1 do nível 10, a mediana subiu para 56,3 s. Entre cinco e sete composições continuaram acima de 65%. Para reproduzir esta variante, passe a `simulatePvpMatrix` uma cópia de `mvpRankedArena` com `combatRules.damageDealtBps: 1_800`. Use `m3.07-pvp` no nível 30 e `m3.07-pvp-validacao` no nível 10. O próximo experimento proposto é calibrar supremas e passivas por classe nas regras da ranqueada e repetir as duas sementes antes de ativar.

**Experimento de matchmaking.** `--activity ranked-population --seed m4.04-population` e `m4.04-population-validacao` simulam um dia com 12 pedidos por conta usando o motor, o Elo e os limites do perfil. Os trios mantêm a mesma build ao longo de cada cenário. O modelo resolve os pedidos em sequência e mede oferta de adversários. Concorrência, recuperação e saturação em banco têm cobertura de integração própria.

| População | Desafios atendidos por semente | Maior exposição defensiva |
| --- | ---: | ---: |
| 32 contas de nível 10, pedidos a cada 2 h | 384/384 e 384/384 | 18 |
| 64 contas com níveis e Elo dispersos, pedidos a cada 2 h | 768/768 e 768/768 | 23 |
| 12 contas com níveis e Elo dispersos, pedidos a cada 2 h | 140/144 e 128/144 | 20 |
| 32 contas de nível 10, todas usando o saldo inicial no mesmo bloco | 375/384 e 383/384 | 19 |

As recusas vieram do intervalo de revanche ou do filtro de poder. O teto defensivo comportou a demanda nessas amostras e o Elo total foi conservado. A população dispersa varia de nível 4 a 30, com Elo inicial sintético de 1.250 a 1.750. A disponibilidade na Beta dependerá da distribuição de trios elegíveis.

**Verificação em 01/12/2026.** Passaram typecheck, lint, build, `db:check`, 337 testes do workspace, 57 integrações com PostgreSQL e 185 testes Playwright com API simulada. A suíte da ranqueada passou novamente nas cinco larguras após a revisão do título do replay. As capturas da ranqueada e do replay foram revisadas de 320 a 1440 px. Os dois fluxos de treino com API real passaram em 320 e 1280 px. `test/ranked-arena.test.ts` cobre Elo, recarga, poder, simetria e retomada do motor. `apps/api/test/ranked-arena.integration.ts` cobre matchmaking, snapshots atuais e congelados, exclusividade, idempotência, privacidade, retomada, falha técnica, revanche e a 25ª defesa.

### M4.05 — Rankings, títulos e emblemas competitivos

**D-303 em 01/12/2026.** Ranking contínuo por Elo atual da conta, com posição compartilhada em empates. Cada integrante do trio exibe ícone e nome da classe e nível atual. Cinco partidas ranqueadas concluídas como desafiante qualificam a conta. Bronze é a divisão inicial. Com o Elo inicial de 1.500 da M4.04, as demais divisões começam em 1.550, 1.650, 1.750, 1.850, 1.950 e 2.050. Cada divisão alcançada a partir da qualificação concede seu título e emblema permanentes, inclusive em defesa. A tela destaca a maior conquista. Rankings secundários ficam para depois.

**Implementação.** A migração 0013 recupera a qualificação e as conquistas pelo histórico concluído. A liquidação ranqueada salva o progresso na mesma transação do Elo. A API autenticada `GET /arena/ranked/ranking` devolve até 20 trios por página e a posição da conta que consulta, mesmo fora da página. A formação pública contém somente as classes e os níveis. Se o trio estiver incompleto, a conta mantém o Elo e a posição e a tela mostra a formação como indisponível. O cliente abre a classificação em `/arena/ranking`.

**Verificação em 01/12/2026.** Passaram build, typecheck, lint, `db:check`, 337 testes do workspace, 57 integrações com PostgreSQL e 185 testes do Playwright com API simulada. A cobertura da M4.05 verifica os limites de divisão, a quinta ofensiva, a repetição idempotente, a posição compartilhada, a queda de Elo, a projeção de classes e níveis, o trio indisponível e a migração do histórico. O Playwright cobre qualificação, recuperação de falha, conquista e paginação. As capturas com ícones, classes e níveis foram revisadas a 320, 390, 768, 1.280 e 1.440 px.

**Regressão com API real.** Seis dos oito fluxos passaram na primeira execução. Os dois casos do primeiro ciclo jogável passaram na repetição isolada após erros de artefatos compartilhados do Playwright e um timeout na espera pela presença na execução conjunta.

**Ativação.** A implementação está validada no checkout integrado. A tela acompanha `RANKED_ARENA_ENABLED` da M4.04. A liberação da arena ranqueada segue pendente pela triagem de composições dominantes da M3.07, agora na M4.07. A M4.05 foi concluída em 04/12/2026 pelos critérios de aceite, com D-303 aprovada antes da implementação e sem temporadas. `arena-ranking.integration.ts` passou nas integrações dessa data. Se uma instância já aceita partidas da M4.04, pause a arena ranqueada enquanto aplica a 0013 e substitui a API para que novas liquidações atualizem o progresso.
### M4.06 — Conteúdo completo do MVP

#### Equipamentos de classe, 01/12/2026

Primeira rodada de conteúdo da M4.06, com os itens divididos por classe e o compartilhamento entre Mago e Clérigo (D-311). Drops de outras classes são recompensas válidas (D-312). A M4.06 continua aberta: faltam a segunda região, monstros, receitas e missões.

**Levantamento.** O catálogo `.5` tinha 34 equipamentos-base. As armaduras eram divididas por tipo (pesada, leve e tecido), não por classe, e acabavam no nível 4, enquanto o Covil é de nível 6 a 9. Um modelo de orçamento mediu o ganho de cada item sobre a arma inicial, no nível mínimo do item. Ele combina o dano básico com o escalonamento das habilidades, e o HP efetivo com mitigação, esquiva e bloqueio. O modelo mostrou que HP domina o valor dos itens, porque a VIT dá só 3 de HP por ponto. Também mostrou o Machado de ferro com 7% menos ofensa que a Espada de treino e o Anel de prata dando MP a classes físicas. Modificadores de +2 ou +3 não cresciam com a raridade, porque o bônus era truncado.

**Conteúdo.** O catálogo `inventory-0.1.0-experimental.6` (`classGearInventoryContent`) passa a ser o atual, com 52 itens. Ele acrescenta 18 equipamentos-base:

- **Patamar 2 por classe.** Cabeça no nível 7 e peito no nível 8, com parte do orçamento em atributos da classe:
  - Guerreiro: Elmo de batalha e Couraça de batalha;
  - Paladino: Elmo consagrado e Cota consagrada;
  - Arqueiro: Capuz e Gibão de batedor;
  - Ladino: Máscara e Colete das sombras;
  - Mago: Chapéu e Manto arcanos;
  - Clérigo: Mitra e Vestes devotas.
- **Patamar 3 por classe.** Uma arma no nível 10: Machado quebra-presas, Maça do juramento, Arco longo de cerne, Estilete de presa, Cajado coração-de-brasa e Cajado do peregrino.

A mesma versão corrige itens existentes, só para as instâncias novas. As armas de patamar 2 passam a ter atributo de ataque 4. O Anel de prata passa a dar HP 15 e defesa mágica 7. O bônus de raridade é arredondado ao inteiro mais próximo (`rarityRounding: "nearest"`, metade para longe de zero); os catálogos anteriores continuam truncando. As definições gravam D-311, e a API também aplica a regra às instâncias de versões anteriores (`eligibleEquipmentClasses`).

O conteúdo de combate `0.1.0-experimental.12` (`class-gear.ts`) acrescenta os seis perfis de arma e leva o Machado de ferro de 2.500 para 2.000 ms. As novas regras são `pve-activity-0.1.0-experimental.10` em Campos Verdes (drops inalterados), `pve-dungeon-0.1.0-experimental.7` no Covil, que mantém a entrada com HP e MP máximos da `experimental.6`, e `pvp-training-0.1.0-experimental.3` na arena. Na terceira etapa do Covil, as armaduras de patamar 1 dão lugar às de classe (0,2% cada). O chefe acrescenta as armaduras de classe (0,4% cada) e as armas de patamar 3 (0,5% cada). `professions-0.1.0-experimental.2` acrescenta seis receitas de Ferraria e Marcenaria no nível 8. Cada uma usa 60 Fragmentos de presa ancestral, a rota contra azar do chefe, e produz a arma com raridade Incomum. Os executores anteriores continuam registrados e só liquidam e reproduzem as atividades existentes.

**API e interface.** `currentCombatContent` passa a ser `classGearContent`. Equipar e publicar o inventário usam `equipmentClasses`, que aplica D-311. Trocar a mão principal exige que as builds PvE e PvP aceitem a nova arma; caso contrário, a resposta é 400 e pede para remover a habilidade. Sem essa checagem, um Mago com maça e Bola de Fogo na build não conseguiria iniciar atividades (503). A interface ganhou nomes, ícones e nomes de receita. As seis armas têm sprites próprios em pixel art, no mesmo quadro e na mesma empunhadura da arma-base da família, e seguem o [guia de sprites](arte/direcao-dos-sprites.md):

- Machado quebra-presas: lâmina em crescente com presa de marfim e couro vermelho;
- Maça do juramento: flanges de aço com ouro envelhecido e empunhadura azul;
- Arco longo de cerne: carvalho escuro, pontas de marfim e empunhadura verde;
- Estilete de presa: lâmina de marfim curva com gema verde;
- Cajado coração-de-brasa: madeira carbonizada com núcleo de brasa entre garras de ferro;
- Cajado do peregrino: freixo claro, faixa castanha e gema solar dourada.

O rig Spine do Mago, carregado só em avaliação, tem anexos próprios para as seis armas que o Mago pode empunhar: quatro cajados, a Maça de acólito e a Maça de ferro (D-311). A página do atlas passou de 128 × 64 para 256 × 64 px. As regiões são cópias exatas dos sprites, e o deslocamento de cada anexo vem da empunhadura usada nas camadas. As capturas do replay com Spine mostram os cajados novos e as duas maças na mão do Mago.

**Hipóteses experimentais.** Atributos, níveis, perfis, chances de drop, custo das receitas e o arredondamento são experimentais. No modelo de orçamento, as cabeças de classe ficam entre 13,8 e 17,0 pontos e os peitos entre 19,9 e 25,3; no patamar 1, ficam entre 6 e 8 e entre 11 e 15. As armas de patamar 3 ficam entre +14,8% e +22,8% sobre a arma inicial no nível 10. O modelo é heurístico, e a calibração final fica com a M4.07.

**Medição no motor.** Comparação no nível 8 com o perfil `planned` do simulador, 20 composições, 4 h e as sementes `m-<composição>`. Sem equipamento, o Covil novo rende cerca de 14% mais equipamentos por personagem-hora que o anterior (23,8 contra 20,9), com as mesmas runs e o mesmo ouro. Com cabeça e peito de classe, as runs fracassadas caem de 124 para 108 em relação ao patamar 1, e a atividade dura em média 3,81 h, contra 2,89 h, antes das três falhas seguidas. Esse perfil encerra muitas composições antes do prazo mesmo sem as mudanças: a média é de 2,04 h com o conteúdo anterior, o que merece revisão na M4.07. Em Campos Verdes no nível 10, a arma quase não muda as vitórias por hora, porque a busca domina o ritmo. Ainda assim, o Machado de ferro revisado sobe de 127 para 163 vitórias por hora.

**Armaduras sobre o corpo.** Todas as peças de cabeça, peito, pernas e pés do catálogo atual aparecem sobre o corpo, na prévia e no replay. Isso inclui o patamar 1, as peças de classe e o Elmo da Presa Ancestral, com 46 imagens em `apps/web/src/assets/characters/armor/`.

- **Cabeça, peito e pernas.** Cada peça tem uma camada `<item>--<classe>.png` para cada corpo que pode usá-la, com D-311 incluída. A camada tem o tamanho do corpo e é desenhada na mesma origem, na ordem corpo, pernas, pés, peito e cabeça. A mão secundária fica por cima, e a arma por trás.
- **Pés.** Grevas, botas de couro e sandálias seguem as botas de treino: um par genérico (`<item>.png` e `<item>-far.png`) nas âncoras dos pés de todos os corpos.
- **Paladino no replay.** Cabeça e peito acompanham o tronco em cada quadro da folha animada, com deslocamentos medidos por casamento da cabeça e do peito de `paladin.png` com a folha (`paladinTorsoOffsets`). As pernas mudam de pose na caminhada, por isso `combat/armor-motion/chainmail-leggings--paladin.png` traz os 16 quadros, gerados por troca de paleta da camada estática.
- **Rig do Mago.** Ganhou os slots `legs`, `chest` e `head`, os anexos das peças que o Mago pode usar e as sandálias. A página do atlas passou para 256 × 192 px.

A arte foi feita em quatro grupos (pesada, leve, tecido e elmo com pés), revisada sobre cada corpo em 4× e 1× e, no replay, com o Paladino, o Mago no rig Spine e o Arqueiro.

**Limites da arte.** As camadas só cobrem o corpo pintado, sem apagá-lo, então partes da roupa base continuam visíveis em algumas combinações, como braçadeiras, o tabardo do Guerreiro e a capa do Paladino. Os pés usam um desenho único para todos os corpos e ficam mais retos que os pés pintados. Debaixo do chapéu e da mitra, o Clérigo mostra cabelo castanho no lugar do capuz.

**Verificação das camadas em 02/12/2026.** Passaram lint, typecheck (raiz e web), o build da web e 426 testes do workspace, entre eles `test/armor-art.test.ts`, `test/mage-rig-assets.test.ts` e o teste dos deslocamentos do Paladino em `sprite-motion.test.ts`. Passaram também 275 testes do Playwright com a API simulada, entre eles `e2e/armor.spec.ts` nas cinco larguras, e os dez fluxos com a API real. As capturas da armadura de tecido e da pesada foram revisadas em 320 e 1280 px. O replay com Spine foi conferido com Paladino, Mago e Arqueiro equipados.

**Pendências.** Ficam para a M4.07 o recálculo de D-292 com os novos drops e a calibração dos fragmentos. Peças novas de cabeça, peito ou pernas precisam de camada para cada corpo elegível, e `test/armor-art.test.ts` acusa a falta.

**Verificação em 01/12/2026.** Passaram typecheck (raiz, API e web), lint (biome), build e `db:check`. Passaram 420 testes do workspace, entre eles `test/class-gear-content.test.ts` (13 testes), e 81 testes com PostgreSQL, entre eles `apps/api/test/equipment-sharing.integration.ts`. Passaram também 270 testes do Playwright com a API simulada e os dez fluxos com a API real (`test:flow`).

A arte das armas foi conferida em composições com os seis corpos, em 4× e no tamanho real. `test/class-gear-content.test.ts` confere o quadro, a textura e a empunhadura de cada sprite. Depois da arte, passaram lint, typecheck, o build da web e 421 testes do workspace.

O teste novo de integração cobre uma instância do catálogo `.4` com o Cajado rúnico, que lista só o Mago: ela é publicada para Mago e Clérigo, e o Clérigo a equipa. Cobre também a recusa da maça para um Mago com Bola de Fogo na build e a aceitação depois que a habilidade sai. Os testes históricos de `gear-content` e `professions-content` passaram a fixar a própria versão do catálogo. O teste de raridade da economia e o de fabricação comparam com o catálogo atual.

Numa execução intermediária, o teste da migração 0010 falhou porque um Mago de teste ficou sem arma no banco compartilhado. O teste novo agora termina com a arma inicial reequipada, e o resíduo foi corrigido no banco de testes.

#### Estrutura e arquitetura, 04/12/2026

Proposta de execução. Só D-329 a D-332 estão aprovadas; os demais itens dependem de aprovação. O levantamento completo ficou fora do repositório; aqui ficam o resumo e as subtarefas.

**Inventário contra a meta (D-231 a D-236, D-242).**

| Item | Meta | Atual | Lacuna |
| --- | --- | --- | --- |
| Regiões de combate | Capital + 2 | Capital (três NPCs) e uma região: Campos Verdes (solo, nível 1) e o Covil das Presas (dungeon, nível 6). O código não tem entidade "região" | Segunda região inteira |
| Monstros | 8 comuns, 4 elites, 2 chefes | 5, sem categoria em dado. Hipótese: 3 comuns, 1 elite (`bristleback-boar`) e 1 chefe (`ancient-tusk`) | 9 monstros, entre eles o segundo chefe |
| Dungeon Normal | 1 | Covil das Presas | Nenhuma; não há conteúdo em trio acima do nível 10 |
| Habilidades | 60 | 60 de classe | Nenhuma |
| Equipamentos-base | 40–60 | 52 (`inventory-0.1.0-experimental.7`), maior nível mínimo 10 | No máximo 8 novos |
| Receitas | 20–40 | 24 (`professions-0.1.0-experimental.3`): Alquimia 1, Joalheria 2 | No máximo 16 novas; distribuição desigual |
| Missões introdutórias | Sim | Nenhum sistema. O tutorial da Início roda só no cliente e não dá recompensa | Sistema inteiro |
| Arte de monstros | Proposta de `projeto.md` §14D | 2 bases (lobo e javali), aliases na dungeon e um só campo de batalha. Monstro sem textura aparece como o Guerreiro | Sprites e cenário da região 2 |

Campos Verdes se esgota cedo. Na triagem da M3.07, linha 6, os encontros comuns duram de 1,2 a 1,6 s a partir do nível 7, e o encaminhamento foi resolver com a região 2.

**Decisões aprovadas em 04/12/2026.** P-01 virou D-329 (segunda região a partir do nível 10, monstros de 10 a cerca de 20). P-04 virou D-330 (chefe em localidade solo dedicada, com fragmentos). P-06 virou D-331 (reaproveitar equipamentos-base, com acessórios como únicos itens novos). P-09 e P-10 viraram D-332 (cadeia de 7 a 10 missões com recompensa única em ouro, poções ou materiais, em cartão na Início). As decisões P-12 e a alternativa A das missões seguem a recomendação de D-332.

**M4.06.a concluída em 04/12/2026.** D-333 a D-336 aprovam o catálogo de `docs/conteudo/m406-catalogo.md`: Bosque de Eldoria, os 14 monstros, 6 acessórios, 10 materiais, 3 nós, 15 receitas e 10 missões. O chefe tem nível mínimo 20, a raridade Lendária fica em 0 e a cadeia é estrita. P-02, P-05, P-11, P-13 e P-14 seguem as recomendações do catálogo como escolhas de implementação: desbloqueio por personagem, Covil como única dungeon, 9 sprites e 4 cenários, parâmetros no simulador e `category` publicada.

**Decisões de produto pendentes.** A recomendação de cada uma é só ponto de partida:

- **P-01. Região 2: tema, nome e faixa de nível.** A proposta de `projeto.md` (Bosque de Eldoria, 15–30) deixaria uma lacuna depois do Covil (6–9). Recomendação: nível mínimo 10, monstros de 10 a cerca de 20, faixa final pelo simulador. Bloqueia c a h.
- **P-02. Desbloqueio.** Recomendação: manter o nível mínimo por localidade, checado por personagem (D-113, D-115), sem tabela nova.
- **P-03. Lista de monstros e regra de contagem.** Recomendação: contar o catálogo inteiro, dungeon incluída, e guardar categoria e família em dado separado de `MonsterDefinition`. Lista, famílias e habilidades vêm numeradas na M4.06.a.
- **P-04. Endereço do segundo chefe** (D-233 permite uma dungeon). Recomendação: localidade solo dedicada na região 2, repetível, com fragmentos (D-086). Exige `maxDurationMs` opcional por encontro de expedição, mudança aditiva no motor com regressão dos executores históricos.
- **P-05. Dungeon.** Recomendação: o Covil continua a única do MVP e a M4.07 revê D-292 em níveis altos.
- **P-06. Equipamentos da região 2 sob o teto de D-235.** Recomendação: reutilizar os itens atuais com raridades melhores e, no máximo, acessórios novos. Um patamar novo de nível obriga novas versões de aprimoramento, reciclagem e preços de NPC (`loadCapitalContent` acopla os catálogos).
- **P-07 e P-08. Receitas, materiais e coleta.** Recomendação: um nó por profissão de coleta na região 2, com material de terceiro patamar, e receitas novas que levem cada profissão para perto de 4 a 8, sem receita vinda de loot.
- **P-09 e P-10. Missões e recompensas.** Recomendação: uma cadeia linear de 7 a 10 missões cobrindo os sistemas do MVP (combate, profissão, Capital, região 2), com recompensa única em ouro, poções e materiais básicos. Sem equipamento e sem pó (D-315).
- **P-11. Arte.** Recomendação: um sprite estático por monstro novo e o cenário da região 2. Os aliases ficam só como fallback.
- **P-12. Missões e tutorial.** Recomendação: cartão de missões na Início ao lado do tutorial, que fica intacto até a validação com jogadores (M3.06). Desde D-341 não há essa validação por ora.
- **P-13. Ritmo da região 2.** Parâmetros experimentais medidos pelo simulador; a calibração final fica com a M4.07.
- **P-14.** Publicar `category` opcional nos encontros de `GET /activities/locations`.

**Arquitetura.**

- **Versões.** Conteúdo novo entra em versões novas, nunca editando as vigentes:
  - combate `0.1.0-experimental.13`;
  - `pve-activity-0.1.0-experimental.11`;
  - `inventory-...8`, só se houver item novo;
  - `professions-...4`;
  - `quests-0.1.0-experimental.1`.

  Os arquivos novos em `game-content` são `world-monsters.ts`, `world-regions.ts`, `world-catalog.ts` (taxonomia e regiões) e `quests.ts`. Executores novos são registrados em `main.ts` depois dos atuais, porque o último registrado por localidade inicia as atividades novas.
- **Motor.** `validateWorldCatalog`, `evaluateQuests(catalog, facts)` (puro) e `validateQuestCatalog`, que recusa item inexistente, ciclo e pó. Se P-04 for aprovada, o motor honra `LocationEncounter.maxDurationMs`.
- **Missões, alternativa A.**
  - O progresso é derivado do estado já liquidado: nível, atividades por localidade, vitórias, profissões, receitas e treinos.
  - A tabela `account_quest_claims`, chave `(account_id, quest_id)`, sai na migração `0021`, no padrão de `account_starter_weapon_grants`.
  - A reivindicação é `POST /quests/:id/claim` com `Idempotency-Key`. Ela trava a conta, recalcula os fatos e paga por `applyAssetChanges` na mesma transação. A leitura é `GET /quests`.
  - O cliente nunca envia progresso.
  - Alternativas descartadas por ora:
    - B, contadores na liquidação: altera o caminho crítico e exige backfill. Só se justifica com abates por monstro ou bestiário.
    - C, tutorial dirigido pelo servidor: fica como evolução depois da M3.06.
- **Web.**
  - Marcadores e terreno da região 2 em `world-map.ts`, com um teste que exige posição para toda localidade publicada, porque `WorldMap.vue` descarta em silêncio a localidade sem posição.
  - Rótulos em `labels.ts`, com um teste contra ID sem rótulo.
  - Cenário de replay por localidade.
  - Store e cartão de missões, com o diálogo em `AdaptiveDialog`.
  - Seções do guia.
- **Simulador.** `apps/simulator/src/activity.ts` fixa o conteúdo da Alpha. Ele precisa ser parametrizado por localidade, regras e conteúdo antes de medir a região 2.

**Subtarefas.**

| ID | Entrega | Depende de | Aceite |
| --- | --- | --- | --- |
| M4.06.a | Decisões P-01 a P-14 registradas a partir de D-329, com listas numeradas de monstros, receitas, materiais e missões | — | Decisões aprovadas antes de qualquer implementação |
| M4.06.b | Taxonomia, catálogo de mundo e `test/mvp-scope.test.ts` | a | O teste confere 14 monstros (8/4/2), 2 regiões, 1 dungeon, 60 habilidades, 40–60 equipamentos-base, 20–40 receitas e ao menos uma missão. Começa vermelho e fecha a M4.06 |
| M4.06.c | Monstros, localidades, executores e chefe da região 2 | a, b | Validação no boot; localidades publicadas; nível mínimo aplicado pela API; replay do último encontro; executores históricos inalterados; determinismo contínuo e segmentado; integração com PostgreSQL |
| M4.06.d | Materiais, nós de coleta, receitas e preços de NPC | a, b, IDs de c | 20–40 receitas, `validateNpcCatalog`, nenhuma fonte de pó, instâncias antigas resolvendo os atributos; integrações de profissões, NPCs, Ferreiro e mercado |
| M4.06.e1 | Tipos, catálogo e avaliação pura das missões | a; pode começar com conteúdo provisório | Avaliação determinística; validação recusa item inexistente, ciclo e pó |
| M4.06.e2 | Migração `0021`, API e contratos das missões | e1 | Recompensa única, atômica e idempotente; reivindicações concorrentes pagam uma vez; requisito ausente recusa; contas isoladas; `db:check` |
| M4.06.e3 | Cartão, diálogo e guia das missões | e2 | Playwright nas cinco larguras com capturas revisadas; guia com busca |
| M4.06.f | Sprites e cenários | a (P-11), IDs de c | Teste de cobertura de assets no estilo de `armor-art.test.ts`; leitura em 320 px |
| M4.06.g | Mapa, rótulos e guia da região 2 | c, d, f | Toda localidade publicada no mapa; `world.spec.ts` e `guide.spec.ts` ampliados |
| M4.06.h | Simulador parametrizado e medição da região 2 | c | Relatório com versões e sementes: duração de comuns e chefe, XP, ouro e itens por hora, horas por nível e derrotas nos níveis 10, 15, 20 e 30 |
| M4.06.i | Fechamento | todas | Verificação completa, plano e memória atualizados, `mvp-scope` verde |

**Andamento em 04/12/2026.**

- **M4.06.e1 concluída.**
  - `packages/game-types/src/quests.ts` e `packages/game-engine/src/quests.ts` trazem `validateQuestCatalog`, que recusa equipamento, pó pelo `dustItemId` das regras de aprimoramento, item inexistente, ciclo e cadeia não linear, e `evaluateQuests`.
  - `evaluateQuests` devolve `claimed`, `claimable`, `active` e `locked`. A missão `locked` mostra o progresso sem poder ser reivindicada, e as reivindicações precisam formar um prefixo da cadeia.
  - Há onze objetivos, cada um com a origem do fato no schema: personagens, nível, pontos alocados, habilidades, vitórias por localidade, runs de dungeon, treinos, nível de profissão, unidades fabricadas, Mercador e anúncios.
  - Evidência: `test/quests.test.ts`, com 35 testes.
  - Pendência para a e2: se uma versão futura do catálogo remover uma missão, a API precisa filtrar as reivindicações antigas antes de chamar `evaluateQuests`.
- **M4.06.c, parte do motor, concluída (D-330).**
  - `LocationEncounter.maxDurationMs` é opcional e validado. O motor já usava `encounter.maxDurationMs ?? rules.encounterMaxMs` na montagem do combate e o grava no `initialInput` do checkpoint.
  - `test/pve-encounter-duration.test.ts` (23 testes) compara digests de 17 definições de produção, gerados com o motor anterior, e prova a equivalência com o campo explícito.
  - O `engineVersion` não mudou, porque a alteração é aditiva e fica na camada de atividade.
- **M4.06.h, primeira parte, concluída.**
  - `apps/simulator/src/targets.ts` registra os alvos `alpha` (padrão) e `class-gear` (os executores de produção).
  - `--activity solo-location` com `--target`, `--location`, `--levels` e `--profiles` mede, por classe, perfil e nível, as vitórias, as derrotas, o XP, o ouro e os itens por hora, as horas por nível e as durações por monstro (p50, p90 e p95), com versões e semente.
  - Seis comandos antigos do CLI deram saída idêntica byte a byte.
  - Evidência: `test/simulator-targets.test.ts`, com 13 testes.
  - Exemplo: `class-gear` em Campos Verdes no nível 10, 1 h, semente `m1-simulator`, sem derrotas, com encontros medianos de 3,3 a 7,9 s.
  - Pendência: o perfil `equipped` ainda usa o inventário da dungeon `.3`.
- **M4.06.b e M4.06.c no conteúdo, prontas para integração.**
  - `game-types/src/world.ts` e `game-engine/src/world.ts` trazem `validateWorldCatalog`. Ela recusa monstro sem taxonomia, chefe fora do encontro único, região repetida ou vazia e localidade em duas regiões.
  - `world-monsters.ts` traz os 9 monstros e 6 habilidades de monstro, no conteúdo de combate `0.1.0-experimental.13`, derivado de `classGearContent`.
  - `world-regions.ts` traz as 4 localidades, com as regras `pve-activity-0.1.0-experimental.11`. O chefe tem `maxDurationMs` de 180 s, fragmento a 100% e nenhum Lendário.
  - `world-catalog.ts` (`world-0.1.0-experimental.1`) traz a taxonomia 8/4/2 e as regiões `starting-region` e `eldoria-wood`.
  - Evidência: `test/world-content.test.ts`, com 28 testes. Um Paladino de nível 20 vence o chefe em cerca de 106 s, que sem o campo seria empate aos 60 s.
  - Falta registrar os executores e chamar `validateWorldCatalog` no boot da API.
- **M4.06.d concluída.**
  - Inventário `inventory-0.1.0-experimental.8` (`currentInventoryContent`): 58 equipamentos-base e 10 materiais novos.
  - Profissões `.4`: 9 nós e 39 receitas (Alquimia 4, Joalheria 8, Ferraria 10, Marcenaria 9, Costura 8).
  - NPC `.2`: o Mercador só compra os materiais novos.
  - Aprimoramento e reciclagem `.2`: os mesmos números das `.1`, apontando para o `.8`.
  - Novos executores de coleta e fabricação registrados em `main.ts` e `e2e-server.mjs`.
  - **Hipótese experimental.** `requireCurrentRules` aceita instâncias aprimoradas por versões de números idênticos às vigentes. Regras de números diferentes continuam recusadas, e um sucesso grava a versão atual. Evidência: `blacksmith.integration.ts`.
  - Evidência: `apps/api/test/region2-economy.test.ts` (18 testes) e 176 integrações com PostgreSQL.
- **M4.06.c (API) e M4.06.b concluídas.**
  - `apps/api/src/activities/production-runners.ts` reúne os executores de produção. Os quatro do Bosque (`pve-solo:<localidade>:pve-activity-0.1.0-experimental.11`, com `worldContent` e `worldRules`) entram depois dos atuais.
  - A regra "o último executor não aposentado vence" passou para `indexRunners()`, com teste de ordem.
  - `world-content.ts` valida no boot o catálogo de mundo e os drops contra o inventário vigente.
  - `packages/game-content/src/current.ts` (`currentContent`) é a fonte única do conteúdo vigente.
  - O contrato `locationEncounter` ganha `category` e `maxDurationMs`, ambos opcionais.
  - `test/mvp-scope.test.ts` confere 14 monstros (8/4/2), 2 regiões, 1 dungeon, 60 habilidades, 58 equipamentos-base, 39 receitas, 10 missões e os três NPCs.
  - `region2-activity.integration.ts` cobre:
    - expedição e replay na Orla;
    - 409 abaixo do nível mínimo nas quatro localidades;
    - vitória e fragmento no chefe de nível 20;
    - o checkpoint com 180 s;
    - a publicação das localidades.
  - Sem habilidades nem equipamento, o Paladino morre no chefe e na Orla. Isso fica para a M4.07.
- **M4.06.e2 concluída.**
  - Migração `0021_quests`: tabela `account_quest_claims`, com PK `(account_id, quest_id)` e `operation_id` único, e o valor `quest-claim` no enum.
  - `GET /quests` e `POST /quests/:id/claim`, com `Idempotency-Key`. A reivindicação trava a conta, avalia de novo sob o lock e paga ouro e itens na própria operação `quest-claim`.
  - Os fatos vêm de `characters`, `character_skills`, `activity_settlements` (JSONB, com `runner_id` mapeado por `ActivitiesService.runnerLocation`), `arena_training_matches`, `character_professions`, `economy_operations` e `market_listings`.
  - O catálogo `quests-0.1.0-experimental.1` traz os textos em pt-BR e é validado no boot.
  - Evidência: `quests.integration.ts` (11 testes, com concorrência, replay, cadeia, atomicidade e isolamento) e `quest-content.test.ts`.
  - **Divergência pendente.** As linhas do catálogo somam 35 poções, mas D-336 diz 40.
- **M4.06.f concluída.**
  - 9 sprites estáticos e 4 cenários de 512×288 em `apps/web/src/assets/combat/`.
  - `battlefieldFor` escolhe o fundo por localidade, com fallback seguro.
  - O gerador determinístico ficou em `docs/arte/geradores/m406/`. As convenções estão em `docs/arte/direcao-dos-sprites.md`.
  - Evidência: `test/monster-art.test.ts`.
  - Pendência: as telas ainda não passam `locationId` ao `ReplayStage`, que por ora infere o cenário pelo monstro.
- **M4.06.h concluída (medição da região 2).**
  - **Alvo e perfil.** O alvo `world` do simulador espelha `currentContent`: Campos Verdes e Covil com `class-gear`, e o Bosque com `worldContent`, `worldRules` e `pve-activity-0.1.0-experimental.11`, motor `0.1.0-experimental.6`. O perfil `equipped` desse alvo usa `bestEquipment` (`apps/simulator/src/builds.ts`): a peça elegível de maior nível mínimo por slot, comum, sem aprimoramento, com o inventário `.8`.
  - **Comandos.** Sementes `m4.06-world` e `m4.06-world-validacao`, 12 h, perfis `reference`, `planned` e `equipped`. Campos Verdes e Orla nos níveis 10, 15, 20 e 30; Matagal em 15, 20 e 30; Vale e Clareira em 20 e 30. O formato é `node apps/simulator/dist/cli.js --activity solo-location --target world --location <id> --levels <lista> --profiles reference,planned,equipped --hours 12 --seed <semente>`.
  - **Rendimento.**
    - O XP por hora varia em média 0,7% entre as sementes (no máximo 3,4%).
    - O perfil `planned` reproduz a calibração do catálogo. Na Orla, no nível 10, rende de 2.376 a 3.993 XP/h e de 659 a 1.111 de ouro por hora, com 1,8 h por nível.
    - No Vale, no nível 20, são 4,1 h por nível.
    - Contra Campos Verdes no nível 10, a mediana de XP por hora é 1,41 vez no `planned` e 1,62 vez no `equipped`.
  - **Chefe.** O p95 máximo é 94,5 s, sem empate nem encontro no limite de 180 s. Nos perfis `planned` e `equipped`, as seis classes vencem 100% dos chefes.
  - **Problemas para a M4.07.**
    - Alta gravidade: no perfil `reference`, sem pontos livres gastos, Clérigo e Paladino perdem todos os combates contra o chefe no nível 20.
    - Média gravidade:
      - O Clérigo `reference` morre de 7,5 a 9,4 vezes por hora na Orla e no Matagal.
      - A Tecelã Venenosa derrota o Clérigo `planned` em cerca de 10% dos encontros.
      - No nível 30, o chefe rende mais XP por hora que a caça para Ladino e Mago.
      - Encontros comuns de 0,9 a 4,9 s para as classes rápidas, o que já ocorre em Campos Verdes.
      - A razão entre a melhor e a pior classe vai de 1,57 a 2,93 no Bosque e de 1,6 a 3,2 em Campos Verdes. É um tema de classe, não da região.
    - Baixa gravidade: o limite de 180 s fica sem uso e o chefe dura de 11 a 26 s para as classes rápidas.
  - **Hipóteses, não aplicadas.**
    - Investigar dano e sobrevivência de Clérigo e Paladino antes dos monstros.
    - Reduzir o XP do Guardião para 66 a 72.
    - Baixar o limite do chefe para 120 s.
    - Reforçar comuns a partir do Matagal.
    - Fixar níveis recomendados por localidade.
    - Mirar uma razão de 1,3 a 1,4 entre a melhor e a pior classe.
  - **Limites da medição.** Sem poções, raridade nem aprimoramento. O nível 30 fica fora da faixa de desenho.
- **Verificação.** Passaram typecheck, lint, `db:check`, 649 testes do workspace em duas execuções e 165 integrações com PostgreSQL. A config raiz do Vitest passou a usar `testTimeout` de 15 s, porque a equivalência de 12 h leva cerca de 4,5 s isolada.

**Andamento em 17/12/2026.**

- **M4.06.e3 concluída.** O Diário de missões fica no palco do Acampamento, abaixo de Primeiros passos, com progresso, recompensa e reivindicação em `QuestClaimDialog.vue` (diálogo adaptativo e `Idempotency-Key`). Arquivos: `apps/web/src/quests.ts`, `apps/web/src/stores/quests.ts` e a seção Missões de `apps/web/src/content/guide.ts`. Evidência: `apps/web/e2e/quests.spec.ts` e `e2e/guide.spec.ts` (busca por Missões) nas cinco larguras.
- **M4.06.g concluída.** As quatro localidades do Bosque têm marcador e terreno em `apps/web/src/content/world-map.ts`, rótulos em `labels.ts` e seções no guia. `test/web-labels.test.ts` exige rótulo para toda localidade, monstro, item, nó e receita vigentes e posição no mapa para toda localidade publicada, sem sobreposição. `e2e/world.spec.ts` cobre os quatro marcadores e os diálogos do Bosque, e `e2e/guide.spec.ts` a busca por Eldoria. A pendência da M4.06.f também foi resolvida: `ReplayPlayer` passa `locationId` ao `ReplayStage`.
- **M4.06.i concluída.** A primeira verificação, com Node 24, teve 10 falhas de teste e o erro TS1543. Nenhuma indicava mudança de resultado:
  - os digests congelados da dungeon em `test/pve-encounter-duration.test.ts` serializavam o lote inteiro e mudaram só porque o lote ganhou `dungeonRuns` e `dungeonHighestStage` (Balanço do Covil, commit `11cd75a`). O digest agora ignora esses dois campos de apresentação e os digests congelados continuam os do motor anterior;
  - `region2-activity.integration.ts` fixava o executor `pve-activity-0.1.0-experimental.11`; agora usa o executor vigente de cada localidade por `indexRunners(productionRunners)`, que hoje é o `.13` (D-338 e D-339);
  - `currentContent` (`packages/game-content/src/current.ts`) apontava para `regionTwoNpcCatalog` (`.2`); agora usa `currentNpcCatalog` (`.3`, D-340), o mesmo da API. `test/mvp-scope.test.ts` passou a exigir o Mercador sem estoque à venda;
  - `test/armor-art.test.ts` importa o JSON com `with { type: "json" }`.
- **Verificação final em 17/12/2026, com Node 26.13.1.**
  - Passaram typecheck (raiz, API e web), lint (um aviso anterior), build, `db:check` e a harness (2 testes, 1 ignorado).
  - Workspace: 809 de 809 testes, `mvp-scope` incluído. PostgreSQL: 182 de 182.
  - Playwright com API simulada: 846 casos aprovados e 4 ignorados nas cinco larguras.
  - **Regressão fora da M4.06.** `test:flow` (API real) teve 5 aprovações e 11 falhas, todas em seletores da interface: textos do HUD como "Ouro: 6", "Em expedição" ambíguo e esperas de clique. As specs de `apps/web/e2e-flow/` não mudam desde `11cd75a`, e o redesign da interface (`5e9a68d`) não as atualizou. Nenhuma falha toca conteúdo, regras ou API da M4.06.
- **Fluxos com API real adaptados ao redesign, 17/12/2026.** Só as specs de `apps/web/e2e-flow/` mudaram:
  - recrutamento, Mundo e Profissões dentro do painel (`panelOf`), porque o HUD da equipe repete botões e estados atrás dele;
  - saldo de ouro visível no HUD ou no cabeçalho do painel (`goldBalance`);
  - o botão Sincronizar saiu: `syncNow` (`e2e-flow/helpers.ts`) usa o indicador "Atualizado…" (`sync-stamp`);
  - a conta sai pelo diálogo "Conta" (desktop) ou "Mais" (celular);
  - a ficha do recrutado é esperada pela URL antes de lê-la, e o replay do Covil aceita "Dungeon concluída";
  - as botas aparecem em duas camadas (pés perto e longe);
  - na suíte completa, o desktop chega ao limite intencional de cadastro e login (10 por minuto por IP, `auth.module.ts`). `submitLogin` espera a janela e reenvia uma vez quando a API responde 429; o vertical-slice tem prazo de 240 s.
  - Evidência: `pnpm --filter @medieval-rpg/web test:flow` com 16 de 16 aprovados em 320 e 1280 px, com Node 26.13.1; lint e typecheck da web passaram.
- A divergência das poções (35 no catálogo contra 40 em D-336) continua aguardando decisão e não altera os critérios de aceite.

Depois de b, as trilhas c, d, e1, f e h podem correr em paralelo. `main.ts`, `pve-runner.ts`, `game-content/src/index.ts`, `labels.ts` e `world-map.ts` são compartilhados entre trilhas e pedem ordem de integração.

**Riscos.**

- O teto de D-235 deixa pouca margem.
- Um patamar de nível novo acopla aprimoramento, reciclagem e preços.
- Sem `maxDurationMs`, o chefe solo fica limitado a 60 s, e a primeira derrota encerra a expedição (D-288).
- Na alternativa A, missões não contam abates por monstro e só veem o que já foi liquidado.
- Recompensas de missão abrem um canal novo de emissão de ouro, ainda não medido pela M4.07.

### M4.07 — Simulação econômica, balanceamento e ativação da arena ranqueada

#### Estrutura e arquitetura, 17/12/2026

Proposta de execução. Nenhum item desta seção foi aprovado, exceto E-11 (D-342), E-01 (D-343), E-06 (D-344) e E-04, E-05 e E-10 (D-345). As demais questões dependem de decisão; as subtarefas a e b não dependiam e foram concluídas.

**Critério de aceite.** Medir a emissão e a remoção de ouro, a oferta, a demanda, o consumo, os preços e a produtividade por hora-personagem, com versões e sementes registradas. Antes de habilitar `RANKED_ARENA_ENABLED`, triar as composições dominantes e a duração das partidas no nível 30.

**Estado de partida.**

- **Simulador.**
  - Já mede só a emissão do PvE: ouro, itens e equipamentos por hora em `dungeon-vs-solo`, `solo-career` e `solo-location`.
  - Todas as execuções passam `reserved: []`. Por isso nenhuma poção é consumida, e o `potionsUsed` do motor não aparece nos relatórios.
  - Não simula profissões, Capital, aprimoramento, reciclagem, mercado, missões nem redefinição.
  - O motor já tem as funções puras que faltam: `crafting-activity`, `gathering-activity`, `enhancement`, `recycling`, `market`, `npc-catalog` e `quests`.
- **Arena ranqueada.**
  - `mvpRankedArena` deriva de `mvpGearArenaTraining`, com o conteúdo de combate `.11`. O treino usa `classGearArenaTraining`, com o `.12`.
  - `captureTeam` (`ranked-arena.service.ts`) valida as builds contra o `.11`, que não tem as armas de patamar 3. Pela leitura do código:
    - um trio com uma dessas armas recebe 409 como desafiante e fica de fora como defensor;
    - o Machado de ferro ataca a cada 2,5 s na ranqueada e a cada 2,0 s no treino.
  - Confirmar com um teste na M4.07.a. A correção exige uma versão ranqueada nova (M4.07.f).
- **Fluxos econômicos.** Cada operação grava uma linha em `economy_operations` (`kind` e `reason`). O ouro vai para `wallet_transactions` e os itens para `inventory_movements`.

| Fluxo | Classe | Origem dos valores | Registro |
| --- | --- | --- | --- |
| Expedição solo: ouro, materiais, poções e equipamentos | Emissão | Encontros de `experimental-vertical-slice.ts`, `mvp-gear.ts` e `world-regions.ts`; executores `.12` e `.13` | `assets` / `activity-settlement`; detalhe em `activity_settlements.summary` |
| Covil das Presas | Emissão | `mvp-dungeon.ts` e `class-gear.ts`; `pve-dungeon-...8` | O mesmo da expedição |
| Poções reservadas e consumidas | Remoção no consumo | Regra `potion` dos executores; limiar de D-339 | Reserva em `activity-reserve`. A devolução se soma ao loot na liquidação, e o consumo só aparece em `summary.consumed` |
| Missões | Emissão de ouro, poções e materiais | `quests-0.1.0-experimental.1`: 950 de ouro e 35 poções (D-336 diz 40) | `quest-claim` |
| Arma inicial | Emissão de um equipamento | `starterWeapons`, uma por classe e conta (D-328) | `assets` / `starter-weapon` |
| Venda ao Mercador | Emissão de ouro e remoção do item | `npc-0.1.0-experimental.3`. Equipamento de 6 a 250 de ouro, ×1, ×3 ou ×6 pelo patamar; o aprimoramento não muda o preço | `npc-sell`, com `equipment_destructions` |
| Compra no Mercador | Não existe desde D-340 | `sells: []` | `npc-buy` não é usado |
| Receitas do Vendedor | Remoção de ouro | De 60 a 150 de ouro | `recipe-purchase` |
| Redefinição de pontos | Remoção de ouro | `alpha-progression.ts`, sem ID de versão | `character-reset` |
| Aprimoramento | Remoção de ouro e de pó, com sucesso ou falha | `enhancement-0.1.0-experimental.2` | `enhance`, com `enhancement_attempts` |
| Reciclagem | Remoção do equipamento e emissão de pó, a única fonte de pó (D-315) | `recycling-0.1.0-experimental.2` | `recycle`, com `equipment_destructions` |
| Fabricação | Remoção do ouro e dos insumos consumidos; emissão dos produtos, entre eles as poções | `professions-0.1.0-experimental.4` | Reserva em `activity-reserve`. Sobra e produtos em `activity-settlement`; detalhe em `summary.profession` |
| Coleta | Emissão de materiais | Nós de `professions.ts` | `activity-settlement` |
| Anúncio no mercado | Transferência para custódia | `market-0.1.0-experimental.1` | `market-list` / `market-cancel` |
| Compra no mercado | Transferência entre contas; só a taxa é removida | `feeBps` 500 (D-321) | `market-buy` e `market-sale`. A taxa fica só em `market_trades.fee_gold` |
| Arena | Sem recompensa econômica | — | — |
| Exclusão de personagem | Sem devolução: os itens equipados voltam ao inventário da conta | — | `character-delete` |

A conta só obtém poções por drops, missões e pela Alquimia (3 Folhas-de-prata e 2 de ouro rendem 2 poções). Um relatório sobre o banco precisa:

- separar os fluxos de `assets` pelo `reason`;
- tirar as devoluções de reserva do `summary`;
- ler a taxa em `market_trades`.

**Decisões pendentes.** A recomendação de cada uma é só ponto de partida.

- **E-01. Sinais econômicos.** Decidida em D-343 (18/12/2026), a partir da proposta da M4.07.d. Os sinais 1 a 4 foram aprovados como estão: profissões de 0,3 a 1,0 vez a caça, Covil de 1 a 3 vezes as profissões na ausência, poções e remoção de pelo menos 30%. O sinal 5, crescimento do estoque de ouro, não foi aprovado. Os valores estão em 14A.3 do projeto.
- **E-02. Conta sintética.** Sem jogadores, o comportamento é hipótese (D-341). Recomendação: de três a quatro perfis declarativos (caçador, fabricante, misto e aprimorador), com horizonte de 7 e 30 dias. Cada perfil decide o que vende, recicla e aprimora. Por D-342, o dia separa horas de jogo ativo, com expedições solo reiniciadas a cada fim, de uma ou duas ausências de até 12 h (D-288) ocupadas por dungeon, coleta ou fabricação.
- **E-03. Preços de mercado.** Sem jogadores, não há preço observado. Recomendação: não simular a formação de preços. Estimar uma faixa por custo de produção, com o piso do Mercador e o custo em horas-personagem, e medir a taxa sobre volumes hipotéticos de transferência.
- **E-04. Dispersão entre classes no PvE.** Decidida em D-345 (18/12/2026): razão de no máximo 1,4 entre a melhor e a pior classe em ouro por hora no PvE solo, com perfil `equipped`, 10 poções, mesma localidade e nível, com reinício. Na M4.07.a, a razão foi de 2,1 a 4,0.
- **E-05. Suprema na primeira prioridade** (linha 3 da triagem da M3.07). Decidida em D-345 (18/12/2026): reduzir o custo percentual de mana das supremas em nova versão de conteúdo; sem orientação nova na interface.
- **E-06. Referência de D-292.** Decidida em D-344 (18/12/2026): perfil `equipped` nos dois lados, solo por hora com reinício (D-342), 10 poções por personagem e expedição (30 para o trio) com o limiar padrão, e os níveis 8, 15, 25, 35 e 45.
- **E-07. Critério para ativar a ranqueada.** Os limiares de 65% e de 30 a 90 s são sinais, não portas. Recomendação: ativar quando nenhuma composição passar de 65% nas duas sementes, com os perfis de referência e planejado v1, e a mediana no nível 30 for de pelo menos 30 s. Se isso não for atingido, ativar só com aceite explícito do risco restante.
- **E-08. Lendário** (D-334). Decidir o peso nas tabelas e quais itens podem ser Lendários.
- **E-09. Poções das missões.** O catálogo tem 35 e D-336 diz 40.
- **E-10. Primeira expedição.** Decidida em D-345 (18/12/2026): com as 5 poções da primeira missão, o recruta de nível 1 em Campos Verdes vence pelo menos 5 encontros antes de cair em 80% das sementes, nas seis classes. Na M4.07.e, o recruta como a API o cria, sem habilidades, vence de 4 a 9 encontros (mediana por classe); só o Clérigo falha, com 28% a 35%.
- **E-11. Duração das expedições solo sob D-338.** Decidida em D-342 (17/12/2026): expedições curtas são aceitas, sem meta de duração mínima; o idle de longa ausência fica com a dungeon e as profissões. Medir a expedição solo por expedição e por hora de jogo ativo, com reinício.

**Arquitetura.**

- **Classificação dos fluxos.** Uma tabela declarativa, `game-content/src/economy-flows.ts`, associa cada `kind` e `reason` a emissão, remoção, transferência ou reserva. O simulador e o relatório da API usam a mesma tabela. Um teste recusa operação sem classe.
- **Relatório do banco.** Uma função e um script de linha de comando em `apps/api/src/economy/`, sem endpoint nem dashboard (D-111). Eles agregam por classe e fonte e conferem duas conservações:
  - a soma de `wallet_transactions` iguala o saldo;
  - a taxa iguala a diferença entre `market-buy` e `market-sale`.
- **Simulador.** Nova `--activity economy` em `apps/simulator/src/economy.ts`, que só compõe o motor:
  - PvE com reserva e limiar de poções;
  - coleta e fabricação;
  - aprimoramento e reciclagem com o PRNG do motor;
  - venda ao Mercador, missões e taxa do mercado.

  Produz um ledger sintético com fonte, classe, ouro, item, patamar e raridade, agregado por conta-dia e por hora-personagem, em JSON e CSV. Registra as versões e as sementes `m4.07-economy` e `m4.07-economy-validacao`. As atividades existentes passam a reservar poções e a informar `potionsUsed`.
- **Versões.** Toda mudança de coeficiente sai em versão nova, com executores novos registrados depois dos atuais. As versões publicadas não mudam. `currentContent` continua alinhado à API (`region2-activity.test.ts`). A ranqueada ganha `pvp-ranked-0.1.0-experimental.2` sobre o conteúdo de combate vigente, e a `.1` fica para reproduzir partidas.
- **Ativação.** A flag continua `false` por padrão no código. Ligá-la é configuração do ambiente, depois de E-07, com a seção Arena do guia atualizada.

**Subtarefas.**

- **M4.07.a. Linha de base.** Não depende de decisão.
  - Repetir com o conteúdo vigente, nas sementes `m4.07-*`: `solo-location --target world`, `dungeon-vs-solo` (alvos `class-gear` e `world`), `pvp-matrix --ranked` nos níveis 10 e 30 e `ranked-population`.
  - Acrescentar reserva de poções e `potionsUsed` às atividades do simulador.
  - Reproduzir a amostra da primeira expedição.
  - Escrever o teste que confirma a falha da ranqueada com as armas de patamar 3.
- **M4.07.b. Classificação e relatório do banco.** Não depende de decisão.
  - Criar `economy-flows.ts`, o relatório e o script.
  - Uma integração com PostgreSQL cobre cada fluxo da tabela e as duas conservações.
  - Corre em paralelo com a.
- **M4.07.c. Modelo econômico no simulador.** Depende de b e das hipóteses de E-02 e E-03, que podem começar pela recomendação, marcadas como experimentais. Modela a expedição solo como em D-342: horas ativas com reinício e consumo de poções, ausências com dungeon ou profissões. Testes:
  - determinismo;
  - conservação do ledger sintético;
  - cada fonte contada uma vez;
  - equivalência de 7 dias corridos contra a mesma simulação feita em cortes.
- **M4.07.d. Medição econômica.** Depende de c.
  - Emissão, remoção e transferência por fonte e faixa de nível.
  - Estoque por patamar e raridade.
  - Poções produzidas contra consumidas.
  - Arbitragem do Mercador contra a fabricação.
  - Preço efetivo do pó (8 a 12 de ouro, M4.02).
  - Custo esperado do aprimoramento até +10.
  - Parte do ouro que vem das missões.
  - Fecha com uma triagem por gravidade, como a da M3.07, e propõe os valores de E-01.
- **M4.07.e. Balanceamento PvE por classe.** Depende de a; E-04, E-05 e E-10 foram decididas em D-345. Trata:
  - Clérigo e Paladino com perfil `reference` diante do chefe no nível 20;
  - mortes do Clérigo na Orla e no Matagal;
  - a dispersão entre classes, até a razão de 1,4, e o custo de mana das supremas;
  - o XP do Guardião e o limite de 120 s do chefe;
  - os encontros iniciais de Campos Verdes, até 5 vitórias da primeira expedição em 80% das sementes.

  Primeiro propõe valores, depois aplica os aprovados em versões novas.
- **M4.07.f. Arena ranqueada.** Depende de a e de E-07.
  - Criar a versão ranqueada sobre o conteúdo vigente.
  - Calibrar supremas e passivas nas regras da ranqueada e a duração no nível 30.
  - Repetir as duas sementes da M3.07 e a `ranked-population`.
  - Ligar a flag e atualizar o guia.

  Compartilha o conteúdo de combate com e. Prefira ajustes em `combatRules` da ranqueada. Quando a mudança for no conteúdo, integre e e f na mesma versão de combate ou em sequência.
- **M4.07.g. Recompensas e D-292.** Depende de e e de E-08; E-06 foi decidida em D-344.
  - Fazer o `dungeon-vs-solo` medir o lado solo com reinício, como o `solo-location`, por hora de jogo ativo (D-342). Hoje ele mede uma só expedição.
  - Medir D-292 pelo método de D-344: perfil `equipped`, 10 poções por personagem, níveis 8, 15, 25, 35 e 45. O solo de cada nível usa a localidade de caça de maior nível liberada, como no simulador econômico.
  - Conferir também o sinal 2 de D-343, Covil contra profissões na ausência.
  - Calibrar drops, fragmentos, a raridade Lendária e os equipamentos por hora-personagem.
- **M4.07.h. Calibração econômica aplicada.** Depende de d, g e E-09.
  - Calibrar preços do Mercador, chances e custos do aprimoramento, pó da reciclagem e recompensas de missão.
  - Dar versão ao custo de redefinição.
  - Mudar a taxa de 5% exige revisar D-321.
- **M4.07.i. Regressão e encerramento.**
  - Repetir as medições com as versões finais e as sementes de validação.
  - Atualizar os digests congelados.
  - Rodar typecheck, lint, build, `db:check`, o workspace, as integrações, o Playwright e o `test:flow`.
  - Atualizar o guia, a memória do projeto e o estado da tarefa.

Os passos a e b correm em paralelo. Depois deles, c leva a d, e e leva a g, e f pode fechar antes da economia se E-07 for decidida. O passo h espera d e g, e i fecha.

**Riscos.**

- Sem jogadores, comportamento e preços são hipóteses. Os resultados medem sensibilidade, não fazem previsões.
- Ajustes de combate para o PvP mudam também o PvE quando tocam o conteúdo.
- Cada versão nova de conteúdo arrasta executores, `currentContent`, digests e testes de alinhamento.
- Custo de execução: cada matriz de 20.000 partidas leva de 40 a 54 s. Uma população de 30 dias pode pedir paralelismo fora do motor.
- Se o Mercador pagar mais que o custo da coleta e da fabricação, a conta gera ouro sem limite. Esta é a primeira verificação da M4.07.d.

#### Andamento em 17/12/2026

**M4.07.b concluída.**

- **Classificação.** `packages/game-content/src/economy-flows.ts` lista 14 fluxos, cada um com uma classe por ativo (ouro, pilhas e equipamentos). Também lista as operações neutras e as lidas pelas liquidações. As recompensas e o consumo das atividades vêm de `activity_settlements.summary`, separados por categoria de executor (combate, coleta e fabricação), porque a liquidação credita loot e devolução numa só operação. A taxa vem de `market_trades.fee_gold`.
- **Relatório.** `apps/api/src/economy/economy-report.ts` lê tudo numa transação `repeatable read` somente leitura, para todas as contas ou para uma lista delas. Confere:
  - o ledger contra o saldo;
  - a liquidação contra as recompensas mais a devolução;
  - a reserva contra o consumo, a devolução e o que ainda está reservado;
  - cada troca do mercado e a taxa;
  - a decomposição por fluxo contra o saldo, o estoque de cada item e as instâncias de equipamento.

  O script `pnpm --filter @medieval-rpg/api economy:report [--account <uuid>]...` imprime JSON com inteiros em texto decimal. Ele sai com código 2 se alguma conferência divergir. No banco de desenvolvimento, que está vazio, todas passaram.
- **Testes.**
  - `apps/api/test/economy-flows.test.ts`: IDs únicos, um destino por operação, todo par `kind`/`reason` aberto pela API classificado (varredura do código) e todo valor do enum classificado, exceto `npc-buy`, sem uso desde D-340.
  - `apps/api/test/economy-report.integration.ts`: duas contas percorrem missão, expedição com poções, fabricação interrompida, venda ao Mercador, receita, reciclagem, aprimoramento e compra parcial no mercado. Os valores de cada fluxo e as conferências fecham com as duas contas e só com a compradora. Nesse caso, o pagamento ao vendedor aparece como transferência de −28.
- **Limite.** No banco de testes compartilhado, a conferência global do ledger não fecha, porque alguns testes semeiam saldos direto na carteira, como o teto de ouro de `quests.integration.ts`. O teste global confere só as trocas do mercado.

**M4.07.a concluída.**

- **Simulador.** `solo-location` e `dungeon-vs-solo` aceitam `--potions <n>`, a reserva por personagem e expedição (a dungeon reserva 3 × n para o trio), e `--potion-threshold <1-100>`, só para regras com cura em combate. Os relatórios passam a mostrar poções usadas e obtidas por hora e os encerramentos por falta de poções (`suppliesEnds`). Sem as opções, os resultados não mudam: os testes comparam a medição com e sem reserva zero.
- **Teste da ranqueada.** `test/ranked-arena.test.ts` confirma a lacuna: a ranqueada não tem as seis armas de patamar 3 e o Machado de ferro ataca a cada 2,5 s, contra 2,0 s no treino. O teste `test.fails` passará a falhar quando a M4.07.f corrigir a versão; aí ele deve virar `test`.
- **Comandos.** Saídas em JSON fora do repositório, com Node 26.13.1, motor `0.1.0-experimental.7`, executores solo `pve-activity-0.1.0-experimental.13` (conteúdo `.12` em Campos Verdes e `.13` no Bosque) e Covil `pve-dungeon-0.1.0-experimental.8`.
  - Solo: `--activity solo-location --target world --location <id> --levels <lista> --profiles reference,planned,equipped --hours 12 --seed m4.07-baseline`, com os níveis da M4.06.h. A variante com poções usa os perfis `planned,equipped` e `--potions 20`.
  - Primeira expedição: `--levels 1 --profiles reference` em Campos Verdes, com e sem `--potions 5`.
  - Dungeon: `--activity dungeon-vs-solo --target world --level 8 --hours 12` com `--profile planned`, `equipped` e `equipped --potions 20`.
  - Arena: `--activity pvp-matrix --ranked --runs 50`, nos níveis 30 (`m3.07-pvp`) e 10 (`m3.07-pvp-validacao`), perfis `reference` e `planned --variant 1`. Também `--activity ranked-population` com `m4.04-population` e `m4.04-population-validacao`.
  - 21 execuções, seis em paralelo. A mais longa levou 14 min.
- **Arena ranqueada.** Reproduz a M4.04 número por número:
  - mediana de 24,3 s (referência) e 20,6 s (planejada) no nível 30, e de 41,5 s e 40,6 s no nível 10;
  - 6, 7, 6 e 7 composições acima de 65%;
  - empates de 0,31% a 0,87%, todos por eliminação mútua.

  Sem as supremas e passivas calibradas, só a duração no nível 30 continua abaixo da faixa. A população atende 384/384, 768/768, 140/144 e 375/384, e 384, 768, 128 e 383 na validação. O teto defensivo fica entre 15 e 23.
- **Expedições solo sob D-338 (achado de alta gravidade).** Com os encontros encadeados sem descanso, a expedição termina na primeira morte, e as medianas por hora da M4.06.h, medidas com o executor `.11`, já não descrevem o jogo vigente. Duração média de uma expedição, por classe, sem poções:
  - de 0,4 a 2,2 min no nível 10 de Campos Verdes;
  - de 0,4 a 3,3 min nas três localidades de caça do Bosque, em todos os níveis e perfis;
  - de 1 a 16 min em Campos Verdes acima do nível 15 com o perfil `equipped`. Só personagens muito acima da localidade passam do prazo, como o Clérigo e o Arqueiro equipados no nível 30.
  - A primeira expedição do recruta dura 0,4 min, em 1.466 a 1.886 expedições por classe em 12 h. Com 5 poções, 0,7 a 0,95 min.

  Com 20 poções e o limiar padrão, a expedição dura de 3 a 30 min e termina por falta de poções, não por morte. O consumo fica em 38 a 260 poções por hora (medianas por localidade e perfil), contra 33 a 62 obtidas por hora como loot.

  No jogo, cada fim exige reinício manual (D-338). Um personagem ausente fica parado a maior parte das 12 h, e o idle depende de muitas poções. Questão **E-11**, decidida em D-342: expedições curtas são aceitas.
- **Dungeon e D-292.** A comparação de `dungeon-vs-solo` mede o lado solo com uma só expedição, que sob D-338 dura de 0,6 a 17 min no nível 8. A razão (3,49× com o perfil `planned`, 4,42× com o `equipped`, 4,21× com o `equipped` e 20 poções) não é comparável à da M3.07. É preciso medir o solo com reinício, como faz o `solo-location`, antes de rever D-292 (M4.07.g).
  - O Covil com o perfil `equipped` no nível 8 faz cerca de 138 runs por hora (26 s por run), sem falhas, contra a referência de 3 a 10 min por dungeon (14A.3).
  - O trio obtém cerca de 183 poções por hora no Covil. É a maior fonte de poções medida até aqui.
  - Com o perfil `planned`, 11 das 20 composições terminam antes do prazo pelo limite de falhas.
- **Dispersão entre classes.** A razão entre o ouro por hora da melhor e da pior classe vai de 2,1 a 4,0 nas localidades de caça, em todos os perfis. A pior é quase sempre o Clérigo ou o Paladino, e a melhor o Ladino ou o Arqueiro. Confirma a linha 4 da triagem da M3.07 e a M4.06.h.
- **Verificação, com Node 26.13.1.**
  - Passaram typecheck (raiz e API), lint (só o aviso anterior em `test/body-art-v2.test.ts`), build e `db:check`.
  - Workspace: 817 testes aprovados e 1 falha esperada (`test.fails` da ranqueada). Na primeira execução, um teste de `six-classes` ainda esperava o texto antigo da configuração ("sem poções"); depois da correção, o arquivo passou.
  - Integrações com PostgreSQL: 184 de 184, entre elas as duas novas de `economy-report.integration.ts`.
  - Sem mudança na interface, por isso nem Playwright nem guia.

**E-11. Duração das expedições solo sob D-338.** Opções levantadas:

- recuperação parcial de HP entre encontros, como os executores até o `.11`;
- monstros e níveis recomendados que permitam dezenas de minutos sem poções;
- mais poções por drop e Alquimia;
- aceitar expedições curtas e medir o idle pela dungeon e pelas profissões.

**Decidida em 17/12/2026 (D-342): aceitar expedições curtas.** D-338 e o reinício manual não mudam. Consequências para a M4.07:

- as taxas solo passam a ser medidas por expedição e por hora de jogo ativo, com reinício (`solo-location` já faz isso);
- E-02 separa horas ativas de ausências, e a M4.07.c modela as ausências com dungeon e profissões;
- a M4.07.g ajusta o `dungeon-vs-solo` antes de rever D-292;
- o consumo de poções do solo (38 a 260 por hora ativa na linha de base) entra no sinal de E-01 sobre produção e consumo de poções.

#### Andamento em 18/12/2026

**M4.07.c concluída.** As hipóteses de E-02 e E-03 seguem a recomendação e são experimentais.

- **Modelo.** `apps/simulator/src/economy.ts` só compõe o motor. A conta sintética tem três personagens (Guerreiro, Clérigo e Mago, as classes de referência do Marco 1) e passa por:
  - expedições solo;
  - Covil;
  - coleta e fabricação;
  - missões;
  - venda ao Mercador;
  - reciclagem;
  - aprimoramento, com o PRNG do motor.

  Cada movimento de ouro, pilha ou equipamento vira uma linha do ledger sintético, com dia, fluxo e classe de `economyFlows`, ativo, item, patamar e raridade.
- **Perfis de E-02.** Os quatro perfis usam duas sessões por dia, cada uma com 1 h de jogo ativo e 11 h de ausência:
  - `hunter`: caça solo no jogo ativo; nas ausências, Covil ou, sem nível 6, uma expedição sem reinício; vende tudo;
  - `crafter`: só profissões; ervas e minério; poções e lingotes;
  - `mixed`: caça no jogo ativo e profissões nas ausências, com Alquimia própria;
  - `enhancer`: como o `hunter`, mas recicla e aprimora os seis melhores itens.
- **Hipóteses do modelo, registradas no relatório.**
  - **Combate e reinício:** a build de combate é a do perfil `equipped`, que não depende do inventário da conta. O reinício no jogo ativo é imediato (D-342). Uma expedição só é escolhida entre localidades de caça (a Clareira fica fora), sempre a de nível mais alto liberada.
  - **Reservas e tempo:** toda atividade abre e fecha dentro da fase, então o ledger registra o consumo líquido, sem linhas de reserva. A fabricação planeja com o estoque do início da fase.
  - **Mercado e missões (E-03):** não há mercado entre jogadores. Um anúncio cancelado e um treino de arena entram só como fatos das missões. A conta não compra receitas nem redefine pontos.
  - **Coleta:** a conta escolhe o nó do produto que guarda e tem menos em estoque; sem ele, o nó de maior nível.
- **Comando.** `--activity economy --days <1-60> [--profiles hunter,crafter,mixed,enhancer] [--format json|csv]`. O JSON traz a configuração, as versões, os totais por fluxo, o dia a dia, as horas-personagem por atividade e a conservação. O CSV é o ledger.
- **Estado.** `advanceEconomy` aceita um estado serializável (`encodeEconomyState`/`decodeEconomyState`) e devolve o novo estado sem alterar o recebido.
- **Testes** (`test/economy-simulator.test.ts`):
  - conservação nos quatro perfis, e uma conferência que acusa estado alterado fora do ledger;
  - cada fonte entra uma vez, com a classe da tabela;
  - as horas-personagem fecham com as fases;
  - recrutamento e primeira missão;
  - ócio na ausência sem reinício;
  - determinismo e dependência da semente;
  - imutabilidade da entrada;
  - 7 dias corridos iguais a 3 dias mais 4 retomados do estado serializado;
  - perfis inválidos e o CLI.
- **Sementes** `m4.07-economy` e `m4.07-economy-validacao`, 30 dias, um perfil por processo: cerca de 6,7 min para `hunter` e `enhancer`, 72 s para `mixed` e 3 s para `crafter`. A conservação fechou nas oito execuções.

**Sinais preliminares para a M4.07.d**, em 30 dias, com a validação entre parênteses. Não substituem a medição nem a triagem da d.

- **Covil como emissor dominante (alta gravidade).**
  - O `hunter` termina com 40,0 milhões de ouro (40,0 milhões), dos quais 29,2 milhões vêm de recompensas de combate e 10,8 milhões da venda de equipamentos e loot ao Mercador. No 7º dia, tem 8,2 milhões.
  - O trio faz 3.413 runs no 1º dia e cerca de 5.000 por dia a partir do nível 25, num Covil de nível 6. Como as dungeons não dão XP (D-290), o nível sobe só no solo e o trio continua farmando o mesmo Covil.
  - O `mixed`, sem dungeon, termina com 1,61 milhão (1,59 milhão).
- **Remoção quase nula.**
  - `hunter`: zero.
  - `mixed`: 0,6% da emissão (0,2%), só na fabricação.
  - `enhancer`: 2,6% (2,3%). Os seis itens chegam a +10 nos primeiros dias, e sobram 1,1 milhão de pó.
  - O sinal de E-01 de remoção crescente com o nível falha.
- **Poções.**
  - O loot do trio no Covil rende cerca de 199 mil poções contra 15 mil consumidas no `hunter`.
  - No `mixed`, a Alquimia e o loot produzem 19,9 mil (13,3 mil) contra 14,5 mil (12,3 mil) consumidas.
  - O `crafter` acumula 54 mil (61 mil) poções, que o Mercador não compra.
- **Fabricação.** No `crafter`, o consumo de ouro da fabricação é 56% (59%) da emissão. As 1.920 horas-personagem rendem cerca de 102 de ouro por hora produtiva, contra cerca de 900 do `mixed`.
- **Missões.** Pelo perfil, a cadeia para:
  - no `hunter` e no `enhancer`, em "first-craft" (4 missões);
  - no `mixed`, em "clear-fang-den" (7);
  - no `crafter`, em "first-expedition" (1).
- **Níveis.** Os personagens chegam aos níveis 47, 38 e 46 com 2 h de jogo ativo por dia, bem acima da última localidade de caça (nível 17).

**Limitações.** A build sintética pode superestimar o poder de combate. O modelo não simula o mercado, nem a reconstrução de builds com o equipamento obtido, nem o tempo de reinício.

**M4.07.d concluída em 18/12/2026.**

**Instrumentos.**

- **Relatório por faixa de nível.** `--activity economy` passou a trazer, por perfil:
  - `bands`, agrupadas pelo nível mais alto da conta no fim do dia (1–9, 10–19, 20–29, 30–39 e 40+): emissão, remoção, transferência, ouro por fluxo e por hora produtiva, poções produzidas contra consumidas e equipamentos por patamar e raridade;
  - `equipmentStock`, com o fluxo e o estoque de equipamentos por patamar e raridade;
  - `questGoldShare`, a parte do ouro que vem das missões no 7º e no último dia.
- **Tabelas do conteúdo vigente.** A nova `--activity economy-reference` (`apps/simulator/src/economy-reference.ts`) calcula, sem sorteio:
  - o custo esperado do aprimoramento até +10 por patamar, tratando cada etapa como geométrica;
  - o preço efetivo do pó: o ouro que se deixa de receber do Mercador ao reciclar, e o custo de fabricar para reciclar;
  - a arbitragem do Mercador: margem por unidade e por hora de fabricação, e ouro por hora-personagem da cadeia completa de coleta, fabricação e venda.
- **Testes.** `test/economy-reference.test.ts` cobre:
  - o custo até +10, que repete o da M4.02 (4.023,16 de ouro e 415,27 de pó no patamar 1);
  - os preços do pó;
  - os custos de cadeia;
  - a arbitragem;
  - as faixas sobre um ledger sintético;
  - o CLI.

  `test/economy-simulator.test.ts` confere que as faixas somam a emissão total.
- **Medição.** As mesmas sementes da M4.07.c, `m4.07-economy` e `m4.07-economy-validacao`, por 30 dias, um processo por perfil (de 2 s no `crafter` a 7,2 min no `enhancer`). A conservação fechou nas oito execuções. As duas sementes diferem menos de 1% nos totais do `hunter` e do `enhancer`; nos valores abaixo, a validação vem entre parênteses quando muda a leitura.

**Medições.**

- **Ouro por hora: Covil contra solo.** O ouro de combate por hora-personagem no Covil fica de 1,7 a 3,7 vezes o da caça solo nas mesmas faixas de nível. Por hora, a regra do dobro de D-292 só é passada nas faixas baixas.

  | Faixa | Solo (`mixed`), ouro/h | Covil (`hunter`), ouro/hora-personagem | Razão | Emissão do `hunter` por dia |
  | --- | --- | --- | --- | --- |
  | 10–19 | 3.231 | 11.936 | 3,69 | 1,11 milhão |
  | 20–29 | 5.853 | 13.698 | 2,34 | 1,29 milhão |
  | 30–39 | 7.390 | 14.634 | 1,98 | 1,38 milhão |
  | 40+ | 8.699 | 14.663 | 1,69 | 1,40 milhão |

  A emissão vem do tempo: o Covil ocupa as 22 h diárias de ausência, enquanto o solo roda só as 2 h ativas (D-342).
- **Remoção sobre emissão, por faixa.**
  - `hunter`: 0 em todas as faixas.
  - `enhancer`: 14,4% (12,4%) na faixa 10–19, depois 3,3%, 0,5% e 0,6%. Seis itens chegam a +10 nos primeiros 4 dias.
  - `mixed`: 6,7% (2,7%) na faixa 10–19 e 0 a partir da 30–39, quando a Alquimia para de consumir ouro.
  - `crafter`: 56% (59%), toda na fabricação.
  - Não há transferência, porque o mercado não é simulado (E-03).
- **Estoque de equipamentos.** O `hunter` recebe cerca de 82 mil instâncias em 30 dias, 94% do patamar 2 (nível mínimo 6, as peças do Covil). Todas são vendidas ao Mercador, o que soma 3,7 milhões de ouro a cada 10 dias. Do patamar 3, saem 100 épicos e nenhum Lendário (D-334).
- **Poções produzidas sobre consumidas.**
  - `hunter`: de 6,0 a 21,8, crescendo com a faixa; o Covil é a fonte.
  - `mixed`: 2,66 (1,15) na faixa 10–19 e de 0,78 a 1,32 depois.
  - `crafter`: 54 mil (61 mil) acumuladas sem consumo; o Mercador não compra poções.
- **Arbitragem do Mercador.**
  - As cadeias completas de coleta, fabricação e venda rendem de 131 a 354 de ouro por hora-personagem (essência de flor-da-lua, 354; prancha de pau-ferro, 324; lingote de prata, 275). A coleta pura rende de 120 a 352 por hora.
  - Só os intermediários têm margem positiva sobre os insumos (de +1 a +4 por unidade).
  - Todo equipamento fabricado vale menos no Mercador que os insumos mais o ouro da receita, de −12 a −90 por unidade. A Alquimia não tem preço de venda.
- **Preço efetivo do pó.** O preço de 8 a 12 de ouro da M4.02 supunha comprar insumos do Mercador, o que D-340 removeu.
  - Reciclar em vez de vender custa de 2,0 a 5,2 de ouro por unidade de pó: 2,0 nos comuns, 2,5 nos incomuns, 3,3 nos raros, 4,2 nos épicos e 5,2 nos Lendários, igual em todos os patamares.
  - Fabricar para reciclar custa de 2,9 a 17,5 por unidade; o mais barato é o Anel de espinheiro.
- **Custo esperado até +10.**

  | Patamar | Tentativas | Ouro | Pó | Pó a 2,5 de ouro | Total em ouro |
  | --- | --- | --- | --- | --- | --- |
  | 1 | 40,9 | 4.023 | 415 | cerca de 1.040 | cerca de 5.060 |
  | 2 | 40,9 | 12.069 | 1.246 | cerca de 3.110 | cerca de 15.180 |
  | 3 | 40,9 | 24.139 | 2.492 | cerca de 6.230 | cerca de 30.370 |

  O total do patamar 3 equivale a cerca de 2 h de Covil de um personagem nas faixas altas.
- **Parte do ouro que vem das missões.**
  - No 7º dia: 0,18% no `mixed`, 0,10% a 0,15% no `crafter` e 0,003% no `hunter`.
  - No 30º dia: menos de 0,03%.
  - O catálogo inteiro paga 950 de ouro. A diferença de E-09 (35 ou 40 poções) não tem efeito econômico.

**Verificação, com Node 26.13.1.** Passaram typecheck, lint (só o aviso anterior em `test/body-art-v2.test.ts`) e build do simulador. No workspace, 832 testes passaram, mais a falha esperada da ranqueada.

**Triagem.** Nenhuma falha técnica. Os problemas abaixo são de balanceamento e dependem de decisão antes de nova versão.

| # | Severidade e destino | Problema | Evidência | Encaminhamento proposto |
| --- | --- | --- | --- | --- |
| 1 | Alta; bloqueia a M4.07.h | A ausência no Covil emite ouro sem limite | Cerca de 1,4 milhão de ouro por dia e conta, com 92% das horas produtivas na dungeon. Na mesma ausência, as profissões rendem de 2% a 3% disso por hora (até 354 contra cerca de 14.660). | Decidir na M4.07.g (E-06) se o Covil precisa de limite por tempo ou por run (custo de entrada, runs por ausência ou recompensa que cai quando o trio passa muito do nível da dungeon), ou de redução das recompensas. Por hora, a razão de D-292 já está perto da meta nas faixas altas. |
| 2 | Alta; M4.07.h | Quase nada remove ouro | Remoção de 0% (`hunter`) e menos de 1% a partir da faixa 30–39 (`enhancer`, `mixed`). O aprimoramento satura: +10 em seis itens do patamar 3 custa cerca de 182 mil de ouro, cerca de 13% de um dia de emissão do `hunter`. | Rever os custos do aprimoramento por patamar e decidir se haverá sumidouros recorrentes que crescem com o nível. Um sumidouro novo exige decisão de produto. A taxa de 5% do mercado não resolve: compensar a emissão do `mixed` na faixa 40+ (cerca de 65 mil por dia) exigiria cerca de 1,3 milhão de ouro negociado por dia e conta. |
| 3 | Média; M4.07.h | O pó ficou barato | De 2,0 a 5,2 de ouro por unidade, contra os 8 a 12 da M4.02. O `enhancer` acumula 1,1 milhão de pó. | Recalibrar o pó base da reciclagem ou o custo em pó das etapas junto ao item 2. |
| 4 | Média; M4.07.h | Profissões pouco atrativas | A melhor cadeia rende de 4% a 11% da caça solo nas faixas 10–19 e 40+ (354 contra 3.231 e 8.699 por hora). O equipamento fabricado dá prejuízo no Mercador. | Rever o primeiro sinal de E-01 com piso e teto (abaixo). Preços do Mercador e custos das receitas entram na h. |
| 5 | Média; M4.07.g e h | Poções sobram com o Covil e faltam sem ele | Razão de 6 a 22 no `hunter`, de 0,78 a 1,32 no `mixed` e estoque sem saída no `crafter`. | Reduzir a chance de poção no loot do Covil e rever com a M4.07.g. Decidir se o Mercador compra poções. |
| 6 | Baixa; M4.07.h | Missões irrelevantes como fonte de ouro | Menos de 0,2% no 7º dia. | Manter como introdução. E-09 fica só como coerência de catálogo. |

**Proposta para E-01**, medida com estes perfis em 30 dias, nas duas sementes. Em D-343, os sinais 1 a 4 foram aprovados como estão, e o 5 ficou de fora:

1. **Profissões contra caça.** Nenhuma cadeia de coleta, fabricação e venda passa de 1,0 vez o ouro por hora da caça solo na mesma faixa. A melhor cadeia fica acima de 0,3 vez esse valor (hoje de 0,04 a 0,11).
2. **Covil contra profissões.** Na ausência, o ouro por hora-personagem do Covil fica entre 1 e 3 vezes o da melhor cadeia de profissão da faixa (hoje de 34 a 41 vezes).
3. **Poções.** Produção sobre consumo entre 0,9 e 1,5 no `mixed` a partir da faixa 20–29, e até 3 no `hunter`.
4. **Remoção.** Pelo menos 30% da emissão de ouro a partir da faixa 20–29 nos perfis `hunter`, `mixed` e `enhancer`.
5. **Estoque de ouro.** O crescimento diário do estoque de ouro do `hunter` no 30º dia não passa do crescimento no 7º.

Hoje os sinais 1, 2 e 4 falham em todas as faixas medidas. O 3 falha no `hunter` e, na semente de validação, no `mixed` da faixa 20–29 (0,78). A M4.07.h calibra contra eles.

**M4.07.e — habilidades e pontos (D-351, 01/01/2027).** Cada classe passa a ter sete ativas e três passivas aprendíveis desde o nível 1. PvE e PvP aceitam quatro ativas livres e duas passivas. A API e os perfis planejados do simulador usam `availableSkillPoints` para o ponto inicial e os múltiplos de cinco. O catálogo `mvp-skills-3` e o combate `0.1.0-experimental.16` mantêm custos e efeitos. Os novos executores usam `.18` na Clareira, `.19-<ritmo>` nas caçadas e `.11` no Covil. Treino `.5` e ranqueada `.3` usam o mesmo combate. A ativação da ranqueada continua pendente. Não há migração de pontos dos personagens de desenvolvimento.

**Verificação.** Passaram typecheck, build, 1.287 testes do workspace, 192 de integração com PostgreSQL, três da harness, 125 testes Playwright selecionados e dois fluxos de habilidades com a API real. O lint terminou com avisos. Capturas da ficha, do limite de ativas e da configuração salva revisadas entre 320 e 1440 px. `test/mvp-skills.test.ts` verifica marcos e custos, `test/six-classes.test.ts` verifica o orçamento das builds e `apps/api/test/character-skills.integration.ts` cobre compra no nível 1, concorrência, reembolso, prioridade e replay. Os testes de arte que dependem do Vite agora rodam no projeto web. O teste de empunhadura aceita os campos adicionais das armas.

**Pendência de balanceamento.** Repetir as medições de progressão, PvE e arena com D-351 antes de interpretar as metas da M4.07. Os resultados históricos usam a distribuição anterior. Os cenários fixos e o perfil de referência são controles, sem garantia de orçamento de jogador.

**M4.07.e, proposta de 01/01/2027: habilidades em área.** A proposta de uma ativa de dano em área por classe continua restrita ao simulador. A variante atual usa o conteúdo `.17` e aguarda decisão. Ver [Habilidades em área](habilidades-em-area.md).

**M4.07.e em andamento (31/12/2026): intervalos aprovados por D-347 e aplicados em conteúdo novo, ainda fora da API.** Arredondados a 50 ms (`oathkeeper-mace` em 1.150 ms), estão no conteúdo de combate `0.1.0-experimental.14`, com definições `paced*` em `packages/game-content/src/weapon-pacing.ts`; `test/weapon-pacing.test.ts`. Desde a etapa 3e, as novas atividades usam esse conteúdo ([resultados](combate-em-ondas.md#resultados-da-etapa-3e)). A [medição](combate-em-ondas.md#resultados-da-etapa-3a) confirma E-10 com as poções de D-348 e deixa como resíduo de E-04 Campos Verdes e a Clareira no nível 30. Seguem sem aprovação as células de aceite de E-04, a revisão de E-05 e o limite do chefe. O texto abaixo é a proposta de 18/12/2026.

**Método.**

- Variantes de conteúdo sobre o alvo `world`, com `measureSoloLocation`, por um script descartável fora do repositório.
- Perfil `equipped`, 10 poções por personagem e reinício a cada fim (D-345). São 4 h por célula, nas sementes `m4.07-classes` e `m4.07-classes-validacao`.
- A matriz tem 16 células:
  - Campos Verdes nos níveis 8, 10, 15, 20 e 30;
  - Orla nos níveis 10, 15, 20 e 30;
  - Matagal nos níveis 15, 20 e 30;
  - Vale e Clareira nos níveis 20 e 30.
- A primeira expedição usa o recruta como a API o cria: nível 1, arma inicial, sem pontos gastos e sem habilidades no loadout. São 5 poções, 200 sementes por classe, em duas sementes-base (`m4.07-first` e `m4.07-first-validacao`).

**Linha de base.**

- **Dispersão (E-04).** A razão entre a melhor e a pior classe vai de 2,14 a 3,57, e as 16 células passam de 1,4 nas duas sementes. Em relação à média geométrica de cada célula, nos níveis 10 a 30:
  - Ladino 1,60 e Arqueiro 1,45, crescendo com o nível;
  - Guerreiro 1,08 e Mago 1,04;
  - Clérigo 0,65;
  - Paladino 0,59, caindo com o nível.

  O ouro por hora acompanha o ataque básico. O dano das habilidades quase não move o Arqueiro e o Ladino: com −20%, o ouro por hora não mudou. Já o intervalo da arma tem elasticidade próxima de 1: com o Arqueiro a 1,3 vez o intervalo, o ouro por hora caiu a 0,77 vez. A tendência por nível vem do crescimento de D-157, que dá agilidade (velocidade de ataque) e força ao Ladino e ao Arqueiro, e pouca força ao Clérigo e ao Paladino.
- **Suprema (E-05).** A linha 3 da triagem da M3.07 não se reproduz com o executor vigente (D-338).
  - Com o perfil `equipped` e 10 poções, a build sem suprema rende de 0,97 a 1,01 vez a build com suprema em todas as células.
  - Custos de 10% e de 5% do MP máximo, contra os 15% atuais, também não mudam nada (de 0,98 a 1,02 vez).
  - Com o perfil `planned` e sem poções, nos níveis 8 a 20 de Campos Verdes, a suprema muda o ouro por hora de −16% a +16% conforme a classe. A pior perda é a do Paladino (mediana de −7%).
- **Primeira expedição (E-10).** As vitórias medianas vão de 4 a 9, e as cinco classes que não são o Clérigo atendem a meta (de 93% a 100% com pelo menos 5 vitórias). O Clérigo fica em 28% a 35%, com 25% de mortes, por causa da Maça de acólito física de 5 de dano a cada 2.000 ms com força 6.

  A estimativa de "1 a 3 vitórias" registrada em E-10 vinha da duração e não da contagem. Com as habilidades de referência, o Clérigo chega a 70%.
- **Chefe e Bosque** (itens herdados da M4.06.h):
  - **Perfil `reference` no nível 20, sem pontos gastos e com a arma inicial.** Sem poções, o Clérigo e o Paladino seguem com 0% contra o Guardião. Com 10 poções, chegam a 50% e 79%, com p95 de até 136 s.
  - **Perfis `planned` e `equipped`.**
    - As seis classes vencem de 83% a 100% (`planned`) e 100% (`equipped`).
    - O p95 máximo é de 89,6 s (`planned`) e de 73,7 s (`equipped`).
    - O chefe rende de 0,44 a 0,57 vez o XP por hora da melhor caça nos níveis 20 e 30. O excesso de XP do Guardião, visto na M4.06.h com o executor `.11`, não se reproduz.
  - **Mortes do Clérigo.**
    - Na Orla e no Matagal, com 10 poções: de 5 a 13,5 por hora (`reference`) e de 0 a 11 por hora (`planned`, que usa a arma de referência).
    - Com o perfil `equipped`, nenhuma.

**Valores candidatos.** Só intervalos de armas. Alavancas sem efeito ou fora do escopo:

- o dano das habilidades;
- o custo da suprema;
- os atributos base: força 10 e vitalidade 10 no Clérigo também resolvem E-10, mas alteram a classe em todos os níveis e na arena;
- o crescimento de D-157, que é decisão aprovada.

| Arma | Classes | Nível | Intervalo atual | Proposto | Fator |
| --- | --- | --- | --- | --- | --- |
| Maça de acólito (`acolyte-mace`) | Clérigo | 1 | 2.000 ms | 1.500 ms | 0,75 |
| Maça de ferro (`iron-mace`) | Clérigo, Paladino | 6 | 2.100 ms | 1.302 ms | 0,62 |
| Cajado do peregrino (`pilgrim-staff`) | Clérigo | 10 | 2.000 ms | 1.240 ms | 0,62 |
| Maça do juramento (`oathkeeper-mace`) | Paladino | 10 | 1.950 ms | 1.170 ms | 0,60 |
| Arco de caçador (`hunter-bow`) | Arqueiro | 6 | 1.850 ms | 2.516 ms | 1,36 |
| Arco longo de cerne (`oakheart-longbow`) | Arqueiro | 10 | 1.800 ms | 2.448 ms | 1,36 |
| Adaga de aço (`steel-dagger`) | Ladino | 6 | 1.500 ms | 2.250 ms | 1,50 |
| Estilete de presa (`fang-stiletto`) | Ladino | 10 | 1.400 ms | 2.100 ms | 1,50 |

As armas iniciais do Arqueiro e do Ladino não mudam: atrasá-las derruba a primeira expedição do Arqueiro para 46% a 55%. Guerreiro e Mago não mudam. Os valores finais seriam arredondados a múltiplos de 50 ms e medidos de novo.

**Resultado da candidata.**

- **E-04.** A razão vai de 1,14 a 1,64.
  - 14 das 16 células atendem nas duas sementes: o Bosque inteiro até o nível 30 e Campos Verdes até o nível 20, com no máximo 1,39 na média das sementes e 1,41 na validação.
  - Ficam acima de 1,4:
    - a Clareira no nível 30 (1,46; 1,48 e 1,44 por semente), com o Mago no topo e o Paladino na base;
    - Campos Verdes no nível 30 (1,62), 27 níveis acima dos monstros da localidade, onde o Mago estagna em cerca de 3.460 de ouro por hora desde o nível 15.
  - Por classe, a razão sobre a média da célula fica entre 0,90 e 1,18. Resta a tendência do Paladino, de 1,18 no nível 10 a 0,91 no nível 30. Uma variante mais forte no Paladino (0,57) fecha a Clareira, mas leva Campos Verdes de 10 a 20 a 1,43–1,46.
  - Nenhuma morte em 4 h por célula.
- **E-10.** Com a Maça de acólito a 1.500 ms, o Clérigo passa a 97,5% e 98% com pelo menos 5 vitórias. As outras classes ficam iguais à linha de base, de 93% a 100%.
- **Chefe.**
  - Com o perfil `equipped`, as seis classes vencem de 99,5% a 100%, com p95 máximo de 42,8 s.
  - O Clérigo e o Paladino passam de 4.815 a 5.805 de XP por hora para 8.280 a 9.360 no nível 20.
  - Baixar o limite do chefe de 180 s para 120 s não corta nenhum combate dos perfis `planned` e `equipped`. Cortaria o perfil `reference` do Clérigo com poções, cujo p95 é de 126 s.

**Proposta, a aprovar.**

1. **Intervalos.** Aplicar os intervalos da tabela em novas versões de conteúdo e de inventário, inclusive com a variação de E-10. O Clérigo e o Paladino deixam de ser só mais lentos e passam a atacar com mais frequência para compensar o crescimento.
2. **Células de aceite.** Medir E-04 nas localidades dentro da faixa de nível de desenho, ou seja, Campos Verdes até o nível 20, e registrar a Clareira no nível 30 como resíduo conhecido. Se a decisão for exigir todas as células, a calibração precisa de uma alavanca que cresça com o nível (por exemplo, nas habilidades do Paladino), e a M4.07.e continua.
3. **E-05.** Não mudar o custo das supremas: com o executor vigente não há problema medido. Isso exige rever o item de D-345, que mandava reduzir o custo.
4. **Itens herdados da M4.06.h.**
   - Retirar o perfil `reference` (nível 20 sem pontos gastos) dos critérios do chefe e das mortes no Bosque.
   - Manter o XP do Guardião, que não passa a caça.
   - Baixar o limite do chefe para 120 s.

**Efeitos fora do PvE solo, a medir antes de publicar.**

- **Arena.** Os perfis `reference` e `planned` da matriz PvP e da população usam as armas de referência. Por isso, só a Maça de acólito mudaria nelas. A arena com as armas de classe precisa do perfil `equipped` na M4.07.f.
- **Covil e economia.** O trio dos perfis econômicos tem Clérigo. Com a candidata, ele mata mais rápido no Covil e na caça, e a emissão do `hunter` sobe. Esse efeito entra na M4.07.g e na h.



### Combate em ondas no mapa (D-346)

Aberta em 31/12/2026, com a especificação em [Combate em ondas no mapa](combate-em-ondas.md). A expedição solo muda antes da dungeon, e a arena não muda. As medições de PvE e de economia da M4.07 feitas com encontros de um monstro precisam ser refeitas quando as ondas valerem para o jogador.

| Etapa | Estado |
| --- | --- |
| 1a. Ondas no motor, atividade e simulador, com medição | [x] 31/12/2026: `test/combat-waves.test.ts` e `test/pve-waves.test.ts`. As metas de D-345 não foram todas atingidas; ver a [medição](combate-em-ondas.md#resultados-da-etapa-1a) |
| 1b. Arte e dados do mapa de Campos Verdes | [x] 31/12/2026: `test/field-map.test.ts` com 6 testes e composição revisada em 1×, 2× e 3× |
| 1c. Cena do mapa, câmera e zoom com as regras atuais | [x] 31/12/2026: testes unitários, `e2e/field-camera.spec.ts` e validação no Chrome (zoom, arraste, centralizar) |
| 2. Executor, contrato e cena das ondas na expedição solo; guia do jogo | [x] 31/12/2026: `wave-expedition.test.ts`, `wave-expedition.integration.ts`, `e2e/field-waves.spec.ts` e validação no Chrome; ver os [resultados](combate-em-ondas.md#resultados-da-etapa-2) |
| 3a. Intervalos de armas (D-347), poções iniciais (D-348) e medição | [x] 31/12/2026: intervalos aprovados por D-347 em conteúdo novo (`test/weapon-pacing.test.ts`), poções iniciais na API (`starter-weapon-grant.integration.ts`) e [medição](combate-em-ondas.md#resultados-da-etapa-3a). A API os usa desde a etapa 3e |
| 3b. Motor e atividade da dungeon em salas de ondas (D-349) | [x] 31/12/2026: `test/dungeon-waves.test.ts` e [medição](combate-em-ondas.md#resultados-da-etapa-3b) |
| 3c. Mapas da Orla, Matagal, Vale, Clareira e Covil | [x] 31/12/2026: `test/field-map-eldoria-west.test.ts`, `test/field-map-eldoria-east.test.ts` e revisão das composições; vistos no jogo na etapa 3f |
| 3d. Acabamento da cena de Campos Verdes e testes de fluxo | [x] 31/12/2026: `src/field/entrance.test.ts`, `e2e/expedition-polish.spec.ts` e fluxo com 22 de 22; os objetos do mapa no modo simplificado entraram na etapa 3f |
| 3e. Calibração, API, ritmos (D-350) e ondas em Eldoria e no Covil | [x] 31/12/2026: `apps/api/test/paced-expeditions.test.ts`, `paced-expeditions.integration.ts`, `test/paced-expeditions-content.test.ts` e [medição, com o que não atende](combate-em-ondas.md#resultados-da-etapa-3e). Interface e guia na etapa 3f |
| 3f. Dungeon, Eldoria e escolha de ritmo na web; validação no Chrome | [x] 31/12/2026: `src/field/party.test.ts`, `src/pace.test.ts`, `e2e/field-maps.spec.ts`, `e2e/pace.spec.ts` e [validação no Chrome](combate-em-ondas.md#validação-no-chrome) |

**Vista de costas dos monstros, 01/01/2027.** Os 14 monstros agora têm repouso e oito passos de costas no mapa. Os dois lobos compartilham uma das 13 folhas. A cena mantém a vista frontal para golpes, conjurações, reações e quedas. O gerador `desenhar-costas-v2.mjs monsters` reproduziu os mesmos arquivos em duas execuções. O teste `test/back-art.test.ts` confere os 117 quadros e `e2e/monster-back.spec.ts` acompanha o Esqueleto Guardião na espera, na subida e na chegada no Vale das Brumas.

Passaram o build e o typecheck da web, 336 testes de arte e web e 157 casos Playwright de mapas, movimento de monstros e Guia nas cinco larguras de referência. Oito casos específicos de desktop ficaram de fora nas outras larguras. O lint terminou com avisos. O typecheck da raiz segue bloqueado por erros de importação e tipos em `character-sprite.ts`, `skill-art.ts` e `test/armor-art.test.ts`.

## 7. Marco 5 — MVP público

| ID / estado | Entrega | Critério de aceite |
| --- | --- | --- |
| M5.01 [ ] | Segurança e testes de abuso | Autorização por recurso, validação, rate limits pertinentes, proteção contra duplicação, exposição de estratégias e manipulação de rating |
| M5.02 [ ] | Testes de carga e otimização | Orçamento de latência, memória e throughput definido por benchmarks e população esperada; lotes não bloqueiam API |
| M5.03 [ ] | Deploy e recuperação | Docker/Nginx, HTTPS, secrets, migrations, backups e restauração ensaiada; rollback/compatibilidade de versões |
| M5.04 [ ] | QA web e acessibilidade | Playwright nos fluxos críticos, desktop/mobile, teclado, contraste, indicadores além da cor e modo sem animações |
| M5.05 [ ] | Calibração final e revisão de lançamento | Simulações reproduzíveis, métricas e problemas das simulações e revisões internas revistos; riscos aceitos explicitamente |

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
| Produto | Só mensuráveis com jogadores; fora do plano atual (D-341). Metas internas: tutorial ≥80%; D1 ≥40%, D7 ≥20%, D30 ≥10%; PvP semanal ≥50%, três personagens ≥70%, mercado semanal ≥30% entre jogadores elegíveis (conforme população e definições do evento) |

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

**Elenco visual v2, 11/12/2026:** piloto do Paladino aprovado; Guerreiro, Arqueiro, Mago, Ladino e Clérigo incorporados à prévia comparativa em Heróis. Escopo, poses e prompt em [personagens-v2.md](arte/personagens-v2.md). A troca do corpo no Phaser depende da aprovação visual do elenco e da adaptação das camadas de equipamento.

**Equipamentos v2, 11/12/2026:** seis armas iniciais e quatro itens de mão secundária ganharam texturas novas, compartilhadas por ícones e camadas equipadas. Pivôs, atributos e regras permanecem. Ver [equipamentos-v2.md](arte/equipamentos-v2.md) para o recorte, evidências e limites do rig experimental.

**Corpos equipáveis v2, 11/12/2026:** as seis bases de produção e a folha animada do Paladino adotam os materiais v2 com máscaras/encaixes originais. A prévia continua independente da composição com equipamento real; mapas e monstros não mudam nesta revisão.

**Equipamentos restantes v2, 11/12/2026:** doze armas avançadas, dez acessórios e 26 peças de armadura/calçados migrados, com atlas Spine sincronizado. Acessórios aparecem por ícone, não como camada no corpo. Testes em `test/equipment-art-v2.test.ts`, `test/armor-art.test.ts`, `test/mage-rig-assets.test.ts`, `e2e/equipment-art.spec.ts` e `e2e/armor.spec.ts`.

**Cobertura visual, 16/12/2026:** o jogo usa corpos recortados diretamente da arte aprovada dos seis heróis. Equipamentos permanecem separados, braços e pernas continuam animados e o renderer não usa a base anterior por padrão. Variantes dos javalis e luz própria do Covil. Fontes arquivadas fora do cliente e cópias de exibição sem uso removidas. A simulação, os catálogos históricos e os saves não mudam. Regressão em `test/body-art-v2.test.ts`, `test/monster-art.test.ts`, `test/armor-art.test.ts` e `e2e/trio.spec.ts`.

- [ ] Escopo e dependências atendidos, sem funcionalidades postergadas introduzidas incidentalmente.
- [ ] Testes pertinentes aprovados e comandos/resultados registrados; erros e limitações informados.
- [ ] Contratos, versões e documentação atualizados quando aplicável; decisões novas aprovadas antes de alterar o documento principal.
- [ ] Guia do jogo atualizado na mesma entrega que criar ou alterar uma funcionalidade relevante para o jogador.
- [ ] Dados e cálculos validados, sem dependências circulares ou violações das fronteiras de pacotes.
- [ ] Nenhum segredo, artefato gerado desnecessário ou mudança destrutiva incluído.

Formato sugerido de registro: `ID | estado | evidência (comandos/arquivos) | pendências | próximo passo`.

## 10. Fora do escopo inicial

Não implementar monetização, loja, assinaturas, passe, pagamentos, temporadas e reset sazonal, guildas, torneios, chat, amigos, mensagens, eventos mundiais, conjuntos de equipamentos, gemas, encantamentos, dificuldades superiores de dungeon, ordens de compra, comércio direto ou apps nativos. Funcionalidades desejáveis (bestiário, auto-reciclagem, fragmentos, rankings secundários, conquistas gerais) somente após o essencial e com revisão de prioridade. Não criar infraestrutura antecipada para a visão futura.

**Próxima tarefa do plano** — M4.07, simulação econômica, balanceamento e ativação da arena ranqueada. Sem validação com jogadores externos por ora (D-341). Da M4.07.a à M4.07.d, estão concluídas. Decididas: E-11 (D-342), E-01 (D-343), E-06 (D-344) e E-04, E-05 e E-10 (D-345). Na M4.07.e, os intervalos de armas foram aprovados por D-347, aplicados em conteúdo novo e medidos de novo (etapa 3a); a API os usa desde a etapa 3e. Ainda aguardam aprovação as células de aceite de E-04, a revisão de E-05 e o limite do chefe. A g depende da e e de E-08. Em paralelo, E-07 libera a M4.07.f.
