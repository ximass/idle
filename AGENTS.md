# AGENTS.md — RPG Idle Medieval

## Missão e fonte de verdade

Desenvolver um RPG idle online de fantasia medieval clássica, com progressão automatizada, construção de builds e PvP assíncrono. Priorizar correção, determinismo, segurança econômica e simplicidade arquitetural.

- `docs/medieval-rpg-projeto.md`: fonte de verdade do produto e da arquitetura (D-001 a D-352).
- `docs/implementation-plan.md`: sequência de trabalho, dependências e critérios de aceite; não substitui as decisões do projeto.
- Antes de implementar, ler as seções pertinentes ao domínio e à tarefa. Não carregar todo o documento quando bastar uma seção.
- Decisões mais recentes e recortes explícitos do MVP prevalecem sobre propostas antigas; preservar o histórico. Coeficientes, exemplos, schemas candidatos e metas experimentais não são requisitos finais.
- Se houver conflito real ou regra de produto indefinida, registrar a questão e pedir decisão quando bloquear a tarefa. Não inventar regras definitivas. Hipóteses técnicas reversíveis devem ser isoladas, testadas e identificadas como experimentais.

## Fase atual

Marco 4 — Beta interna. Seguir com a M4.07 (simulação econômica, balanceamento e ativação da arena ranqueada) na ordem do plano. Alpha e Beta são marcos internos: por ora não há beta convidada nem validação com jogadores externos (D-341), e os critérios usam testes automatizados, simulações e revisão interna. Guerreiro, Mago e Clérigo foram as classes de referência do Marco 1. O MVP público mantém seis classes.

Introduzir cada componente quando sua tarefa e dependências justificarem. Não criar módulos vazios para funcionalidades futuras.

## Arquitetura e dependências

- Monorepo TypeScript com pnpm workspaces; monólito modular NestJS + Fastify em `apps/api`.
- `game-types`: tipos internos, sem dependências de frameworks. `game-content`: conteúdo e regras declarativos versionados. `game-engine`: regras puras, recebe conteúdo e regras como parâmetros; não importa o catálogo de produção.
- `apps/simulator`: CLI e experimentos usando exatamente o mesmo motor que será utilizado pelo backend. I/O, arquivos, relatórios e paralelismo ficam fora do motor.
- `contracts`: DTOs públicos e schemas Zod quando houver API. Frontend não importa motor nem conteúdo privado. Vue/Vite/Tailwind/Pinia para interface; Phaser apenas apresentação e replay.
- Motor não consulta banco, rede, filesystem, relógio real, timers ou `Math.random()`. PRNG próprio, com semente e estado serializável. Entradas e snapshots não podem ser alterados.
- Preferir funções puras, composição, efeitos declarativos e fronteiras explícitas. Evitar microserviços, Event Sourcing, CQRS completo, heranças e abstrações especulativas.

## Convenções de código

- Identificadores em inglês; TypeScript camelCase/PascalCase, banco snake_case; nomes de arquivos claros e consistentes. Documentação e comunicação do projeto em português.
- `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`; evitar `any`, casts sem validação e supressões de erros. Validar fronteiras externas em runtime.
- Tempo virtual em milissegundos inteiros. Probabilidades e percentuais em BPS (10.000 = 100%); distinguir chance absoluta, pontos percentuais e multiplicadores. Validar limites e arredondamento.
- Ouro, XP e quantidades persistentes em BigInt quando aplicável; JSON usa strings decimais canônicas. Verificar precisão de conversões e intermediários. Valores de combate inteiros em faixa segura como referência inicial; preservar resíduos fracionários.
- UUID v7 para entidades persistentes; IDs estáveis de conteúdo. `engineVersion`, `contentVersion`, `schemaVersion` para compatibilidade de snapshots/checkpoints; nunca alterar silenciosamente uma versão histórica.
- Dependências mínimas, versões compatíveis, lockfile versionado. Sem segredos, dados pessoais ou tokens em código, fixtures e logs.

## Interface web

- Antes de criar ou alterar arte, animação, cena ou layout, siga a [regra visual compartilhada](harness/rules/visual.md). Para personagens novos/refatorados, use o primeiro Paladino como referência v2; isso não autoriza substituir o elenco existente nem apagar as camadas de equipamento.
- Toda tela funciona a partir de 320 px de largura, sem rolagem horizontal da página.
- Layout de jogo, não de site: a atividade central (acampamento, combate, coleta, fabricação, dungeon, replay) é o palco em tela cheia, com HUD (retratos, ouro, drops, conta) e dock de navegação sobre a cena. Rotas têm `meta.layer`: `stage` para o palco e `panel` para seções. O `AppShell.vue` mantém a última rota de palco montada enquanto um painel está aberto: a cena não reinicia. Componentes do palco leem a rota por `useStage()` (`src/stage.ts`).
- Seções (Mundo, Heróis, Bolsa, Profissões, Capital, Mercado, Arena, Guia) abrem em `GamePanel.vue`: modal grande sobre o palco a partir de 48rem e tela cheia abaixo disso. Ajuste o conteúdo à altura disponível; use abas, etapas ou páginas para listas e detalhes longos. Se ainda precisar de rolagem (por exemplo, zoom ou conteúdo atípico), use o contêiner interno `[data-panel-scroll]`, sem recortar texto ou ações. O palco mostra um herói por vez; o Mundo continua sendo escolha de local. Celular apenas em retrato.
- Diálogos e janelas menores usam diálogo adaptativo: modal centralizado a partir de 48rem e bottom sheet abaixo disso. Reutilizar `apps/web/src/components/AdaptiveDialog.vue`.
- Ao criar ou alterar telas, cobrir essas regras em `pnpm --filter @medieval-rpg/web test:e2e` e revisar as capturas das larguras de referência.

