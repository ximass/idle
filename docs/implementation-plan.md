# Plano incremental de implementação — RPG Idle Medieval

> Versão do plano: 1.0.0 · 28/11/2026
> Baseline: `medieval-rpg-projeto.md` v0.19.0 (D-001 a D-285)
> Estado de implementação: M1.01 a M1.07 concluídas.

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

- [ ] Criar CLI para cenários, sementes, número de execuções, versões, trace e saída JSON/CSV. Inputs inválidos retornam erro; relatórios registram hipóteses e falhas separadas de resultados de jogo.
- [ ] Implementar duelo diagnóstico, PvE solo, trio PvE e trio PvP com fixtures compatíveis. Cenários iniciais não representam balanceamento das seis classes.
- [ ] Agregar vitórias/derrotas/empates, pontuação esperada, duração/TTK, DPS, HPS, overheal, mana, controle e custo de consumíveis quando disponíveis. Registrar tamanho amostral e medida de incerteza adequada.
- [ ] Testar seeds derivadas por cenário/índice independentes da ordem de execução. Medir throughput e memória serialmente antes de considerar Piscina.

**Aceite:** repetir experimento com a mesma configuração gera resultados equivalentes (exceto metadados de tempo real explicitamente separados); JSON/CSV legíveis e consistentes; smoke de CLI automatizado; comando de reprodução documentado. **Dep.:** M1.06; ampliar após M1.07.

### M1.09 — Checkpoint e retomada de combate

- [ ] Introduzir contratos de avanço parcial e retomada, com snapshot inicial, relógio, fila, sequência, estado RNG, efeitos, conjurações, recargas, recursos, resíduos e estatísticas.
- [ ] Garantir versão compatível e serialização sem perda. Comparar execução integral com cortes arbitrários, cortes no instante de eventos, repetição da restauração e trace opcional.
- [ ] Preparar fronteira de retomada para atividades idle, sem persistência nem dependências de infraestrutura.

**Aceite:** resultado final e eventos relevantes equivalentes aos da execução integral; checkpoints independentes e sem referências mutáveis às entradas; versão incompatível falha explicitamente. **Dep.:** M1.07, M1.05.

### M1.10 — Regressão, calibração inicial e entrega do marco

- [ ] Executar regressões matemáticas, de determinismo, limites, imutabilidade, simetria e retomada. Registrar resultados, seeds, regras/versões e comandos; separar bugs de hipóteses de balanceamento.
- [ ] Executar Monte Carlo nas fixtures e builds de referência/extremas; investigar VIT dominante, AGI pouco eficiente, desigualdade de nível, sustain e empates. Não afirmar balanceamento global a partir de duelos ou de três classes.
- [ ] Consolidar casos de regressão e identificar bloqueios do Vertical Slice. Documentar performance e necessidade (ou não) de paralelismo.

**Aceite M1:** typecheck/build/test/lint pertinentes aprovados; CLI executável; combate determinístico e retomável; pelo menos um caso de cada família de efeito implementada validado; resultados experimentais reproduzíveis e pendências explicitadas. Ainda não há jogo persistente nem catálogo final. **Dep.:** M1.08, M1.09.

## 4. Marco 2 — Vertical Slice

Referências: seções 2, 9, 10, 11, 14C, 14D, 14E, 14F. Introduzir componentes gradualmente e apenas o necessário para uma localidade jogável.

| ID / estado | Entrega | Dependências / critérios de aceite |
| --- | --- | --- |
| M2.01 [ ] | NestJS/Fastify, Drizzle, PostgreSQL e migrations iniciais; configuração local reproduzível | M1; API de saúde e banco testável; nenhum Redis obrigatório |
| M2.02 [ ] | Autenticação e contas; personagens, atributos e builds mínimas | M2.01; e-mail/senha, credenciais protegidas, autorização, exclusão lógica; constraints de slots/classes |
| M2.03 [ ] | Inventário compartilhado, equipamentos, carteira e movimentos | M2.02; propriedade, exclusividade, saldo não negativo e atomicidade |
| M2.04 [ ] | Atividades, participantes, reservas, checkpoint e liquidação | M2.03 + M1.09; simular 12h, persistir XP/ouro/loot uma vez; retomada após falha |
| M2.05 [ ] | PvE solo numa localidade, recuperação, encontros e progressão | M2.04; HP/MP persistentes; XP/nível intermediário afeta apenas tempo posterior; consumíveis reservados |
| M2.06 [ ] | Contratos públicos Zod, Vue/Vite/Tailwind/Pinia, início/equipe/inventário | M2.02–05; mobile e desktop; sem import de engine/content privado |
| M2.07 [ ] | Cena Phaser mínima, replay/visualização, relatório offline | M2.05–06; animação não altera resultado; modo simplificado e aba oculta; teste de escala de sprites |
| M2.08 [ ] | Fluxo completo e testes de integração | M2.01–07; login → personagem → atividade → retorno → recompensa → equipar → reiniciar |

**Regras críticas:** a atividade é limitada por timestamps de servidor e cursor persistido; processar em lotes fora de transações longas e revalidar revisão e recursos antes do commit. Expiração não equivale a liquidação. Alterações relevantes encerram a atividade após reconciliação. Em trio, toda a atividade compartilhada é afetada. Separar reservas e recursos livres para não depender da ordem de processamento. Não duplicar bônus ou recompensas em retries, acessos simultâneos ou falha após commit.

**Porta M2:** primeiro ciclo jogável com dados reais, relatório offline e testes de concorrência/retomada; equivalência de 12h integrais e segmentadas sob as mesmas condições. REST/polling moderado antes de WebSocket. Validar versão antiga ainda necessária a atividade expirada e não liquidada.

## 5. Marco 3 — Alpha fechada

| ID / estado | Entrega | Critério de aceite |
| --- | --- | --- |
| M3.01 [ ] | Fechar seleção e distribuição das 60 habilidades do MVP (aprovação de produto); ampliar conteúdo gradualmente | Seis classes, três caminhos cada; nenhuma alteração estrutural sem decisão registrada |
| M3.02 [ ] | Habilidades completas de referência e especializações; pontos, respec, condições, builds PvE/PvP | Limites de pontos/ranks, requisitos e slots testados; sinergias reais |
| M3.03 [ ] | Atividades em trio, renovação coletiva, posições, defeat policies | Um ou três participantes, nunca dupla; alterações de build encerrando atividade relevante |
| M3.04 [ ] | Dungeon Normal e chefes; acesso, sequência de encontros, loot | Trio obrigatório; recompensas e recuperação consistentes em reinícios |
| M3.05 [ ] | Arena de treinamento e snapshots PvP | Trio/trio sem normalização/consumíveis; HP/MP iniciais completos; treino não gera Elo, XP ou recompensas |
| M3.06 [ ] | Interfaces de estratégia, equipamento, mapa e tutorial inicial | Fluxos principais validados com usuários em desktop/mobile |
| M3.07 [ ] | Simulações com seis classes e alpha convidada | Solo viável; matriz de 20 composições e relatório de builds/matchups; problemas críticos triados |

**Porta M3:** validar qualitativamente diversão, progressão e variedade estratégica. A seleção do catálogo precisa anteceder a publicação do conteúdo completo, mas a distribuição 4/3/3 por classe continua proposta, não regra automaticamente aprovada.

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
| Distribuição e seleção das 60 habilidades, requisitos de armas, conteúdo de monstros, receitas e equipamentos | M3–M4 | Catálogo validado e testes de variedade; distribuição 10 por classe ainda proposta |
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

**Próxima tarefa executável** — M1.04, PRNG determinístico e serializável.