## Invariantes do jogo

- Até três personagens ativos por conta, classes distintas; expedições sempre solo e única fonte de XP de combate; dungeons sempre em trio, sem XP, focadas em ouro e itens (D-290); nunca dupla; PvP trio contra trio, assíncrono, sem normalização de atributos e independente do PvE.
- Uma atividade produtiva por personagem e eficiência offline igual à online. Expedições solo novas continuam enquanto a conta estiver conectada e têm limite de 12h por ausência (D-288). O reinício após o encerramento é manual, inclusive coletivo. Nenhuma recompensa após o limite ou em duplicidade.
- Cinco atributos primários, doze secundários (seção 9.10); precisão e multiplicador crítico são regras. Crescimento aprovado de cinco pontos automáticos e dois livres por nível; um ponto de habilidade inicial e mais um nos níveis múltiplos de cinco; rank máximo 5. Sem limite de nível de design.
- D-351 permite equipar quatro ativas em ordem de prioridade e duas passivas, com uma condição predefinida por ação. Todas as habilidades podem ser aprendidas desde o nível 1. D-289 e D-351 mantêm 60 habilidades, sete ativas e três passivas por classe. O catálogo de 72 permanece como referência.
- HP/MP persistem entre encontros PvE; recuperação após derrota sem perda de níveis, XP, equipamentos ou ouro. Consumíveis reservados no PvE; nenhum consumível na arena. Ataque básico, recarga e apresentação gráfica são independentes.
- Inventário e ouro compartilhados pela conta; nenhum saldo negativo, item duplicado ou equipamento equipado simultaneamente em dois personagens. Alteração que afeta atividade exige reconciliação e encerramento prévios.
- Arena contínua no MVP, ranqueada e treinamento; Elo ofensivo/defensivo, no máximo 12 tentativas acumuladas, uma regenerada a cada 2h. Uma partida ranqueada em processamento por conta. Sem temporadas no MVP; limites defensivos e parâmetros de matchmaking pendentes.
- Sem monetização no escopo atual. Não antecipar loja, assinatura, passes, pagamentos, guildas, chat, torneios, conjuntos de equipamentos, gemas, encantamentos ou apps nativos.

## Persistência e segurança (quando aplicável)

Servidor é autoridade sobre tempo, seed, elegibilidade, regras, recompensas, inventário, transações e rating. Nunca confiar em valores autoritativos enviados pelo cliente.

- Usar transações PostgreSQL, locks com ordem consistente, revisões e idempotência. Calcular simulações custosas fora de transações longas; revalidar todos os dados relevantes antes do commit.
- Liquidar recompensas, consumos, checkpoint e cursor atomicamente. Reservar insumos por atividade e itens anunciados em custódia. Manter saldo/estoque corrente e histórico auditável de movimentações.
- Partidas PvP usam snapshots imutáveis atualizados; reservar participantes, executar, liquidar e liberar com recuperação de falhas. Não consumir tentativa sem adversário elegível.
- Falha técnica, versão ausente ou limite computacional não constitui derrota do jogador. Não gerar recompensas ou Elo em resultados inválidos.

## Fluxo de trabalho e qualidade

1. Identificar a tarefa do plano, dependências, decisões relevantes e critérios de aceite. Ler o código existente antes de alterar.
2. Fazer a menor mudança coerente com o marco; implementar testes junto das regras. Não refatorar áreas não relacionadas nem reverter alterações do usuário.
3. Usar Vitest para unitários, invariantes, determinismo e regressão; Playwright apenas quando houver web. Separar correção funcional de avaliação estatística de balanceamento.
4. Validar casos normais, limites, entradas inválidas, simetria de lados, imutabilidade e equivalência entre execução contínua/segmentada quando pertinentes. Trace não pode alterar resultados.
5. Executar scripts disponíveis de typecheck, teste, lint e build pertinentes; não declarar sucesso se não executados. Os scripts iniciais a criar constam no plano.
6. Atualizar o estado da tarefa somente com evidência. Reportar arquivos alterados, testes executados, limitações, hipóteses experimentais e próximo passo. Alterar o documento principal e seu registro de decisões apenas quando houver decisão de produto/arquitetura aprovada.

Não realizar commits, pushes, deploys, resets de banco ou mudanças destrutivas sem autorização. Não afirmar que a tarefa está concluída quando seus critérios de aceite não foram satisfeitos.

## Harness do projeto

- Consulte [a memória do projeto](harness/memories/project.md) ao retomar trabalho. Registre nela aprendizados duráveis com referência à evidência. Registre o estado das tarefas e os bloqueios no plano.
- Consulte [o guia da harness](harness/README.md) para configurar e verificar a integração com o agente em uso.
- Ao criar ou alterar uma funcionalidade relevante para o jogador, adicione ou atualize a seção correspondente no [Guia do jogo](apps/web/src/content/guide.ts) na mesma entrega. Documente como acessar e usar a funcionalidade e seus requisitos, limites, consequências e recompensas quando aplicáveis. Use os nomes exibidos na interface e inclua termos de busca úteis.
