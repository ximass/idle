# RPG Idle Medieval — Documento vivo do projeto

> Versão 0.55.0 · 01/01/2027 · Dano do Clérigo e do Paladino no PvE (D-352)
>
> Este documento centraliza as decisões do projeto. Deve ser atualizado ao longo das discussões, preservando a distinção entre decisões consolidadas, diretrizes propostas e questões em aberto.

## 1. Visão geral

| Campo | Definição |
| --- | --- |
| Nome | A definir |
| Gênero | RPG idle |
| Temática | Fantasia medieval clássica |
| Estilo visual | Pixel art 2D, perspectiva superior oblíqua (top-down em três quartos), inspirada em Warspear Online |
| Plataforma inicial | Navegador web |
| Backend | Node.js + TypeScript + NestJS |
| Identidade principal | Competitividade e builds |
| Jogabilidade | Idle puro |
| Personagens | Até três aventureiros por conta, com classes fixas e progressão individual |
| Formações PvE | Expedições solo e dungeons em trio, sem duplas; XP de combate somente nas expedições (D-290) |
| Inventário e economia | Compartilhados pelos personagens da conta |
| Competitividade | PvE e PvP assíncrono |
| Classes iniciais | Guerreiro, Arqueiro, Mago, Ladino, Clérigo e Paladino |
| Atributos primários | Força, Inteligência, Vitalidade, Agilidade e Espírito |
| Nível de combate | Sem limite máximo inicial |
| Progressão offline | 100% da eficiência online, com até 12 horas por ausência nas expedições solo |
| Motor de combate | Tempo contínuo baseado em eventos, posicionamento lógico e execução automatizada |
| Equipamentos | Oito slots por personagem; cinco raridades; aprimoramento probabilístico até +10; livre comercialização mesmo após equipar |
| Profissões | Oito profissões disponíveis por personagem, níveis sem limite, XP individual e receitas compartilhadas pela conta |
| Economia e crafting | Ouro; mercado a preço fixo; crafting idle com sucesso garantido, raridade por receita e modificadores aleatórios |
| Mundo e PvE | Regiões interconectadas desbloqueadas por nível; expedições solo, dungeons exclusivamente trio e sem XP, monstros de níveis fixos (seção 13, D-290) |
| Sistema competitivo | Arena ranqueada e treinamento; poder real, Elo, 12 tentativas acumuláveis (uma a cada 2 horas), ranking contínuo no MVP; temporadas de 30 dias e reset parcial em fase posterior (seções 14 e 14D) |
| Atributos e fórmulas | Crescimento automático por classe aprovado; recursos e poder básicos lineares, defesa/velocidade/evasão com retornos decrescentes; 12 atributos secundários aprovados, coeficientes pendentes (seção 9.10) |
| Habilidades | 60 no MVP, 10 por classe (D-289), com três caminhos combináveis e maximização integral permitida. A seção 8.6 preserva o catálogo de referência de 72 habilidades. |
| Simulação e balanceamento | Game Engine TypeScript headless compartilhado com CLI, eventos discretos, sementes determinísticas, Monte Carlo, relatórios JSON/CSV e simulação econômica antes do lançamento (seção 14A) |
| Modelo de acesso | Free-to-play, sem vantagens produtivas ou competitivas pagas; monetização fora do foco atual (seção 14B) |
| UI/UX | RPG visual e gerenciamento estratégico; tema escuro medieval minimalista; desktop e mobile com mesma prioridade, equipe consolidada, renovação manual coletiva, mapa visual, resumo offline e Design System próprio (seção 14C) |
| MVP | 6 classes, 60 habilidades, capital e 2 regiões, 8 comuns/4 elites/2 chefes, 1 dungeon Normal, 8 profissões, 40–60 equipamentos-base, 20–40 receitas, marketplace a preço fixo, arena ranqueada e treinamento sem temporadas, web responsiva; ver seção 14D |
| Arquitetura de dados | Monólito modular; Game Content versionado no repositório; Game Engine puro; PostgreSQL autoritativo, UUID v7, reservas, checkpoints, snapshots, transações e migrations incrementais (seção 14E) |
| Contratos TypeScript | Tipos internos separados de DTOs públicos, motor parametrizado, eventos determinísticos, BPS, BigInt serializado, snapshots imutáveis e checkpoints equivalentes (seção 14F) |
| Fase atual | Game Engine e Vertical Slice concluídos. Alpha fechada em implementação, com a seleção das habilidades do MVP aprovada. |

### 1.1. Direção do jogo

RPG idle online de fantasia medieval clássica, com pixel art 2D, no qual o jogador monta, desenvolve e otimiza uma equipe de aventureiros de classes fixas. A progressão ocorre por atividades automatizadas, incluindo períodos offline, e permite explorar regiões desbloqueáveis, adquirir recursos e competir em desafios PvE e PvP assíncronos. A competitividade e a construção de builds constituem a identidade principal do jogo.

O jogador toma decisões estratégicas de preparação e gerenciamento. A execução das atividades e combates é automatizada. A progressão offline tem eficiência de 100%. Nas expedições solo, as 12 horas de limite contam por ausência, conforme a seção 9 e D-288. A economia é híbrida, contemplando NPCs e interações econômicas entre jogadores. O mercado inicial utiliza anúncios a preço fixo e taxas ajustáveis. Ouro é a moeda universal e NPCs complementam o comércio (seção 12).

Cada conta poderá criar até três personagens, com todos os slots disponíveis imediatamente e sem reservas. Cada personagem progride individualmente; inventário e economia são compartilhados. No PvE, os personagens podem executar atividades individuais em paralelo ou atuar em um trio. A unicidade de classe é exigida na criação dos personagens da conta. O jogador recruta e identifica cada personagem pela classe (D-337). Cada classe possui três caminhos de habilidades combináveis; alterar a classe exige excluir o personagem e criar outro. Combate, coleta e outras atividades idle integram o ciclo de progressão. A arena PvP é independente das atividades PvE.

A interface continuará sendo web responsiva, combinando componentes tradicionais e renderização 2D em perspectiva superior oblíqua, com Warspear Online como referência visual (seção 10). Regras da arena estão consolidadas na seção 14; temporadas de 30 dias e reset parcial serão introduzidos após o MVP, assim como guildas e torneios. O escopo do MVP está consolidado na seção 14D; outras mecânicas não aprovadas permanecem propostas.

## 2. Stack tecnológica

### 2.1. Stack base adotada

| Camada | Tecnologia | Responsabilidade |
| --- | --- | --- |
| Linguagem | TypeScript | Frontend, backend e pacotes compartilhados |
| Frontend | Vue 3 + Vite | Interface web e build |
| Engine gráfica | Phaser | Sprites, cenários, animações e efeitos 2D |
| Estilização | Tailwind CSS | Interface responsiva e personalização visual |
| Estado | Pinia | Estado da interface e sincronização com a API |
| Runtime | Node.js (LTS) | Execução do backend |
| Framework backend | NestJS | API, módulos, serviços e orquestração |
| Adaptador HTTP | Fastify | Servidor HTTP |
| ORM | Drizzle ORM | Acesso tipado ao banco e migrations |
| Banco de dados | PostgreSQL | Persistência autoritativa |
| Validação | Zod | Esquemas e contratos de dados |
| Comunicação inicial | REST API | Comunicação cliente-servidor |
| Organização | pnpm Workspaces | Monorepo e dependências |
| Infraestrutura | Docker + Nginx | Containers e proxy reverso |
| Testes | Vitest + Playwright | Testes unitários, integração e E2E |

### 2.2. Tecnologias previstas, com adoção conforme necessidade

| Tecnologia | Finalidade | Gatilho de adoção |
| --- | --- | --- |
| Redis | Cache, filas e estruturas auxiliares | Necessidade comprovada de cache ou filas |
| BullMQ | Jobs e processamento assíncrono | Operações que não devem bloquear a API |
| Piscina | Pool de Worker Threads | Simulações intensivas em CPU |
| Socket.IO | Comunicação em tempo real | Chat, eventos, notificações ou multiplayer que exijam tempo real |
| Cloudflare R2 + CDN | Armazenamento e distribuição de assets | Conforme estratégia de hospedagem e volume de assets |
| Aseprite | Criação e edição de sprites | Produção dos assets pixel art |
| Tiled | Editor de tilemaps | Caso o game design demande mapas |
| Capacitor | Distribuição mobile nativa | Possível expansão posterior, fora do escopo inicial |

As versões exatas das dependências e as configurações de infraestrutura serão definidas na inicialização do projeto.

### 2.3. Justificativa do backend

A escolha por NestJS em vez de Laravel ou Go foi consolidada na discussão tecnológica. Os principais motivos são a produtividade, a adoção de TypeScript em toda a stack, o compartilhamento de contratos e a arquitetura modular do NestJS. Operações computacionalmente intensivas poderão ser isoladas em workers quando necessário, evitando bloquear o event loop da API.

## 3. Arquitetura

### 3.1. Monorepo e monólito modular

Adotar uma aplicação backend organizada por domínios, sem microserviços no início. O monorepo concentra aplicações e bibliotecas, possibilitando compartilhamento controlado de código.

```text
medieval-rpg/
├── apps/
│   ├── web/                  # Vue + Vite + Phaser
│   ├── api/                  # NestJS + Fastify
│   └── worker/               # Futuro processamento assíncrono
├── packages/
│   ├── game-engine/          # Motor de jogo privado (servidor)
│   ├── game-types/           # Tipos compartilhados
│   ├── game-content/         # Definições de conteúdo, com separação público/privado
│   ├── game-utils/           # Funções compartilháveis
│   └── contracts/            # Contratos e validações da API
├── assets/
│   ├── sprites/
│   ├── tilesets/
│   ├── audio/
│   └── icons/
├── infrastructure/
│   ├── docker/
│   └── nginx/
├── pnpm-workspace.yaml
└── package.json
```

Estrutura de referência aprovada como direção arquitetural; os diretórios poderão ser ajustados conforme a implementação. O worker pode ser adiado até existir demanda real.

### 3.2. Responsabilidades das camadas

| Camada | Responsabilidade |
| --- | --- |
| Vue + Pinia | Menus, inventário, HUD, equipamentos, habilidades e estado da interface |
| Phaser | Representação visual de personagens, combate, mapas e efeitos |
| NestJS | Autenticação, autorização, API, casos de uso e coordenação das operações |
| Game Engine | Simulação e cálculo das regras de jogo, sem dependência de HTTP ou banco |
| PostgreSQL | Estado persistente e transações |
| Redis e workers | Cache, filas e processamento complementar, quando necessário |

Fluxo conceitual:

```mermaid
flowchart TD
    V[Vue + Pinia] --- P[Phaser]
    V -->|REST API| A[NestJS + Fastify]
    A --> E[Game Engine - TypeScript puro]
    A --> DB[(PostgreSQL)]
    A -.-> R[(Redis)]
    R -.-> W[Workers]
    W -.-> E
    W -.-> DB
```

O motor de jogo recebe dados e retorna resultados; a aplicação coordena a persistência e as transações. O motor não deve consultar diretamente o PostgreSQL nem depender do NestJS ou do Phaser.

### 3.3. Princípios arquiteturais

- **Servidor autoritativo:** o cliente não determina recompensas, resultados de combate, saldos, experiência ou posição em rankings.
- **Data-driven design:** itens, monstros, habilidades e receitas devem ser definidos por dados sempre que possível, evitando uma implementação específica para cada conteúdo.
- **Progressão por timestamps:** calcular a evolução a partir do tempo transcorrido, sem manter processos permanentes por jogador.
- **Motor independente:** regras de jogo em TypeScript puro, testáveis sem inicializar a API ou conectar ao banco.
- **Simulações reproduzíveis:** usar aleatoriedade controlada pelo servidor para permitir testes e reprodução de resultados quando necessário.
- **Transações atômicas e idempotência:** evitar duplicação de itens, moedas e recompensas, inclusive em acessos simultâneos.
- **Versionamento das regras:** considerar mudanças de balanceamento sem invalidar atividades em andamento.
- **Mobile-first:** considerar telas menores desde o início, sem assumir publicação nativa no MVP.
- **Separação de código público e privado:** compartilhar tipos, contratos e funções seguras; não incluir regras privadas, sementes aleatórias ou dados confidenciais no bundle do navegador.

## 4. Processamento idle e progressão offline

A direção técnica estabelecida é utilizar progressão baseada em timestamps (*lazy evaluation*), com o servidor como autoridade sobre o tempo e os resultados.

Fluxo de referência:

1. O jogador inicia uma atividade; o servidor registra o estado e o instante inicial ou último processamento.
2. O jogador pode fechar o navegador sem interromper necessariamente a atividade.
3. No retorno, na consulta do estado ou na troca de atividade, o backend calcula o período elegível ainda não processado.
4. O motor determina recompensas, custos e condições de interrupção.
5. A aplicação persiste os resultados e atualiza o marco temporal de forma atômica.
6. O frontend apresenta o estado confirmado e pode estimar visualmente o progresso entre sincronizações.

Não é necessário executar um tick no backend para cada jogador a cada segundo. Eventos globais ou outras mecânicas com efeitos independentes do acesso do jogador poderão exigir processamento agendado específico.

**Regras consolidadas.** A eficiência offline é de 100% da atividade equivalente online. Nas novas expedições solo, a presença da conta mantém a expedição em andamento e o limite de 12 horas começa na ausência (D-288). O jogador inicia outra expedição manualmente após o encerramento.

O servidor calcula o tempo elegível até o menor valor entre seu relógio, o corte da ausência e qualquer encerramento antecipado. Consultas e reconciliações preservam o corte e o cursor em campos distintos. A regra de prazo fixo de D-049 continua aplicável às expedições antigas e aos demais tipos já regidos por ela.

## 5. Domínios do jogo — candidatos

A divisão abaixo serve como referência para futuras discussões e incorpora as decisões de identidade já aprovadas; não define o escopo do MVP nem constitui um modelo de banco aprovado.

| Domínio | Possíveis responsabilidades |
| --- | --- |
| Jogadores, equipes e personagens | Contas, aventureiros, classes fixas, equipes, atributos e estado |
| Progressão | Níveis, experiência e atividades idle |
| Combate | Simulação, inimigos, dano e recompensas |
| Habilidades | Evolução de habilidades e efeitos |
| Inventário e equipamentos | Itens, slots e modificadores |
| Crafting e coleta | Recursos, receitas e produção |
| Economia | Moedas, transações, NPCs e interações econômicas entre jogadores |
| Mundo | Mapa de regiões desbloqueáveis, locais e possíveis dungeons |
| Missões | Objetivos e recompensas |
| Competitividade | PvE, arena PvP assíncrona, rankings e temporadas (seção 14) |
| Social | Possíveis guildas, chat e interações |

## 6. Game Design — identidade consolidada

### 6.1. Decisões aprovadas

| Dimensão | Definição consolidada | Implicação para o projeto |
| --- | --- | --- |
| Identidade principal | Competitividade e builds | A construção e otimização da equipe dão propósito à progressão. |
| Estilo de jogabilidade | Idle puro | A execução das atividades e combates é automatizada; evitar ações manuais repetitivas ou reflexos como requisito competitivo. |
| Personagens por jogador | Equipe de aventureiros | A progressão envolve vários personagens e sua composição, não apenas um herói individual. |
| Sistema de classes | Classes fixas | Cada aventureiro pertence a uma classe fixa; catálogo inicial e regras de alteração consolidados na seção 8. Habilidades específicas ainda pendentes. |
| Exploração do mundo | Mapa de regiões desbloqueáveis | A progressão abre novos locais e conteúdos; regras gerais de desbloqueio consolidadas na seção 13; níveis específicos pendentes. |
| Economia | Híbrida | Convivência entre economia de NPCs e interações econômicas entre jogadores; regras gerais de mercado na seção 12. |
| Competitividade | PvE e PvP assíncrono | Desafios contra o ambiente e outros jogadores sem exigir presença simultânea. |
| Tom da ambientação | Fantasia medieval clássica | Direção temática para personagens, criaturas, cenários e narrativa; lore ainda em aberto. |

Essas oito escolhas substituem as propostas anteriores de idle híbrido, personagem único e especializações flexíveis. Não aprovam automaticamente mecânicas auxiliares ou sua presença no MVP.

### 6.2. Avaliação de coerência

Avaliação qualitativa de design: **9/10**. Não se trata de métrica validada por testes com jogadores. Classes fixas favorecem papéis diferenciados e sinergias de equipe; equipes ampliam as possibilidades de builds; combate automatizado e PvP assíncrono são compatíveis com idle puro. O mapa de regiões estrutura a progressão, e a economia híbrida pode sustentar a aquisição e circulação de recursos. O maior risco é que tempo acumulado ou riqueza econômica substituam decisões estratégicas como principal determinante de vitória.

| Risco | Consequência | Mitigação proposta (não aprovada) |
| --- | --- | --- |
| Builds dominantes | Poucas composições viáveis, redução da diversidade | Papéis complementares, contrajogo, testes de simulação e balanceamento recorrente. |
| Idle puro sem profundidade | Jogabilidade vira mera espera ou comparação de poder | Concentrar decisões na preparação: composição, equipamentos e estratégias automatizadas, sem exigir ações em tempo real. |
| Vantagem de veteranos ou jogadores ricos | PvP pouco atrativo para iniciantes e retorno difícil | Matchmaking por critérios competitivos e de progressão; avaliar modos com limites de poder e recompensas não cumulativas de força. |
| Economia híbrida e automação | Inflação, bots, múltiplas contas e manipulação de mercado | Definir fontes e sumidouros de recursos, registro de transações, restrições proporcionais e monitoramento. |
| Muitas classes e personagens | Explosão combinatória de habilidades e maior custo de conteúdo/testes | Começar com elenco e tamanho de equipe contidos; ampliar após validação. |
| PvP assíncrono inconsistente | Resultados opacos, exploração de mudanças de build e dupla concessão de recompensas | Avaliar snapshots versionados, aleatoriedade controlada, resolução no servidor e persistência idempotente. |
| Regiões antigas obsoletas | Conteúdo descartável e economia concentrada em níveis altos | Avaliar recursos de uso transversal e desafios que valorizem diferentes composições. |

### 6.3. Core gameplay loop — proposta histórica, substituída pela seção 7

Preparar equipe → selecionar atividade/região → executar automaticamente (online ou offline) → receber recompensas → evoluir aventureiros/equipamentos → enfrentar desafios PvE/PvP → ajustar composição e repetir.

Esta foi a proposta na versão 0.2.0. A seção 7 registra o ciclo revisado e as decisões consolidadas na versão 0.3.0. A participação em PvP não é presumida como obrigatória para progredir. Expedições, crafting, prioridades de habilidades e outros detalhes permanecem em aberto.

### 6.4. Questões abertas prioritárias

- Fluxo de criação e exclusão dos três aventureiros; a unicidade de classe na conta e a recriação como única forma de alterar a classe estão consolidadas na seção 8. Regras de tratamento de ativos e atividades pendentes ainda abertas.
- Fórmulas e atributos secundários, catálogo e parâmetros de habilidades, nomes e conteúdo dos caminhos de especialização; classes e estrutura das builds consolidadas na seção 8 e atributos primários na seção 9.
- Fórmulas de progressão individual e custo de experimentar novas builds; parâmetros de nível para desbloqueio de regiões (seção 13).
- Motor de combate e direção visual consolidados na seção 10; detalhar condições, alvos, fórmulas e parâmetros.
- Catálogo detalhado de atividades idle e condições de interrupção; solo/trio, eficiência offline de 100% e limite de 12 horas já definidos.
- Detalhar catálogo e geografia do mapa, níveis mínimos e papel de cada região no ciclo de jogo (seção 13).
- Regras gerais da economia híbrida consolidadas na seção 12; detalhar preços, fontes e sumidouros de moeda e proteção contra abuso.
- Parâmetros de matchmaking, defesa, recompensas, rankings e sazonalidade; regras gerais consolidadas na seção 14.
- Narrativa, especificações detalhadas de identidade visual e assets (diretrizes aprovadas na seção 14C) e detalhamento do conteúdo do MVP (seção 14D). Monetização adiada conforme seção 14B.

### 6.5. Implicações técnicas a investigar

A stack aprovada permanece inalterada. O motor de jogo deverá considerar múltiplos combatentes, classes fixas e simulação automatizada. A modelagem de elenco, equipes, inventário e atividades deve respeitar as decisões da seção 7; schema e detalhes de implementação continuam em aberto. Para PvP assíncrono, avaliar estados imutáveis de batalha, versionamento de regras e reprodução de resultados. A economia híbrida reforça a necessidade de transações atômicas, idempotência e rastreabilidade. Essas implicações não fixam um schema de banco nem um protocolo de transporte. O modelo de processamento do combate foi consolidado na seção 10.

## 7. Core Gameplay Loop e sistema de personagens — consolidado

### 7.1. Decisões aprovadas

| Dimensão | Definição consolidada | Implicação |
| --- | --- | --- |
| Personagens ativos simultaneamente | Até 3 | A capacidade de atividade da conta é limitada a três aventureiros. |
| Limite de personagens na conta | Apenas 3 | Não há reservas ou elenco adicional no design atual. |
| Formações PvE | Solo ou trio | Não há formação de dupla; atividades individuais podem ocorrer em paralelo. Desde D-290, expedições são sempre solo e o trio atua em dungeons. |
| Inventário e economia | Compartilhados pela conta | Recursos e moedas pertencem à conta, não a carteiras independentes por personagem. |
| Progressão | Individual | Experiência, nível e evolução são próprios de cada aventureiro. A XP de combate vem somente das expedições solo (D-290). |
| Repetição de classes | Proibida na equipe | Um trio não pode conter dois personagens da mesma classe. |
| Desbloqueio dos personagens | Todos imediatamente | Os três slots estão disponíveis desde o início, sem desbloqueio por progresso. |
| Atividades idle | Combate, coleta e outras atividades | A progressão não se restringe ao combate; catálogo e recompensas específicas ainda pendentes. |
| Arena PvP | Independente das atividades PvE | Participar da arena não interrompe as atividades produtivas em andamento. |

A disponibilidade imediata dos slots não significa que o jogador seja obrigado a criar ou configurar os três personagens antes de começar. A proibição de classes repetidas foi inicialmente aprovada para a equipe e posteriormente estendida à criação dos personagens na conta na versão 0.4.0 (seção 8). O limite de três é o limite total, e não apenas de personagens ativos. Não há previsão consolidada de reservas futuras.

### 7.2. Distribuição dos personagens

- **Solo:** cada personagem pode realizar uma atividade independente, inclusive em mapas diferentes. Estar no mesmo mapa não implica automaticamente combate coletivo; propõe-se agrupamento explícito.
- **Trio:** três personagens de classes distintas atuam conjuntamente no mesmo mapa ou desafio, explorando as complementaridades de suas builds. Desde D-290, o trio atua somente em dungeons, focadas em ouro e itens, sem XP.
- **Dupla:** não permitida. Não existe a configuração de dois personagens em um grupo e um terceiro em outra atividade.

Uma regra operacional recomendada é permitir apenas uma atividade produtiva simultânea por personagem. O trio ocuparia os três slots produtivos; se um personagem estivesse indisponível, não haveria conversão automática para dupla. A resolução de atividades interrompidas, derrota, recuperação e transição solo/trio permanece em aberto. A arena constitui uma modalidade paralela, não uma atividade produtiva adicional.

### 7.3. Core gameplay loop — direção consolidada

**Loop primário (PvE):** distribuir os aventureiros em solo ou trio → selecionar mapa e atividade idle → executar automaticamente, inclusive offline → receber recompensas e experiência → melhorar as builds individuais com recursos compartilhados → desbloquear ou enfrentar desafios mais avançados → repetir.

**Atualização 0.24.0 (D-290):** os personagens evoluem individualmente nas expedições solo, única fonte de XP de combate. A dungeon reúne o trio para obter ouro e itens, sem XP. A escolha passa a ser entre progressão individual e recompensas materiais do trio.

**Loop secundário (PvP):** preparar composição e builds → participar de combates assíncronos independentes do PvE → analisar resultados → aprimorar a estratégia e os equipamentos → competir novamente. As regras gerais de classificação, recompensas e participação estão consolidadas na seção 14;  PvP não deve ser um pré-requisito presumido para evolução PvE.

O principal diferencial operacional é o custo de oportunidade entre concentrar toda a equipe em um desafio difícil e distribuir os aventureiros por atividades distintas. Combate, coleta, crafting e regras gerais de exploração, dungeons e chefes estão aprovados (seções 12 e 13); catálogos e parâmetros concretos continuam sujeitos a definição. O ciclo descreve a direção de design, não fórmulas, taxas ou requisitos finais.

### 7.4. Avaliação de coerência e riscos

Avaliação qualitativa: **8,5/10**. O modelo reduz a complexidade de gerenciamento, limita a capacidade produtiva e fortalece o papel das sinergias. Por outro lado, um elenco de apenas três classes sem reservas diminui a possibilidade de mudar a composição, o que entra em tensão com a identidade competitiva centrada em builds. A nota não é resultado de testes com jogadores.

| Risco | Implicação | Mitigação proposta (não aprovada) |
| --- | --- | --- |
| Escolha de classes com apenas três slots | Uma escolha ruim pode tornar a conta inviável para certas estratégias e reduzir o interesse em novas classes. | A decisão posterior exige excluir e recriar o personagem (seção 8); avaliar orientação na criação, proteção contra exclusão acidental e recuperação de defasagem, sem permitir troca de classe. |
| Classes duplicadas fora do trio | Se duplicatas forem permitidas na criação, uma conta pode não conseguir formar um trio válido. | Resolvido no design pela unicidade na criação dos personagens (seção 8); validar também no servidor. |
| Ausência de duplas | Se um personagem não atender ao requisito de um mapa ou estiver indisponível, o trio inteiro pode ser impedido de atuar. | Disponibilizar atividades solo eficientes, recuperação e mecanismos moderados de aproximação de nível; definir elegibilidade do trio. |
| Solo versus trio | Uma formação pode dominar todas as outras por eficiência de XP ou loot. | Diferenciar recursos comuns, diversidade, dificuldade, sinergias e recompensas raras; medir retorno por personagem-hora, não só por combate. |
| Progressão individual desigual | Classes de suporte ou coleta podem ficar para trás; personagens fracos podem bloquear conteúdo de equipe. | Avaliar XP de participação, progressão não dependente apenas do golpe final e mecanismos de recuperação de defasagem. |
| Inventário compartilhado | Atividades simultâneas podem disputar consumíveis, materiais e equipamentos. | Definir reserva/alocação de recursos, propriedade e uso exclusivo de equipamento, ordenação de eventos e transações atômicas. |
| Três personagens desde o início | A curva de aprendizado pode ser alta para iniciantes. | Tutorial que apresenta um personagem por vez sem bloquear os outros slots; sugerir combinações iniciais sem torná-las obrigatórias. |
| PvP paralelo | Mudanças de equipamento, recursos ou atributos durante o combate podem criar inconsistências e exploração. | Utilizar snapshots imutáveis de batalha, versão de regras e resolução independente de HP/consumíveis do PvE; detalhar limites e recompensas da arena conforme seção 14. |

### 7.5. Direção proposta para balanceamento solo/trio

Solo deveria oferecer autonomia, diversificação de materiais e boa eficiência de progressão individual; trio deveria oferecer acesso a desafios mais difíceis, sinergias e recompensas diferenciadas. Não se deve assumir que todo trio ganha mais XP ou loot por personagem, nem impor multiplicadores arbitrários antes de testar a economia. Três personagens separados gastam três personagens-hora por hora de relógio, assim como um trio completo. Comparar retorno por esse denominador, considerando tempo de combate, chance de derrota, consumíveis e valor dos itens, é uma forma proposta de avaliar o custo de oportunidade. Não existem valores numéricos de balanceamento aprovados nesta etapa; as seis classes foram posteriormente definidas na seção 8.

**Atualização 0.24.0:** D-290 separa os papéis. Expedições solo concedem XP, ouro e itens; dungeons em trio concedem apenas ouro e itens. Comparar o retorno material por personagem-hora e o custo de XP não obtida durante a dungeon.

### 7.6. Implicações técnicas

- Separar estado da conta (inventário, moedas e transações) de estado dos personagens (classe, nível, XP, atributos, equipamentos e atividade).
- Validar no servidor os limites de três personagens, formações solo/trio e unicidade de classe na conta (conforme seção 8); tratar a configuração inicial em transações que impeçam criação concorrente acima do limite.
- A mudança de formação deve resolver o progresso pendente até um marco temporal consistente antes de encerrar/iniciar atividades, sem recompensas duplicadas. O modelo de atividades pode representar um ou três participantes, sem depender de uma equipe permanente para toda atividade solo.
- Processar atividades concorrentes que compartilham recursos com controle transacional, ordenação temporal consistente e idempotência. Avaliar reservas de consumíveis para reduzir conflitos; não presumir que a ordem de acesso do cliente determina o resultado.
- Manter resolução do PvP separada da atividade PvE, com snapshots como abordagem recomendada e sem presumir consumo de recursos produtivos. Resolução competitiva autoritativa e regras de recompensas permanecem necessárias.
- Preservar NestJS, PostgreSQL, motor TypeScript independente e progressão baseada em timestamps. Não há necessidade automática de WebSocket, filas ou workers dedicados para cada personagem.

As sugestões de modelagem e execução desta seção são diretrizes de investigação, não schema final ou requisitos detalhados já aprovados.

### 7.7. Questões em aberto para a próxima etapa

1. Classes iniciais e papéis flexíveis estão definidos na seção 8; detalhar a viabilidade solo/trio e o catálogo de habilidades.
2. Unicidade na criação e exclusão/recriação foram consolidadas na seção 8; detalhar efeitos da exclusão e proteção contra erros.
3. Três caminhos combináveis e slots de habilidades estão definidos na seção 8; detalhar fórmulas de atributos (seção 9), equipamentos, habilidades e seus custos.
4. As regras gerais de nível, XP e profissões foram consolidadas na seção 9; detalhar curvas, diferença de nível no trio, desbloqueio de mapas e recuperação de personagens derrotados.
5. Como funcionam combate automatizado, targeting, sinergias, posicionamento, recompensas e consumo de recursos?
6. Formato trio versus trio consolidado na seção 10; regras gerais de matchmaking, defesa, frequência, classificação e recompensas consolidadas na seção 14; parâmetros ainda pendentes.
7. Combate, coleta e crafting integram o MVP (seção 14D); quais detalhes adicionais de atividade serão necessários? Limite de atividade e eficiência offline foram definidos na seção 9; detalhar regras de inventário e economia.

## 8. Sistema de classes — consolidado

### 8.1. Decisões aprovadas

| Dimensão | Definição consolidada |
| --- | --- |
| Quantidade inicial | Seis classes |
| Catálogo inicial | Guerreiro, Arqueiro, Mago, Ladino, Clérigo e Paladino |
| Papéis de combate | Flexíveis e não obrigatórios; não impor a composição tank, DPS e healer |
| Especialização | Três caminhos de habilidades combináveis por classe |
| Habilidades equipáveis | Quatro ativas e duas passivas por personagem (D-351) |
| Estratégia de combate | Condições de ativação configuráveis pelo jogador, com execução automática |
| Profissões | Independentes das classes |
| Alteração de classe | Excluir o personagem e criar outro; não existe troca de classe do personagem existente |
| Classes repetidas | Proibidas já na criação dos personagens da conta |

Estas nove decisões complementam as definições anteriores: até três personagens por conta, sem reservas, progressão individual, PvE solo ou trio, inventário e economia compartilhados, arena independente do PvE. Uma conta não pode manter dois personagens da mesma classe, mesmo em atividades solo. Não há necessidade de criar os três imediatamente. A nova regra de alteração de classe substitui a proposta de troca controlada; esta última não deve ser tratada como funcionalidade aprovada. Profissões independentes significa que a classe não restringe a escolha de profissão; a progressão profissional é individual e independente do combate (seção 9); catálogo, limite e modelo de progressão profissional consolidados na seção 12; fórmulas e parâmetros pendentes.

**Recrutamento por classe (D-337, 05/12/2026).** O jogador escolhe a classe ao recrutar. A interface identifica cada personagem pela classe, inclusive os já recrutados.

Com seis classes distintas, há 20 combinações de trio sem considerar ordem, posicionamento ou builds. Existem 18 caminhos de habilidades no catálogo inicial e até 18 habilidades equipadas em um trio completo (12 ativas e 6 passivas), excluindo eventual ataque básico, cuja implementação segue aberta.

### 8.2. Identidade e caminhos — propostas de detalhamento

A lista de classes e a quantidade de caminhos estão aprovadas; nomes, papéis predominantes, habilidades, efeitos e valores abaixo são propostas, não requisitos fechados.

| Classe | Identidade proposta | Caminho 1 | Caminho 2 | Caminho 3 | Estratégia solo sugerida |
| --- | --- | --- | --- | --- | --- |
| Guerreiro | Resistência física, combate corpo a corpo | Defesa | Ofensiva | Tática | Bloqueio e resistência |
| Arqueiro | Dano físico à distância, precisão | Precisão | Velocidade | Armadilhas | Dano sustentado e controle |
| Mago | Dano mágico, área e controle | Fogo | Gelo | Arcano | Barreiras e controle elemental |
| Ladino | Dano explosivo, evasão | Assassinato | Venenos | Evasão | Eliminação rápida e evasão |
| Clérigo | Cura, suporte e dano sagrado | Cura | Dano sagrado | Bênçãos | Cura própria e dano |
| Paladino | Mitigação, proteção e suporte | Proteção | Justiça | Purificação | Escudos e recuperação |

Os caminhos devem admitir combinações, sem transformá-los em subclasses mutuamente exclusivas. A versão 0.13.0 permite maximizar todas as habilidades, acumular pontos excedentes e combinar caminhos sem pré-requisitos entre eles. Sinergias emergem das habilidades; não há bônus explícitos por composição. A redefinição mediante moedas e o máximo de cinco níveis por habilidade permanecem; custo de um ponto por nível aprovado. Requisitos de nível e detalhes de conteúdo seguem pendentes (seção 8.6). Todas as classes precisam ter uma trajetória solo viável, ainda que apresentem eficiências distintas por atividade ou região.

### 8.3. Avaliação de coerência e riscos

Avaliação qualitativa: **8,5/10**, sem validação empírica. Seis classes e caminhos combináveis proporcionam diversidade dentro do limite de três personagens. O maior conflito está na experimentação competitiva, pois a composição pode mudar de forma permanente somente por exclusão/recriação. As medidas abaixo são propostas de mitigação, não decisões adicionais.

| Risco | Implicação | Mitigação proposta |
| --- | --- | --- |
| Exclusão para trocar classe | Perda de investimento individual, arrependimento e resistência a mudanças de meta ou novas classes | Prévia das classes, ambiente de testes sem progressão, confirmação explícita de exclusão, possibilidade de recuperação de defasagem e cuidado em alterações de balanceamento; sem troca de classe. |
| Trio com personagem recém-criado | A diferença de nível pode limitar o PvE coletivo, já que duplas não são permitidas | Atividades solo eficientes e mecanismos de aproximação de nível que não permitam exploração de recompensas. |
| Papéis flexíveis versus eficiência | Tank/healer podem se tornar obrigatórios; Guerreiro/Paladino ou Clérigo/Paladino podem perder diferenciação | Garantir identidades mecânicas distintas e testar composições sem cura ou tank tradicionais, tanto em PvE quanto PvP. |
| Caminhos combináveis | Builds dominantes e explosão combinatória | Limites de slots, custos de oportunidade na seleção e simulação de combinações e confrontos. |
| Condições configuráveis | Regras conflitantes, combate opaco e excesso de configuração | Começar com condições predefinidas, ordem de prioridade determinística, comportamento padrão e validação de gatilhos; registrar motivos de ativação. |
| Profissões independentes | Uma combinação de profissões pode dominar a economia | Balancear produção, consumo e especialização de profissões independentemente da classe de combate. |
| Exclusão com inventário compartilhado | Perda involuntária de ativos, duplicação de recompensas e referências inválidas em atividades ou arena | Fluxo transacional de exclusão, resolver atividades pendentes, definir destinação de equipamentos, preservar recursos da conta conforme suas regras e invalidar configurações competitivas obsoletas. |

### 8.4. Implicações técnicas e estratégia de combate

A stack NestJS, PostgreSQL e motor de jogo TypeScript puro permanece inalterada. Recomendações de implementação, ainda sem schema definitivo:

- Validar no servidor limite de três personagens e unicidade de classe na conta; avaliar restrição única no banco para personagens existentes/ativos, com tratamento consistente de exclusões e criação concorrente.
- Representar classes, caminhos, habilidades e efeitos por dados versionados. Validar pertencimento à classe, desbloqueios, pré-requisitos e limites de quatro ativas e duas passivas.
- Representar condições de ativação como dados tipados e validados (por exemplo, vida própria ou de aliado abaixo de um limiar, habilidade disponível, quantidade de inimigos). Não executar código arbitrário fornecido pelo cliente. Definir prioridade, alvo, custo, cooldown e comportamento quando nenhuma condição for satisfeita.
- Resolver combates no servidor com regras reproduzíveis; considerar snapshots de builds e condições para PvP, logs de decisão e versionamento das regras de atividades em andamento.
- Tratar exclusão/recriação como operações de ciclo de vida do personagem, não como alteração do campo de classe. Definir fechamento de atividades solo/trio, recompensas pendentes, equipamentos, histórico competitivo e referências antes de liberar o slot. Uma eventual exclusão lógica é detalhe técnico, não autorização para personagens reservas ou troca de classe.
- Separar progressão de combate e profissões no domínio; manter a independência da escolha de profissão em relação à classe. A titularidade da progressão profissional é individual por personagem (seção 9); armazenamento e schema ainda serão definidos.

### 8.5. Questões abertas

- Os cinco atributos primários estão definidos na seção 9 e os recursos universais de vida e mana na seção 10. A lista de secundários foi aprovada na seção 9.10.1; quais coeficientes de dano/defesa e parâmetros de XP serão utilizados?
- Quais 72 habilidades integram o catálogo final, quais níveis mínimos, requisitos de equipamento e custos de redefinição serão adotados? As regras gerais de desbloqueio, aprimoramento e redefinição estão na seção 9.
- O modelo de prioridade, condição única e fallback para ataque básico está consolidado na seção 10. Quais condições, critérios de alvo e parâmetros de mana e recarga das ativas estarão disponíveis?
- Quais regras regem a exclusão/recriação: confirmação, equipamentos, experiência/profissões, atividades em andamento, histórico de arena, recompensas pendentes e eventual proteção contra abuso? Não foi aprovado preservar progresso individual ao recriar; o inventário e a economia continuam pertencendo à conta.
- Como garantir viabilidade solo e diversidade dos 20 trios, evitando a obrigatoriedade prática de tank/healer e a dominância de uma classe?
- Catálogo, disponibilidade e modelo de progressão profissional consolidados na seção 12; fórmulas e detalhes de produção pendentes.

**Etapas relacionadas:** regras gerais de progressão na seção 9, motor de combate na seção 10 e estrutura de habilidades na seção 8.6. A seleção do MVP está na seção 14D.2 e as fórmulas seguem em calibração.

### 8.6. Habilidades e especializações — decisões da versão 0.13.0

**D-351 (01/01/2027).** A seção 14D.2 reúne as regras vigentes. As propostas de 8.6.1 e 8.6.2 preservam o histórico. As habilidades ali chamadas supremas passam a ser ativas no MVP.

**Atualização 0.23.0:** as 72 habilidades continuam como catálogo completo de referência. D-230 define as 60 do MVP, e D-289 aprova a distribuição e seleção na seção 14D.2. Os cálculos de 180 combinações e 60 pontos abaixo referem-se ao catálogo de 72.

| Tema | Definição consolidada |
| --- | --- |
| Especializações | Três caminhos combináveis, sem pré-requisitos entre caminhos |
| Catálogo completo | 12 habilidades por classe, 72 no total |
| Pontos em níveis elevados | Permitir maximizar todas as habilidades |
| Excedentes | Acumular para futuras habilidades |
| Desbloqueio | Qualquer habilidade da classe desde o nível 1, por um ponto |
| Aprimoramento | Um ponto por rank, até o rank 5 |
| Ativas | Custos de mana e recargas por habilidade |
| Prioridade | Ativas na mesma lista ordenada |
| Requisitos de armas | Sim, em habilidades específicas |
| Dano básico | Tipo definido pela arma |
| Sinergias | Naturais, através das habilidades; sem bônus explícitos por composição |
| Secundários | Aprovar os 12 da seção 9.10.1; sem Precisão e Dano Crítico independentes |
| Catálogo apresentado | Referência inicial, sujeito a balanceamento |

#### 8.6.1. Distribuição proposta e progressão

Proposta: quatro habilidades por caminho (duas ativas, uma passiva, uma suprema). Por classe: 6 ativas, 3 passivas, 3 supremas; no jogo: 36 ativas, 18 passivas, 18 supremas. Slots aprovados permanecem 3/2/1. A seleção de habilidades equipadas, sem ordem, com slots completos, sem considerar requisitos de arma, totaliza C(6,3) × C(3,2) × 3 = 180 combinações por classe, frente a 900 na proposta de 15 habilidades. Redução de 20% no volume e 80% nas combinações teóricas. Cada trio possui até 180³ = 5.832.000 seleções antes de considerar posição, condições, equipamento, níveis ou pontos; 20 trios possíveis sem ordem. Não são todas builds viáveis.

Com um ponto por rank incluindo o desbloqueio e 5 ranks por habilidade, são 60 pontos para maximizar as 12. Sob a hipótese anterior de iniciar no nível 1 sem pontos de habilidade e ganhar um ponto por nível a partir do nível 2, isso é possível a partir do nível 61, desde que todos os requisitos estejam satisfeitos. Níveis mínimos e pontos iniciais continuam pendentes. Excedentes acumulam sem conversão; a especialização avançada passa a ocorrer pela seleção dos slots e estratégias, não pelo bloqueio de caminhos. A redefinição paga continua prevista, especialmente antes da maximização; custo e política de troca de habilidades equipadas pendentes. Sugere-se não cobrar pela simples troca de habilidades já aprendidas fora de um encontro, sem aplicar mudanças retroativamente. Nenhum orçamento investível máximo além do catálogo finito foi aprovado. Não introduzir pré-requisitos entre caminhos; evitar dependências internas é recomendação, não requisito adicional.

#### 8.6.2. Catálogo de referência — 72 candidatas e 18 alternativas

A seleção abaixo é uma proposta de redução das 90 ideias apresentadas. Mantém todas as ativas e supremas e uma das duas passivas de cada caminho. As 18 passivas alternativas não fazem parte das 72 candidatas nem constituem expansão aprovada; podem substituir candidatas ou ser reconsideradas futuramente. Nomes, efeitos, requisitos e números não são definitivos.

| Classe / caminho | Ativa 1 | Ativa 2 | Passiva candidata | Suprema | Passiva alternativa (fora das 72) |
| --- | --- | --- | --- | --- | --- |
| Guerreiro / Defesa | Golpe de Escudo — dano e atordoamento | Provocação — priorização do usuário | Pele de Ferro — defesa física | Fortaleza Inabalável — redução de dano próprio | Guardião — bloqueio |
| Guerreiro / Ofensiva | Golpe Brutal — dano individual | Redemoinho — dano múltiplo | Fúria — ataque físico | Ira do Berserker — ataque e velocidade | Carnificina — dano contra HP baixo |
| Guerreiro / Tática | Quebra de Guarda — reduzir defesa | Grito de Guerra — ataque físico aliado | Comandante — defesa física coletiva | Investida Devastadora — dano e interrupção múltiplos | Veterano — duração de controles |
| Arqueiro / Pontaria | Disparo Preciso — dano e contorno parcial de evasão | Flecha Perfurante — ignora parte da defesa | Atirador Experiente — críticos | Flecha da Ruína — dano individual elevado | Marca do Caçador — dano por ataques consecutivos |
| Arqueiro / Velocidade | Disparo Duplo — dois ataques | Chuva de Flechas — dano múltiplo | Cadência — velocidade básica | Rajada Implacável — frequência básica temporária | Reflexos — evasão |
| Arqueiro / Armadilhas | Armadilha de Espinhos — sangramento | Armadilha Enredante — lentidão de ataque | Sobrevivente — proteção com HP baixo | Campo de Armadilhas — dano periódico e lentidão | Caçador Paciente — dano contra controlados |
| Mago / Fogo | Bola de Fogo — dano e queimadura | Explosão Flamejante — área | Combustão — queimaduras | Meteoro — dano em área e queimadura | Piromancia — dano de fogo |
| Mago / Gelo | Lança de Gelo — dano e lentidão | Prisão Glacial — congelamento | Armadura de Gelo — proteção física própria | Nevasca — dano periódico e controle coletivo | Frio Extremo — dano contra alvos sob gelo |
| Mago / Arcano | Míssil Arcano — dano individual | Barreira Arcana — barreira própria | Fluxo Arcano — regeneração de mana | Sobrecarga Arcana — poder mágico temporário | Mente Expandida — mana máxima |
| Ladino / Assassinato | Ataque Furtivo — pode atingir retaguarda | Execução — dano contra HP baixo | Lâmina Mortal — críticos | Dança das Lâminas — ataques concentrados | Oportunista — dano contra incapacitados |
| Ladino / Venenos | Lâmina Envenenada — veneno acumulável | Toxina Debilitante — redução de cura | Toxicologia — dano de venenos | Epidemia — veneno em todos os inimigos | Veneno Persistente — duração dos venenos |
| Ladino / Evasão | Bomba de Fumaça — evasão própria | Golpe Desorientador — enfraquecimento e interrupção | Instinto de Sobrevivência — redução de dano com HP baixo | Véu das Sombras — evasão temporária | Passos Leves — evasão |
| Clérigo / Cura | Cura — recuperação individual | Regeneração — cura periódica | Fé Inabalável — poder de cura | Milagre Divino — cura coletiva | Misericórdia — cura ampliada em HP baixo |
| Clérigo / Dano sagrado | Julgamento Sagrado — dano sagrado | Chama Divina — dano periódico | Convicção — dano sagrado | Ira Celestial — dano sagrado múltiplo | Luz Purificadora — dano contra mortos-vivos e demoníacos |
| Clérigo / Bênçãos | Bênção de Poder — ataque aliado | Dissipar — remover efeito negativo | Harmonia — regeneração de mana dos aliados | Consagração — fortalecimento coletivo | Espírito Divino — regeneração própria |
| Paladino / Proteção | Escudo Sagrado — barreira individual | Proteção Divina — redução de dano aliada | Aura Protetora — defesa mágica coletiva | Bastião Sagrado — barreiras coletivas | Égide — bloqueios próprios |
| Paladino / Justiça | Golpe Justo — dano físico | Martelo Divino — dano sagrado e atordoamento | Cruzado — ataque físico | Julgamento Final — dano físico e sagrado | Devoção — ataque mágico |
| Paladino / Purificação | Purificar — remove efeitos negativos | Luz Restauradora — cura moderada | Pureza — redução de dano periódico coletivo | Redenção — purificação e resistência temporária | Vontade Sagrada — duração de controles |

Pontaria é nome candidato para o antigo caminho Precisão; não é atributo secundário. Priorizar passivas com utilidade própria, reduzir sobreposição e preservar opções solo. Paladino previne dano; Clérigo restaura HP; Guerreiro é especialista em defesa física; Arqueiro em dano sustentado; Ladino em alvos prioritários/venenos; Mago em magia elemental e controle. A distinção entre Golpe de Escudo (escudo), Disparo Preciso (arco/besta) e outras habilidades com requisitos é proposta de conteúdo. Ataques básicos dependem do tipo de dano da arma; para armas mágicas, utilizar ataque mágico, para físicas, ataque físico, como direção de detalhamento. Desarmado, armas híbridas, habilidades incompatíveis com equipamento e mudança de arma em atividade permanecem pendentes. Armadilhas são efeitos lógicos, não colisões ou coordenadas.

#### 8.6.3. Execução e riscos

As quatro ativas seguem a prioridade configurada. Selecionar a primeira elegível em cada janela de ação (mana, recarga, condição, arma, alvo), com fallback para ataque básico quando pronto. Passivas equipadas operam automaticamente. Manter uma condição estruturada por habilidade (seção 10). Definir regras de início de recarga, cancelamento de conjuração, custo, empilhamento, alvos e visibilidade. Passivas com efeitos em equipe precisam de política de ativação em solo; não exigir funções fixas. Validar ataques básicos mágicos e físicos, armas que ocupam duas mãos e habilidades incompatíveis antes de iniciar atividade; recomendar aviso/bloqueio de configuração inválida, sem adotar política final. Equipamentos reais e snapshots do combate continuam sujeitos a validação autoritativa.

Riscos: apenas três passivas por classe e duas equipadas podem gerar uma escolha óbvia; testar as três duplas e substituir passivas dominadas. Limitação de slots não elimina vantagem inicial de níveis de habilidade nem disparidade de poder real. Após 60 pontos o catálogo atual deixa de ser sumidouro de pontos; não criar teto artificial ou moeda adicional para os excedentes. A exclusão/recriação da classe torna mudanças de meta especialmente sensíveis. Testar todas as classes em solo e trios sem Guerreiro, Paladino ou Clérigo. Evitar dano e cura ilimitados via procs recursivos, controle permanente, evasão excessiva e barreiras acumuláveis sem limites. Coeficientes, cooldowns, requisitos exatos e lista final de 72 continuam em aberto; o catálogo completo não é compromisso de implementar todas as habilidades no MVP.

#### 8.6.4. Implementação e próxima etapa

Conteúdo declarativo e versionado em `packages/game-content/skills` por classe; motor puro TypeScript em `packages/game-engine/combat/{skills,targeting,conditions,effects,triggers,cooldowns}`. Definições tipadas: classe, caminho, tipo, nível mínimo, ranks, custo de mana, recarga, conjuração, alvos, requisitos de arma, efeitos e gatilhos. Componentes genéricos para dano, cura, barreira, buffs/debuffs, controle, efeitos periódicos, purificação e recursos; impor limites de encadeamento, validar referências e evitar execução de código arbitrário. Versionar regras e snapshots; preservar resultados históricos; proteger pontos e alterações de build com transações e idempotência. A stack não muda.

Próxima etapa proposta: simulador headless (TypeScript + Vitest) antes da interface; invariantes, ataques/recargas, mana, acertos, críticos, bloqueios, efeitos, condições e limites de duração; rodar cenários solo e os 20 trios, amostrar builds em vez de cruzar todas as combinações, usar múltiplas sementes e alternar lados, medir vitória, empate, TTK, DPS, cura efetiva, mana, controle, progressão e desempenho. Calibrar atributos, habilidades, poder de combate e diferença de níveis sem normalizar arena. Nenhuma simulação completa foi executada nesta consolidação.

## 9. Atributos e progressão — regras gerais consolidadas

### 9.1. Decisões aprovadas

O sistema terá exatamente cinco atributos primários: Força (STR), Inteligência (INT), Vitalidade (VIT), Agilidade (AGI) e Espírito (SPI). A Destreza (DEX) não será um atributo primário. Força representa o poder ofensivo físico, tanto corpo a corpo quanto à distância; assim, Guerreiro, Arqueiro e Ladino podem utilizar o mesmo atributo ofensivo sem perder suas identidades de classe. As diferenças devem emergir de habilidades, equipamentos e mecânicas de combate, não da necessidade de um atributo primário distinto por classe.

### 9.2. Responsabilidades dos atributos — direção de design

| Atributo | Identidade | Efeitos secundários propostos |
| --- | --- | --- |
| Força (STR) | Poder físico | Ataque físico, incluindo ataques à distância |
| Inteligência (INT) | Poder mágico | Ataque mágico e mana máxima |
| Vitalidade (VIT) | Sobrevivência | Vida máxima e defesa física |
| Agilidade (AGI) | Velocidade | Velocidade de ataque básico e evasão |
| Espírito (SPI) | Sustentação | Poder de cura, regeneração de mana e defesa mágica |

A tabela registra a direção de design revisada; coeficientes, fórmulas, afinidades numéricas e limites permanecem experimentais; a lista de 12 atributos secundários foi aprovada na versão 0.13.0. Espírito permanece separado de Inteligência para possibilitar builds mágicas ofensivas e de cura/sustentação. Acesso aos atributos não precisa ser exclusivo de classes; a distribuição híbrida está consolidada na seção 9.5, enquanto coeficientes e escalonamento por habilidade serão definidos posteriormente.

### 9.3. Atributos secundários — proposta inicial

A proposta histórica de 14 atributos incluía precisão e dano crítico independentes. A versão 0.12.0 aprovou simplificar ainda mais os secundários (D-158); a proposta atual de 12 atributos consta na seção 9.10. A lista exata foi aprovada na versão 0.13.0 (D-181). Penetração, redução de recarga e resistência a controle como atributos universais não são requisitos iniciais; isso não elimina efeitos específicos de habilidades nem a resistência progressiva a controle já aprovada.

### 9.4. Implicações para classes e balanceamento

| Classe | Afinidades conceituais (não exclusivas) |
| --- | --- |
| Guerreiro | Força e Vitalidade |
| Arqueiro | Força e Agilidade |
| Mago | Inteligência e Espírito |
| Ladino | Força e Agilidade |
| Clérigo | Espírito e Inteligência |
| Paladino | Força, Vitalidade, Espírito e Inteligência |

Arqueiro e Ladino podem compartilhar afinidades: diferenciar dano sustentado à distância, precisão e armadilhas de dano explosivo corpo a corpo, críticos, venenos e evasão. Não criar um sexto atributo somente para separar essas classes.

Riscos e recomendações de balanceamento (não regras definitivas):

- Agilidade pode dominar por combinar frequência de ataques e evasão; avaliar retornos decrescentes e manter recargas de habilidades independentes da velocidade de ataque básico inicialmente.
- Vitalidade pode multiplicar a sobrevivência ao aumentar vida e defesa física; testar vida efetiva, não apenas porcentagens de redução de dano.
- Espírito pode favorecer composições de desgaste ao combinar cura, regeneração e resistência mágica; testar interações com barreiras, redução de cura e duração de combate.
- Força deve sustentar tanto dano físico corpo a corpo quanto à distância, sem tornar as classes mecanicamente equivalentes. Avaliar coeficientes específicos das habilidades e equipamentos.
- Manter cálculos no motor TypeScript autoritativo, com definições versionáveis, testes de extremos e simulações solo/trio/PvP. Não fixar valores antes de avaliar o sistema de combate.

### 9.5. Sistema de progressão — decisões aprovadas

| Dimensão | Definição consolidada |
| --- | --- |
| Nível máximo inicial | Sem limite de nível de combate |
| Curva de experiência | Polinomial crescente |
| Distribuição de atributos | Híbrida: crescimento automático por classe e pontos livres |
| Pontos automáticos | 5 por nível ganho |
| Pontos livres | 2 por nível ganho |
| Pontos de habilidades | 1 na criação e mais 1 nos níveis 5, 10, 15 e demais múltiplos de 5 (D-351) |
| Evolução das habilidades | Desbloqueio e aprimoramento por pontos; sem evolução por uso |
| Nível máximo por habilidade | 5 |
| Redefinição de atributos e habilidades | Permitida mediante moedas do jogo |
| Progressão profissional | Individual por personagem e independente do nível de combate |
| Endgame | Predominantemente horizontal |
| Eficiência offline | 100% em relação à atividade equivalente online |
| Limite da expedição solo | 12 horas por ausência (D-288) |

Estas 13 decisões substituem as propostas anteriores de nível máximo 60, três pontos livres e limite de 24/48 horas. Não existe limite de nível de combate definido; habilidades têm limite de cinco níveis; profissões passaram a ter nível sem limite por decisão posterior (seção 12). A classe permanece fixa e só pode ser alterada excluindo e recriando o personagem. Permanecem três caminhos de habilidades combináveis, quatro ativas e duas passivas equipáveis e condições de combate configuráveis. A economia e o inventário continuam compartilhados pela conta; níveis e profissões são individuais.

### 9.6. Crescimento dos personagens — consequências e propostas

No nível L, o personagem recebeu 5(L−1) pontos automáticos e 2(L−1) pontos livres além dos atributos iniciais. O total de pontos de habilidade é 1 + ⌊L/5⌋, incluindo o ponto inicial. São sete pontos de atributos por nível ganho, dos quais 5/7 (71,4%) correspondem ao crescimento natural e 2/7 (28,6%) à distribuição livre.

| Classe | STR | INT | VIT | AGI | SPI |
| --- | ---: | ---: | ---: | ---: | ---: |
| Guerreiro | 2 | 0 | 2 | 1 | 0 |
| Arqueiro | 2 | 0 | 1 | 2 | 0 |
| Mago | 0 | 3 | 1 | 0 | 1 |
| Ladino | 2 | 0 | 0 | 3 | 0 |
| Clérigo | 0 | 1 | 1 | 0 | 3 |
| Paladino | 1 | 1 | 2 | 0 | 1 |

A distribuição automática da tabela foi aprovada na versão 0.12.0 (D-157), com soma de cinco em cada linha. Os dois pontos livres permanecem. Atributos iniciais e coeficientes de conversão em secundários continuam experimentais; eventual revisão da distribuição aprovada exige nova decisão.

A curva de XP poderá utilizar, como modelo ilustrativo, XP necessária para passar do nível L ao L+1 = a·L^p (a > 0, p inteiro positivo), com parâmetros ainda não definidos. O XP acumulado cresce pela soma dos requisitos individuais. Curva polinomial não garante por si só desaceleração: se a geração de XP por hora crescer na mesma proporção ou mais rapidamente, a duração dos níveis não aumenta. Balancear XP/hora por mapa, classe, atividade e formação. As metas temporais propostas anteriormente para atingir o nível 60 não são compromissos; não há nível máximo nem ponto de entrada no endgame já definidos.

### 9.7. Coerência, riscos e mitigação

Avaliação qualitativa: 8/10, sem simulações ou testes de jogadores. Os pontos abaixo são recomendações e questões de design, não novas decisões aprovadas.

| Risco | Implicação | Mitigação proposta |
| --- | --- | --- |
| Níveis ilimitados x competitividade | Veteranos podem acumular vantagens irreversíveis de atributos | Matchmaking por Elo e poder auxiliar e divisões adotados na seção 14; arena sem normalização. Avaliar fórmulas gerais com retornos decrescentes; não limitar o nível global nem suprimir pontos ganhos. |
| Níveis ilimitados x endgame horizontal | A progressão vertical continua existindo; nível pode dominar equipamentos e estratégia | Considerar retornos decrescentes no efeito de atributos, XP/hora calibrada, conteúdo por marcos e equipamentos situacionais; definir entrada no endgame sem depender de nível máximo. |
| Pontos de habilidades ilimitados x árvore finita | Eventualmente todos os caminhos podem ser maximizados; pontos excedentes ficam sem finalidade | Maximização integral permitida; excedentes acumulados para novas habilidades. Especialização pelos quatro espaços de ativas e dois de passivas, mantendo máximo 5 por habilidade (seção 8.6). |
| Limite de 12 horas | Ausências acima do limite encerram a expedição e exigem novo início | Interface de reinício simples e coletivo para os três personagens. |
| Classes fixas e recriação | Distância entre um personagem novo e os demais pode crescer indefinidamente | Avaliar recuperação de defasagem, ambientes de teste sem progressão e requisitos de mapas/XP que evitem carregamento abusivo. |
| Profissões individuais | Excluir personagem pode destruir investimento profissional; gestão de três personagens aumenta esforço | Definir efeito da exclusão na progressão profissional, sem presumir transferência de níveis, e garantir interface e atividades claras. |
| Redefinição paga | Custo excessivo pode impedir experimentação competitiva; custo trivial não atua como sumidouro | Calibrar preços em moedas e avaliar redefinições iniciais gratuitas, sem presumir exceções aprovadas. |

A progressão horizontal predominante não equivale a eliminar ganhos verticais após um marco. Significa priorizar variedade de builds, equipamentos situacionais, sinergias, profissões e desafios competitivos na experiência avançada. O marco e as regras de acesso ao endgame estão em aberto.

### 9.8. Progressão idle e requisitos técnicos

- Preservar a progressão por timestamps e servidor autoritativo descrita na seção 4. Para expedições solo novas, o limite é de 12 horas por ausência. Uma consulta de estado não renova o prazo. O retorno antes do limite continua a mesma expedição.
- Eficiência de 100% significa aplicar as mesmas regras de XP, loot, consumo e derrota a atividades equivalentes online e offline, e não garantir 12 horas de recompensas quando a atividade termina antes por uma condição do jogo.
- Atividades solo podem ter prazos independentes; o trio tem um prazo comum. Arena PvP permanece independente das atividades produtivas.
- Persistir XP, nível, pontos adquiridos e alocados, progressão de profissão e versão das regras. Utilizar tipos numéricos e serialização compatíveis com crescimento prolongado; considerar bigint/NUMERIC e representação segura de inteiros além dos limites do JavaScript, conforme necessidade e contratos. Não presumir crescimento matematicamente ilimitado de armazenamento.
- Ao conceder XP suficiente para vários níveis, aplicar todos os ganhos corretamente, em lote e de forma idempotente, evitando loops desnecessários ou duplicação de pontos. Testar limites da curva, arredondamento, grandes quantidades de XP e transações concorrentes.
- Validar distribuição de pontos, rank de habilidade até 5, pré-requisitos, classe, slots e pagamento de redefinições no servidor. Pontos naturais não são livres para redistribuição (direção implícita no modelo híbrido); custo exato e regras de reconfiguração permanecem abertos.
- Alterações manuais de build que afetem atividades exigem reconciliação e encerramento prévios (D-258, seção 14E); detalhar política de encontros incompletos e reinício.
- Manter motor TypeScript independente do NestJS e do banco, com simulações de combate e de progressão em níveis muito diferentes. Testar solo/trio, composições sem tank/healer, eficácia de novas contas e efeitos econômicos.

### 9.9. Questões abertas

- Parâmetros da curva de XP, XP por encontro, XP/hora esperada e atributos iniciais; divisão automática aprovada na seção 9.6.
- Fórmulas de atributos secundários, limites e escalonamento; retorno efetivo dos atributos em níveis elevados.
- Marco de entrada no endgame, níveis mínimos de habilidades e custo de redefinição. Maximização e destino dos excedentes definidos na seção 8.6.
- Parâmetros de PvP para níveis discrepantes; arena sem normalização, divisões, Elo e poder auxiliar aprovados na seção 14.
- Regras gerais de profissões na seção 12; parâmetros de XP, produtividade e efeitos da exclusão de personagens ainda pendentes.
- Regras de XP solo/trio, elegibilidade, recuperação de defasagem e desbloqueio de mapas; interrupção antecipada, derrota, renovação e consumo de suprimentos.

**Etapas relacionadas:** motor de combate (seção 10), atributos secundários aprovados e fórmulas experimentais (seção 9.10), seleção das habilidades do MVP (seção 14D.2).

### 9.10. Atributos secundários e fundamentos matemáticos — decisões da versão 0.12.0

| Tema | Definição consolidada |
| --- | --- |
| Crescimento natural | Distribuição de cinco pontos por classe conforme seção 9.6 |
| Atributos secundários | 12, sem Precisão e Dano Crítico independentes (D-181, versão 0.13.0) |
| Vida, mana, ataque físico/mágico e cura | Crescimento linear |
| Mitigação defensiva | Retornos decrescentes com limite assintótico |
| Velocidade de ataque e evasão | Retornos decrescentes |
| Críticos | Chance base, equipamentos e habilidades; sem origem direta em atributo primário |
| Velocidade base de ataque | Definida pelo tipo de arma |
| Bloqueio | Redução parcial de dano, não anulação completa |
| Regeneração de mana | Percentual da mana máxima influenciado por Espírito |
| Custo de mana | Valor fixo mais percentual da mana máxima |
| Modificadores de equipamentos | Absolutos e percentuais |
| Poder de combate | Quatro dimensões: ofensiva, sobrevivência, sustentação e utilidade |
| Coeficientes e limites numéricos | Experimentais até simulações completas |

#### 9.10.1. Lista de atributos secundários — aprovada na versão 0.13.0

Reduzir de 14 para 12 atributos secundários: HP máximo (VIT), MP máximo (INT), ataque físico (STR), ataque mágico (INT), defesa física (VIT), defesa mágica (SPI), velocidade de ataque (AGI), evasão (AGI), poder de cura (SPI), regeneração de mana (SPI e MP máximo), chance de crítico (base, equipamentos e habilidades), chance de bloqueio (equipamentos e habilidades). Equipamentos e efeitos podem modificar atributos primários e secundários conforme regras a definir.

Retirar Precisão e Dano Crítico como atributos independentes e acumuláveis: manter chance base de acerto configurável no motor e evasão do alvo; manter multiplicador crítico global configurável. Não eliminar erros de ataque ou críticos. Habilidades especiais poderão ter exceções explícitas a avaliar. Bloqueio continua parcial com chance modificável e redução configurável. Resistências elementais continuam previstas; não precisam integrar o painel padrão de atributos secundários. Penetração e redução de recarga podem ser efeitos de habilidades, não atributos universais nesta proposta. A lista de 12 e as duas remoções estão aprovadas (D-181, complementando D-158); valores, limites e exceções específicas permanecem experimentais.

#### 9.10.2. Modelo de fórmulas experimental

As funções abaixo preservam os princípios aprovados, mas nenhum coeficiente, limite ou valor inicial ilustrativo está aprovado. Atributos primários efetivos incluem bônus aplicáveis; bases podem variar por classe. Valores em proporções (0 a 1), salvo indicação contrária.

| Grandeza | Fórmula experimental |
| --- | --- |
| HP máximo | 100 + 12 × VIT |
| MP máximo | 60 + 4 × INT |
| Ataque físico | 10 + 2 × STR |
| Ataque mágico | 10 + 2 × INT |
| Defesa física | 2 × VIT |
| Defesa mágica | 2 × SPI |
| Poder de cura | 10 + 2 × SPI |
| Mitigação por defesa D | 0,75 × D/(D+200) |
| Bônus natural de velocidade | AGI/(AGI+150) |
| Intervalo de ataque básico | Intervalo da arma/(1+bônus de velocidade) |
| Evasão natural | 0,25 × AGI/(AGI+150) |
| Acerto, na proposta simplificada | clamp(0,95 − evasão efetiva, 0,65, 0,99) |
| Crítico | Chance base 5%, máximo ilustrativo 45%; multiplicador global proposto 1,5 |
| Bloqueio físico | Chance máxima ilustrativa 40%; redução de 30% do dano restante, se bem-sucedido |
| Mana recuperada por segundo | MP máximo × (0,0025 + 0,015 × SPI/(SPI+150)) |
| Custo de habilidade | Custo fixo + MP máximo × percentual da habilidade |
| Cura bruta | Poder de cura × coeficiente + cura fixa |

A proposta anterior de dano crítico variável até 225% não é adotada como requisito; a remoção do atributo e multiplicador global ainda precisam de aprovação. O teto de 75% da defesa não é teto global de todas as reduções combinadas. Bônus de velocidade natural não afeta recargas. Aplicar limites a chances efetivas e intervalo mínimo global de ação; valores pendentes. Cura efetiva limitada à vida ausente; distinguir cura excedente. Ordem proposta dos modificadores de equipamento: somar bônus absolutos e aplicar a soma de percentuais por categoria, sem multiplicar cada peça isoladamente; definir ordem de modificadores primários/secundários, caps e arredondamento. Exemplo: três bônus de 10% na mesma categoria equivalem a 30%, não 33,1%.

Pipeline experimental de dano: verificar acerto; calcular dano base e coeficiente; aplicar modificadores ofensivos e crítico quando elegível; mitigar por defesa; aplicar resistência/vulnerabilidade elemental; aplicar bloqueio e outras reduções; absorver em barreiras; reduzir HP e emitir eventos. Dano verdadeiro ignora defesas física/mágica e resistências elementais; interação com acerto, barreiras e demais proteções deve ser especificada. Evitar dano negativo e aplicar regras determinísticas. Cura e buffs aliados não precisam de precisão na proposta. Críticos de cura/dano verdadeiro não são previstos inicialmente na proposta.

#### 9.10.3. Verificação numérica simplificada

Modelo de DPS esperado por ataque básico, não uma simulação de batalhas do motor: Guerreiro com 10 pontos iniciais por atributo, sem equipamentos, sem habilidades, arma de intervalo base 2 s, chance crítica 5% e multiplicador 1,5, acerto 95% menos evasão do alvo (limites 65–99%), sem bloqueio ou barreiras. DPS = ataque × chance de acerto × (1+0,05×0,5) × (1−mitigação do alvo)/intervalo. Tempo teórico = HP do alvo/DPS. Cálculos com precisão intermediária, arredondados para exibição.

| Nível | HP | Ataque físico | Mitigação física | Intervalo (s) | Tempo teórico contra mesma build (s) |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 436 | 102 | 16.41% | 1.80 | 9.73 |
| 50 | 1396 | 422 | 38.94% | 1.56 | 9.37 |
| 100 | 2596 | 822 | 50.65% | 1.41 | 10.40 |
| 300 | 7396 | 2422 | 64.41% | 1.20 | 12.80 |
| 500 | 12196 | 4022 | 68.23% | 1.13 | 13.88 |
| 1000 | 24196 | 8022 | 71.44% | 1.07 | 15.04 |

Todos os pontos livres em STR na tabela. No nível 100, a comparação com todos os pontos livres em VIT resulta em 24.69 s para o ofensivo derrotar o defensivo e 20.07 s na direção inversa. A VIT possui duplo benefício de HP e defesa física; o cenário não prova dominância em PvP, pois não contempla dano mágico, cura, ações discretas, sinergias ou outras classes. Os números recalculados aqui substituem estimativas ilustrativas anteriores de DPS/tempo que não explicitavam todas as hipóteses de acerto e crítico.

#### 9.10.4. Implicações, riscos e próximos testes

- VIT aumenta HP e defesa física; avaliar vida efetiva contra dano físico e mágico. Ladino não ganha VIT naturalmente; assegurar viabilidade solo sem obrigar todos os pontos livres a VIT. Clérigo precisa de opções ofensivas solo; Paladino tem distribuição híbrida que pode reduzir especialização. AGI favorece simultaneamente DPS básico e evasão; SPI combina cura, mana e defesa mágica. Validar marginalmente cada ponto, com e sem equipamentos.
- Retornos decrescentes na mitigação não normalizam o PvP nem anulam diferença absoluta de HP/ataque entre níveis. Com HP e ataque lineares, defesa com teto inferior a 100% ajuda a limitar a duração de confrontos equivalentes, mas cura, barreiras e controle podem alterar radicalmente o resultado. Empate no tempo máximo permanece aprovado.
- Equipamentos de patamares fixos perdem impacto relativo em bônus absolutos conforme nível aumenta. Modificadores percentuais ajudam a preservar relevância, mas exigem orçamento de atributos, caps e empilhamento controlado; não implicam efeitos exclusivos em lendários.
- Custo percentual de mana ajuda a evitar que aumentar MP trivialize habilidades, mas com regeneração percentual também pode reduzir o valor de INT como sustentação quando o componente fixo se torna irrelevante. Testar custo por segundo, mana disponível, recargas e desempenho de classes físicas com baixa INT; calibrar bases por classe.
- Poder de combate: ofensiva (DPS esperado), sobrevivência (vida efetiva contra perfis físico/mágico), sustentação (cura, barreiras, recursos), utilidade (controle e buffs/debuffs). Calibrar escalas e pesos a partir de simulações e catálogo de habilidades; soma de personagens apenas hipótese inicial, sem substituir Elo. Evitar dupla contagem e manipulação por equipamentos ou habilidades não usadas.
- Testes futuros: invariantes matemáticos e extremos numéricos; comparação de builds ofensivas/defensivas/híbridas e níveis distintos; todas as seis classes em solo e 20 combinações de trio (sem duplicatas), composições defensivas e matchups de controle; TTK, DPS, cura efetiva, mana, taxa de empates, vitórias, progressão e contribuição de equipamentos; validação de poder de combate contra resultados reais de simulação. Nenhum teste completo do motor foi realizado nesta etapa.

#### 9.10.5. Implementação e pendências

Centralizar funções puras em `packages/game-engine/attributes`, `combat`, `competitive` e `simulation`; versionar coeficientes e fórmulas para snapshots/replays, definir precisão e arredondamento determinísticos, validar entradas e limites, manter servidor autoritativo. A stack permanece inalterada. Não tratar modelos de fórmula como parâmetros de produção.

Em aberto: atributos iniciais por classe, bases de arma, multiplicador crítico, probabilidades e limites, interação de dano verdadeiro e efeitos, empilhamento de modificadores, pesos do poder de combate, custos e recargas, fórmula de XP, metas de duração e simulações completas. Regras estruturais das habilidades consolidadas na seção 8.6; próxima etapa: protótipo de simulação e calibração.

## 10. Motor de combate e direção visual — consolidado

### 10.1. Decisões aprovadas

A confirmação geral consolida as recomendações do motor de combate e a revisão visual posterior inspirada em Warspear Online. A perspectiva lateral está descartada. Os dois últimos itens são diretrizes visuais adotadas, não garantia de inclusão no MVP.

| Característica | Definição |
| --- | --- |
| Modelo de combate | Tempo contínuo baseado em eventos; avançar relógio virtual até a próxima ação relevante. |
| Direção visual | Pixel art 2D em perspectiva superior oblíqua e cenários tilemaps (D-051). Personagens e monstros seguem a folha de fantasia heroica aprovada em D-302. |
| Movimentação | Automática e visual, sem controle manual; não determina o resultado oficial. |
| Simulação espacial | Sem colisões físicas, distâncias espaciais ou pathfinding autoritativo inicialmente. |
| Posicionamento lógico | Três posições: frontal, intermediária e retaguarda; sem restrições de classe. |
| Tipos de dano | Físico, mágico e verdadeiro; verdadeiro ignora defesas física e mágica. |
| Subtipos mágicos | Permitidos; catálogo e resistências específicas ainda pendentes. |
| Recursos | Vida (HP) e mana (MP) para todas as classes. |
| Velocidade e recarga | Velocidade de ataques básicos independente das recargas de habilidades; agilidade não reduz diretamente todas as recargas. |
| Estratégias | Uma condição predefinida configurável por habilidade e ordem de prioridade; execução automática. |
| Efeitos de status | Positivos, negativos e controle de grupo. |
| Controle consecutivo | Resistência progressiva a efeitos de controle repetidos. |
| Persistência PvE | Vida e mana persistem entre encontros, com recuperação automática. |
| Penalidade por derrota | Tempo de recuperação, sem perda de níveis, XP, equipamentos ou moedas por derrota; sem morte permanente. |
| Comportamento após derrota | Configurável pelo jogador. |
| Consumíveis automáticos | Permitidos no PvE, com condições e recargas. |
| Consumíveis na arena | Proibidos inicialmente. |
| Formação PvP | Trio contra trio; arena independente das atividades PvE. |
| Motor compartilhado | Mesmo motor PvE e PvP, com conjuntos de regras específicos. |
| Duração de batalha | Limitada; duração e critérios ao expirar ainda pendentes. |
| Relatórios | Detalhados, para auxiliar diagnóstico de builds e estratégias. |
| Replays | Disponíveis para PvP e encontros relevantes; escopo e retenção a definir. |
| Aleatoriedade | Sementes controladas pelo servidor e simulação reproduzível com mesmas entradas, versão e semente. |
| Representação de equipamentos | Diretriz visual: equipamentos visíveis no personagem quando viável; sprites-base, armas e escudos no MVP conforme 14C/14D. |
| Animações direcionais | Diretriz visual: sprites de corpo inteiro com animações direcionais; quantidade de direções e assets pendentes. |

### 10.2. Modelo de execução e formação

- O motor autoritativo usa uma linha temporal de eventos e relógio virtual, sem depender de frames, timers de parede ou renderização. Ações relevantes incluem ataques, habilidades, efeitos periódicos, expiração de estados e recuperação. Processar apenas o período elegível da atividade; preservar eficiência online/offline de 100% e limite de 12 horas.
- PvE solo ou trio, sem duplas; PvP trio contra trio. A formação é definida antes do combate. A linha frontal é o alvo prioritário dos ataques comuns por padrão; habilidades podem possuir regras próprias de alcance lógico e ignorar essa prioridade. Não há bônus numérico fixo por posição na proposta adotada. Não restringir posições por classe.
- Avaliar disponibilidade, mana, condição e alvo elegível antes de executar uma habilidade. Quando nenhuma habilidade elegível estiver disponível, realizar ataque básico se estiver pronto. Ações ocupam uma janela de execução; tempos exatos, conjuração e interrupções serão detalhados. As ativas compartilham a mesma lista de prioridade (D-351).
- Usar condições estruturadas, não scripts dos jogadores. Uma condição por habilidade, sem AND/OR inicialmente. Presets e exemplos de condições (HP próprio/aliado, inimigo conjurando, quantidade de inimigos, somente chefes) são candidatos, não catálogo definitivo.

### 10.3. Dano, recursos e efeitos

A resolução modular deve considerar dano base, acerto, modificadores ofensivos, crítico, mitigação, proteções adicionais e dano efetivo. A ordem precisa de modificadores, arredondamento, fórmulas, limites e interações com dano verdadeiro ainda será especificada. Força continua escalando dano físico corpo a corpo e à distância; Inteligência é a referência de dano mágico. Fogo, gelo, arcano, sagrado, sombrio e natureza são exemplos de subtipos, não catálogo obrigatório.

Todas as classes usam HP e MP, com custos e bases adequados a cada uma. Ataque básico e passivas não consomem mana na direção adotada; cada ativa conserva seu custo de mana e sua recarga (D-351). A direção de atributos secundários (Vitalidade para HP, Inteligência para MP, Espírito para regeneração de mana e cura) depende das fórmulas pendentes. Não tornar Inteligência obrigatória para builds físicas apenas por necessidade de mana.

Efeitos terão dados estruturados de duração, intensidade, periodicidade, origem, regras de acúmulo, reaplicação e remoção. Barreira, regeneração, veneno, queimadura, congelamento, atordoamento, silêncio, provocação, lentidão e redução de cura são exemplos de conteúdo. Aplicar resistência progressiva a controles repetidos; categorias, parâmetros e janela de recuperação de resistência ficam em aberto.

### 10.4. Encontros, derrota e consumíveis

- No PvE, HP e MP permanecem entre encontros; habilidades, consumíveis e descanso permitem recuperação automática. Não restaurar integralmente os recursos após cada encontro por padrão.
- Após derrota, não perder diretamente níveis, XP, equipamentos ou moedas. A nova expedição solo encerra na primeira morte e pode recuperar o personagem ao começar outra (D-288). As opções para outros modos incluem recuperar e tentar novamente ou encerrar após um número configurado de derrotas consecutivas. A derrota na dungeon segue D-291.
- Em trio, personagens incapacitados permanecem fora do encontro até seu encerramento, salvo eventual habilidade de ressurreição; os sobreviventes podem continuar. Ressurreição e recuperação após vitória ainda dependem de detalhamento.
- Consumíveis PvE são automáticos, sujeitos a gatilhos, estoque e recargas. Poções, alimentos e elixires são categorias propostas. Evitar duplicação ou consumo concorrente indevido no inventário compartilhado.
- Arena usa estado de combate independente, com HP/MP iniciais completos e sem consumo de recursos ou interrupção do PvE; consumíveis proibidos inicialmente. Utilizar snapshots de builds como recomendação técnica. Empate ao atingir tempo máximo, ausência de normalização, matchmaking e recompensas consolidados na seção 14; duração exata e demais parâmetros permanecem pendentes.
- **D-286.** Na expiração de uma atividade PvE ou no encerramento exigido por uma mudança de build, o servidor processa apenas os eventos anteriores ao corte. Encontros ainda abertos são encerrados sem recompensa. HP, MP e consumos já ocorridos permanecem aplicados. Depois de liquidar a atividade, a renovação manual começa outro período de 12 horas.
- **D-287.** Parâmetros experimentais do Vertical Slice, versionados no conteúdo e revisáveis por calibração. Campos Verdes é uma localidade solo de nível mínimo 1; o nível mínimo é o único critério de acesso. Cada encontro sorteia um monstro por peso: Lobo Selvagem (nível 1, 70%) e Javali (nível 3, 30%). Antes de cada encontro: com HP zero, recuperação de 120 s até HP e MP máximos; com HP abaixo de 50% e poção reservada, consumo de uma Poção de Vida Menor (40% do HP máximo); com HP abaixo de 70% ou MP abaixo de 30%, descanso até os máximos à taxa de 2% por segundo. A recuperação é linear no tempo, de modo que um corte preserva a parte já regenerada. Depois vêm 5 s de busca e o encontro, limitado a 60 s; empate não concede recompensa. Três derrotas ou empates consecutivos encerram a atividade antes do prazo. Consumíveis são usados somente entre encontros nesta etapa. XP para passar do nível L ao L+1 = 50·L²; o nível novo vale a partir do encontro seguinte e não restaura HP ou MP. Recompensas por vitória: Lobo 10 XP, 1–3 de ouro, pele 25%, poção 3%; Javali 16 XP, 2–5 de ouro, presa 20%, poção 6%, botas de treino 0,5% (+20 HP máximo e +4 de defesa física, nível 2).
- **D-288.** Nas novas expedições solo, uma conexão autenticada mantém a conta presente, inclusive com aba minimizada. A ausência começa quando a última conexão encerra ou expira. O retorno antes de 12 horas continua a mesma expedição. Ao atingir 12 horas offline, aplica-se o corte de D-286 e a próxima expedição exige novo início manual. A primeira morte encerra a expedição. Empate com sobrevivência permite continuar. Se a expedição começou com poções reservadas, ela encerra quando precisar usar outra e a reserva estiver vazia. É possível começar sem poções. Drops vão ao inventário, e iniciar outra expedição com HP zero aplica a recuperação de D-287. A mudança se aplica ao novo executor. Expedições anteriores preservam seu executor e prazo.
- **D-338.** Nas novas expedições solo, após a busca inicial, o próximo encontro começa assim que o anterior termina com o personagem vivo. O personagem carrega o HP, o MP e as recargas do ataque básico, das habilidades e das passivas que têm recarga. As poções reservadas são usadas entre encontros conforme D-288. A primeira morte encerra a expedição e preserva os ganhos já obtidos. Ao iniciar outra manualmente com HP zero, o personagem começa com HP e MP máximos. Esta regra substitui o descanso entre encontros e a espera da recuperação da expedição solo. Atividades anteriores continuam com o executor gravado.
- **D-339.** O jogador configura o limiar de vida ao preparar novas expedições solo e dungeons. Com poções reservadas, um personagem vivo e ferido no limiar ou abaixo dele recebe a cura automaticamente no início do encontro ou logo após sofrer dano, antes do próximo golpe do mesmo instante. A poção não ocupa uma janela de ação. Na dungeon, o limiar e a reserva valem para os três integrantes. Esta regra atualiza o momento do consumo em D-338 e D-300. Os executores anteriores preservam sua regra de consumo.
- **D-342 (17/12/2026).** Expedições solo curtas são aceitas. Sob D-338, a expedição solo termina na primeira morte ou quando precisa de uma poção e a reserva está vazia, e pode durar poucos minutos. Não há meta de duração mínima nem de permanência offline para ela: as 12 horas por ausência de D-288 são um teto, não uma expectativa. O progresso de ausências longas fica com a dungeon e as profissões. D-338 e o reinício manual não mudam. As simulações medem a expedição solo por expedição e por hora de jogo ativo, com reinício.
- **D-346 (31/12/2026).** O combate PvE passa a ocorrer em um mapa, com inimigos que surgem em ondas e podem se acumular. O motor controla quando cada inimigo surge, chega e ocupa uma vaga de ataque. O percurso no mapa é só visual: D-052 e D-053 continuam valendo, sem distância, colisão ou rota no resultado. A câmera acompanha o herói e tem zoom. A mudança começa pela expedição solo e chega depois à dungeon; a arena não muda. Atividades existentes terminam no executor de origem. Quantidades, intervalos e limites são experimentais e estão em [Combate em ondas no mapa](combate-em-ondas.md).
- **D-347 (31/12/2026).** Os intervalos de armas propostos na M4.07.e valem no PvE e na arena, arredondados a 50 ms, em nova versão de conteúdo. Arenas e atividades existentes mantêm a versão de origem.
- **D-348 (31/12/2026).** A primeira vez que a conta recruta cada classe concede 5 Poções de vida menor junto com a arma inicial. Recriar a classe não concede de novo. O início de uma expedição sem configuração lembrada sugere reservar as poções disponíveis, até 5; o jogador pode mudar.
- **D-349 (31/12/2026).** Cada etapa da dungeon passa a ser uma sala em ondas no mapa, com o trio junto; o chefe é a última sala. A recompensa continua por sala vencida, sem XP (D-290), e a meta continua a de D-292. Uma run em andamento termina no executor de origem.
- **D-350 (31/12/2026).** Na expedição solo em ondas, o jogador escolhe o ritmo: Cauteloso, Normal (padrão) ou Agressivo. O ritmo vale até o fim da expedição. O Agressivo só abre alguns níveis acima do mínimo da localidade, para não ser oferecido a quem não sobrevive a ele. A recompensa por abate é recalibrada para que o Normal renda por hora o mesmo que o formato anterior. Quantidades, níveis e multiplicadores são experimentais. O chefe solo continua um combate único, sem ondas nem ritmo.

### 10.5. Direção visual e responsabilidades técnicas

**D-302.** Personagens e monstros adotam a fantasia medieval heroica da [folha de sprites aprovada](arte/direcao-dos-sprites.md), com proporções adultas, materiais legíveis e silhuetas fortes. World of Warcraft é referência de tom. A perspectiva superior oblíqua e os cenários em pixel art seguem D-051.

Warspear Online é referência estética, não autorização para copiar seus sprites, mapas, marca ou mecânicas. Criar ou licenciar assets próprios. Utilizar cenários pixel art em perspectiva superior oblíqua, sprites animados, barras de recursos, efeitos mágicos, projéteis e indicações de dano/cura. Equipamentos visíveis e animações direcionais são diretrizes, com quantidade de variações e prioridade no MVP ainda abertas.

O Phaser apresenta deslocamentos, ataques e animações no cenário; o motor TypeScript determina ações, alvos e resultados. A distância desenhada não é um atributo autoritativo e não modifica a elegibilidade de uma ação; alinhar animações aos alvos e tempos reais do motor para evitar feedback enganoso. Tiled, Aseprite, tilemaps, atlas de texturas e camadas de sprites são ferramentas e técnicas recomendadas, mantendo a stack da seção 2. Não implementar pathfinding ou física no motor de combate inicial.

### 10.6. Relatórios, simulação e persistência

- Relatórios detalhados devem permitir analisar dano causado/recebido, cura efetiva, mitigação, interrupções, consumo e cronologia; métricas e granularidade definitivas pendentes.
- Replays de PvP e encontros relevantes reproduzem eventos confirmados no Phaser, sem recalcular o resultado no cliente. Definir encontros elegíveis e retenção; agregar o resultado do farming offline em vez de armazenar todos os eventos indefinidamente.
- Manter o pacote `packages/game-engine` independente do NestJS, PostgreSQL e Phaser. Separar timeline, seleção de alvos, dano, cura, habilidades, efeitos, recursos, condições, formação, aleatoriedade e relatórios.
- Recomendações de implementação: fila de eventos ordenada por tempo virtual, critério estável de desempate, precisão e arredondamento explícitos, PRNG versionado, snapshots das entradas e versão das regras. A mesma entrada, regras e semente devem gerar a mesma saída. Não expor sementes privadas no cliente.
- Processar simulações em lote ou em workers quando necessário, com orçamento de eventos/tempo computacional, checkpoints e testes de equivalência online/offline. Evitar conceder resultados duplicados em reprocessamentos; definir ordem de consumo de recursos compartilhados entre atividades independentes e preservar causalidade entre encontros.

### 10.7. Riscos e questões abertas

| Risco | Direção de mitigação proposta |
| --- | --- |
| Posicionamento visual diverge do lógico | Mostrar formação e regras de alvo claramente; sincronizar animações com eventos confirmados. |
| Níveis ilimitados tornam dano/defesa ou agilidade dominantes | Simulações em múltiplas faixas de nível, limites e fórmulas adequadas; preservar a arena sem normalização conforme seção 14 e avaliar fórmulas gerais. |
| Controle permanente e equipes de desgaste | Resistência progressiva, limites de duração e critério de resolução ao expirar; valores pendentes. |
| Classes físicas dependem excessivamente de Inteligência | Bases e custos de mana por classe; testar eficiência solo e em trio. |
| Condições de ativação complexas ou opacas | Presets, validação de condições e diagnóstico de ações; manter uma condição inicialmente. |
| Simular 12 horas gera alto custo de CPU | Eventos discretos, processamento em lote, checkpoints, workers quando necessário e limites técnicos seguros. |
| Consumo concorrente do inventário compartilhado | Transações idempotentes, regras de alocação e ordem determinística. |
| Escopo artístico excessivo | Atlas, reutilização de sprites e mapas; priorizar animações e equipamentos visíveis conforme MVP. |

**Em aberto:** atributos secundários e fórmulas, coeficientes e limites de dano/defesa/velocidade, tempos de ataque/recarga/conjuração, prioridade de eventos simultâneos, catálogo de habilidades e efeitos, regras exatas de seleção de alvos, recuperação e consumíveis, duração máxima e derrota simultânea, parâmetros PvP (empate por tempo máximo aprovado na seção 14), retenção de replays e escopo artístico. As propostas numéricas exemplificadas na discussão não são valores oficiais.

**Etapa seguinte:** equipamentos, itens, raridades e loot (consolidados na seção 11); detalhar atributos secundários, fórmulas e catálogo de habilidades em conjunto com os testes do motor.

## 11. Equipamentos, itens, raridades e loot — consolidado

### 11.1. Decisões aprovadas

| Característica | Definição |
| --- | --- |
| Slots de equipamentos | Oito slots por personagem. |
| Restrições de equipamentos | Por classe e nível. |
| Raridades | Cinco: Comum, Incomum, Raro, Épico e Lendário. |
| Atributos dos equipamentos | Atributos básicos fixos e modificadores aleatórios. |
| Equipamentos lendários | Somente atributos superiores; sem efeitos exclusivos de raridade que alterem mecânicas. |
| Aprimoramento máximo | +10. |
| Sucesso de aprimoramento | Probabilístico, sem perda de nível de aprimoramento. |
| Gemas | Introduzir futuramente; fora do escopo inicial. |
| Encantamentos | Introduzir futuramente; fora do escopo inicial. |
| Conjuntos de equipamentos | Conjuntos de duas a quatro peças. |
| Tabelas de loot | Específicas por monstro e atividade. |
| Proteção contra azar | Fragmentos para determinados chefes e dungeons. |
| Escalonamento de equipamentos | Patamares de poder e requisitos de nível fixos; sem escalonamento dinâmico pelo nível do personagem. |
| Comercialização de equipamentos | Livre comercialização, inclusive após equipar; não há vinculação automática à conta por equipar. |
| Durabilidade | Sem desgaste de equipamentos. |
| Reciclagem | Permitida, inclusive com regras automáticas. |
| Equipamentos via crafting | Competitivos, inclusive lendários específicos. |
| Recompensas PvP | Predominantemente cosméticas e de reconhecimento. |

As decisões desta seção substituem as propostas anteriores de efeitos exclusivos para lendários, aprimoramento garantido, gemas desde o início e vinculação ao equipar. A ausência de perda de nível no aprimoramento é requisito; destruição do item, custos por tentativa e demais consequências de falha não foram explicitamente definidos. Recomenda-se preservar também o item em caso de falha, sujeito à confirmação.

### 11.2. Slots, tipos e requisitos — detalhamento proposto

O limite de oito slots por personagem permite até 24 slots ocupados por conta, não necessariamente 24 itens físicos (por exemplo, armas de duas mãos). A lista sugerida é: arma principal, mão secundária, capacete, peitoral, calças, botas, colar e anel. Armas de duas mãos ocuparem ambos os slots, joias universais e a matriz de proficiências abaixo são propostas de detalhamento, não decisões adicionais.

| Classe | Armas e itens de mão sugeridos | Armadura sugerida |
| --- | --- | --- |
| Guerreiro | Espadas, machados, maças, escudos | Pesada |
| Arqueiro | Arcos e bestas | Leve |
| Mago | Cajados, varinhas e grimórios | Tecido |
| Ladino | Adagas e espadas curtas | Leve |
| Clérigo | Cajados, maças e grimórios | Tecido |
| Paladino | Espadas, maças e escudos | Pesada |

Diferenciar famílias de armas por dano, velocidade e outras propriedades coerentes com o motor de combate. A compatibilidade de cada arma, armadura e habilidade e as exigências de nível ainda precisam ser definidas. D-295 elimina as armas de duas mãos e D-296 define a compatibilidade com habilidades por família.

**D-294.** Cada personagem começa com a arma inicial da sua classe como instância real do inventário compartilhado, equipada na mão principal no momento da criação. Personagens existentes sem arma recebem a mesma concessão. A arma segue as regras gerais de equipamento: pode ser desequipada, transferida a outro personagem elegível ou comercializada quando houver mercado. Sem arma equipada, o ataque básico usa o perfil da arma inicial da classe. Os itens e os atributos do patamar inicial são experimentais.

**D-295.** Não há armas de duas mãos. Toda arma ocupa só a mão principal, e cada família tem a sua mão secundária: escudo para espadas, machados e maças do Guerreiro e do Paladino, aljava para o arco e livro de encantamentos para o cajado, também usado pelo Clérigo. D-298 define a mão secundária do Ladino.

**D-296.** As restrições de arma das habilidades usam famílias de armas (espada, machado, maça, adaga, arco e cajado), não armas específicas. Uma arma nova da família atende às habilidades existentes sem editar o catálogo de habilidades.

**D-297.** A raridade pertence à instância do equipamento, não à definição do catálogo. D-299 define o sorteio experimental por fonte; concessões sem sorteio, como a arma inicial, são Comuns. A interface identifica a raridade pelo nome, além da cor.

**D-298.** A mão secundária do Ladino é a bolsa de venenos, um item só de atributos, sem ataque adicional. Completa D-295.

**D-299.** A raridade é sorteada no servidor no momento do drop, com pesos por fonte. Ela amplia os atributos base da instância em 15% por nível acima de Comum. Parâmetros experimentais iniciais:

| Fonte | Comum | Incomum | Raro | Épico | Lendário |
| --- | ---: | ---: | ---: | ---: | ---: |
| Expedição | 85% | 13% | 2% | 0% | 0% |
| Etapas da dungeon | 75% | 20% | 5% | 0% | 0% |
| Chefe da dungeon | 60% | 28% | 10% | 2% | 0% |

Os modificadores aleatórios por instância continuam pendentes, assim como os itens Lendários, o sorteio no crafting e os intervalos por raridade.

**D-311.** Mago e Clérigo compartilham os equipamentos: todo item que uma das duas classes pode equipar também serve à outra, em qualquer versão do catálogo, inclusive armas, mãos secundárias, armaduras e itens criados para uma só delas. A regra vale na elegibilidade e não muda as restrições de arma das habilidades (D-296): um Mago com maça não usa habilidades que exigem cajado. As demais classes seguem as restrições de cada item.

**D-312.** Drops de equipamento não são filtrados pelas classes da conta nem do grupo. Itens de classes ausentes são recompensas válidas, destinadas a outros personagens, ao comércio ou à reciclagem quando houver.

### 11.3. Raridades, atributos e progressão horizontal

- Atributos básicos pertencem à definição do equipamento; cada instância pode ter modificadores sorteados, com grupos de atributos elegíveis e intervalos definidos por item, tipo, raridade e patamar. Quantidade de modificadores e intervalos por raridade pendentes.
- Lendários se diferenciam por atributos superiores, não por efeitos exclusivos que alterem mecânicas (exemplos anteriores de renascimento, propagação de congelamento/veneno etc. não foram aprovados). Conjuntos seguem como sistema independente; seus bônus específicos, inclusive a possibilidade de efeitos mecânicos, permanecem abertos.
- Avaliar limites e pesos dos modificadores para que itens de uma mesma raridade ofereçam escolhas entre dano, resistência, sustentação e velocidade. Raridade não deve substituir a análise da adequação à build; preservar opções situacionais entre equipamentos e conjuntos.
- Equipamentos têm patamares de poder e requisitos fixos, sem gerar poder com base no nível atual do personagem. Com níveis de combate ilimitados, medir o peso relativo dos equipamentos e atributos naturais em níveis altos. Não presumir que patamares novos serão necessariamente superiores a todos os antigos.
- Gemas e encantamentos são adiados; não são necessários no MVP. Evitar construir toda a infraestrutura desses sistemas antecipadamente.

### 11.4. Aprimoramento probabilístico

Aprimoramentos avançam até +10 e falhas não reduzem o nível alcançado. Sugere-se que falhas consumam moedas e materiais, sem destruir o item, com probabilidades explícitas antes de cada tentativa. A tabela de chances, custos, atributos afetados, eventual garantia após falhas e tratamento de itens já aprimorados no comércio ainda não estão aprovados.

Com probabilidade constante p em cada tentativa independente de uma etapa e sem proteção contra azar, o número esperado de tentativas para sucesso é 1/p; o custo esperado é custo por tentativa dividido por p. Exemplo ilustrativo, não balanceado: uma etapa com chance de 10% custa, em média, dez tentativas; após dez tentativas a chance de pelo menos um sucesso é aproximadamente 65,1%. Não confundir média com garantia. Avaliar custo esperado e dispersão, efeito sobre novos jogadores e comparação com aquisição de itens já aprimorados no mercado.

**Decisões da M4.02 em 03/12/2026.** Os números citados são experimentais e serão calibrados na M4.07.

- **D-313.** Cada tentativa de aprimoramento mira o nível seguinte e consome ouro e Pó de aprimoramento. A falha consome os insumos, mas preserva o item e o nível. A chance é fixa por nível-alvo, sem proteção contra azar, e chance e custo aparecem antes de cada tentativa. Tabela inicial, de +1 a +10: 100%, 85%, 70%, 55%, 45%, 35%, 25%, 18%, 12% e 8%.
- **D-314.** Cada nível soma 4% aos modificadores base da definição, junto com o bônus de raridade e com o mesmo arredondamento do catálogo (+40% em +10). As armas iniciais ganham ataque base para que o aprimoramento tenha efeito.
- **D-315.** O Pó de aprimoramento só vem da reciclagem; não é vendido por NPC nem dropa. Reciclar destrói a instância e devolve pó conforme a raridade e o patamar do item, mais 50% do pó gasto nas tentativas bem-sucedidas. A reciclagem não devolve ouro.
- **D-316.** A reciclagem é manual, de um ou vários itens, ou por regras salvas pela conta. As regras são aplicadas só quando o jogador as executa, com prévia e confirmação; nada é reciclado sozinho. Itens equipados nunca são reciclados, e os aprimorados ficam de fora das regras por padrão.
- **D-317.** A Capital tem três NPCs. O Ferreiro aprimora e recicla. O Mercador compra materiais e equipamentos por preço conservador e vende consumíveis e materiais básicos, mas nunca o pó. O Vendedor de receitas vende receitas exclusivas de NPC à conta; fabricar continua exigindo o nível do fabricante. Preços sem ciclo de lucro entre comprar do NPC, fabricar e revender.
- **D-318.** Uma migração explícita leva todas as armas iniciais existentes para a versão do catálogo com ataque base.
- **D-319.** Aprimorar item equipado é mudança de equipamento: encerra a expedição ou a dungeon do personagem, como equipar, e não encerra coleta nem crafting. Reciclar ou vender ao NPC exige o item desequipado.

**D-340 (07/12/2026).** O Mercador da Capital não vende itens ou consumíveis. Ele só compra materiais elegíveis e equipamentos livres da conta, pagando em ouro. A oferta de materiais vem das atividades dos jogadores, como expedições, dungeons e coletas, não de estoque do NPC. O Ferreiro, o Vendedor de receitas e o Mercado entre jogadores não mudam. Esta decisão substitui a parte de D-317 que permitia ao Mercador vender.

### 11.5. Loot, crafting e proteção contra azar

- Cada monstro, chefe ou atividade deve possuir tabela de loot própria. Quantidades e chances serão calibradas por personagem-hora e conta-hora, considerando até três atividades solo ou um trio, derrotas, custos de consumíveis e limite de 12 horas.
- Fragmentos para chefes e dungeons selecionados dão uma rota de progresso acumulável em direção a recompensas, além da obtenção direta por sorte quando aplicável. Definir quantidades, receitas, elegibilidade, comercialização e eventual vínculo de fragmentos. A aprovação da livre comercialização de equipamentos não define automaticamente as regras de fragmentos e cosméticos.
- Equipamentos via crafting devem ser relevantes competitivamente; incluir lendários específicos fabricáveis. Diferenciar fontes de obtenção e calibrar custo de produção frente ao preço de itens usados. Regras gerais de receitas e profissões na seção 12; catálogo e custos ainda pendentes.
- Recompensas PvP predominantemente cosméticas e de reconhecimento (ex.: títulos e classificações), sem presumir exclusividade absoluta nem atribuir equipamentos de combate obrigatórios aos vencedores. Regras gerais de recompensas competitivas consolidadas na seção 14; catálogo e elegibilidade pendentes.

### 11.6. Economia e ciclo de vida dos itens

A livre comercialização após equipar, combinada à ausência de desgaste, permite revenda e recuperação de investimento. Também mantém o estoque de itens potencialmente circulando por tempo indeterminado. Um item +10 negociado repetidamente pode substituir várias produções ou aprimoramentos futuros. Aprimorar consome recursos apenas se houver demanda por novas tentativas; não retira automaticamente o equipamento do mercado. Taxas de comércio retiram moedas, não equipamentos. Reciclagem é um sumidouro de itens se destruir a instância de forma definitiva; a devolução de materiais deve ser parcial e calibrada.

Direções econômicas (ver seção 12 para decisões e propostas atualizadas), sem criar desgaste, vinculação ou perda de aprimoramento: reciclagem voluntária com materiais úteis; receitas que consumam equipamentos antigos ou duplicatas quando adequado; taxas de mercado calibradas; consumo recorrente de materiais via consumíveis e crafting; oferta de loot controlada por atividade e monitoramento de estoque, preços, volume, criação/destruição de itens e moedas. Testar se a reciclagem compete com a revenda sem criar um piso de preço artificial excessivo. Evitar ciclos de fabricar/reciclar com retorno líquido positivo de recursos e evitar compras e vendas simuladas entre contas para manipulação de preços.

Como a economia é compartilhada pela conta, um item pode ser movido entre personagens elegíveis, mas nunca equipado simultaneamente por dois personagens. A livre comercialização não implica vender um item enquanto ainda equipado ou reservado por atividade; recomenda-se desequipar e liquidar o estado pendente antes da transferência, ou utilizar uma reserva explícita e snapshot seguro. O modelo de mercado está definido na seção 12; detalhes transacionais permanecem em aberto.

### 11.7. Inventário e requisitos técnicos — proposta

Separar definições de itens (catálogo versionado) de instâncias de equipamentos (ID, proprietário, modificadores sorteados, nível de aprimoramento e estado). Recursos e consumíveis equivalentes podem ser acumuláveis. Reservar extensão futura para gemas/encantamentos sem implementar sistemas adiados. Entidades candidatas: `item_definitions`, `item_instances`, `item_modifiers`, `item_instance_modifiers`, `equipment_slots`, `character_equipment`, `equipment_sets`, `equipment_set_bonuses`, `loot_tables`, `loot_table_entries`, `upgrade_rules`, `upgrade_attempts`, `recycling_rules` e `account_inventory`.

- Sorteios de loot e aprimoramento autoritativos no backend, com PRNG e regras versionadas, idempotência e auditoria. Uma tentativa não pode ser repetida gratuitamente por retry ou concorrência de requisições.
- Transações atômicas para consumo de materiais, aprimoramento, reciclagem, equipar/desequipar e comercialização; impedir duplicação, gasto duplo e transferência concorrente.
- Definir regras para alterações de builds durante atividades idle, snapshots PvP e histórico. Ao vender ou reciclar um item, não permitir que novas ações PvE/PvP usem indefinidamente seus bônus por meio de snapshots desatualizados; preservar resultados históricos legítimos.
- Reciclagem automática deve validar regras do jogador, distinguir raridade e outros critérios e proteger itens equipados, reservados, favoritos e recompensas especiais por padrão. Prever resumo de itens reciclados e confirmação ao configurar regras destrutivas. Detalhes de UI e salvaguardas pendentes.
- A simulação offline deverá permitir reprocessamento determinístico sem gerar itens novamente; evitar crescimento ilimitado de registros individuais de loot e medir o custo de processamento de inventários extensos.

### 11.8. Avaliação de coerência e questões abertas

Avaliação qualitativa: 8,5/10; não validada por testes ou simulações.

| Risco | Mitigação proposta |
| --- | --- |
| Acúmulo de equipamentos usados e saturação do mercado | Reciclagem e consumo voluntário de equipamentos, calibrar drops e monitorar estoque e demanda. |
| Equipamentos +10 circulam e reduzem a demanda por novas tentativas | Monitorar mercado de aprimorados, calibrar oferta de materiais e custos de fabricação; não presumir que aprimoramento sozinho resolve saturação. |
| Azar excessivo no aprimoramento | Mostrar chances, avaliar custos e dispersão, considerar proteção contra azar específica de aprimoramento se necessário. |
| Lendários tornam outras raridades irrelevantes | Valorizar combinações de modificadores, patamares e sets; medir custo-benefício e utilidade situacional. |
| Níveis ilimitados diluem relevância dos equipamentos | Testar relação entre atributos naturais, atributos de itens e efeitos de conjuntos em várias faixas de nível. |
| Mercado reduz demanda por crafting | Diferenciar fontes, receitas e atributos, prever consumo de itens e materiais. |
| Reciclagem automática destrói itens valiosos | Proteções, prévia e histórico; validar critérios também no servidor. |
| Transferências e snapshots criam uso duplicado | Propriedade exclusiva, reservas, checkpoints e transações idempotentes. |

**Em aberto:** lista definitiva dos oito slots, restrições por classe e arma, regras de duas mãos, bases e faixas de modificadores, bônus dos conjuntos, patamares, chances de drop e upgrade, consequências de falhas além da ausência de perda de nível, custos, proteção contra azar no aprimoramento, retorno da reciclagem, capacidade do inventário, receitas, fragmentos, regras de comércio, mecanismos econômicos e balanceamento. Não foram fixados valores numéricos ilustrativos como parâmetros oficiais.

**Etapa relacionada:** profissões, coleta, crafting e economia consolidados na seção 12; parâmetros econômicos e catálogo ainda pendentes.

## 12. Profissões, coleta, crafting e economia — consolidado

### 12.1. Decisões aprovadas

| Característica | Definição |
| --- | --- |
| Profissões iniciais | Oito: Mineração, Lenhador, Herbologia, Ferraria, Marcenaria, Costura, Joalheria e Alquimia. |
| Limite de profissões por personagem | Todas as oito profissões disponíveis; uma atividade produtiva por personagem simultaneamente. |
| Nível máximo profissional | Sem limite máximo de design. |
| Curva de experiência profissional | Polinomial crescente; parâmetros pendentes. |
| Crafting | Atividade idle que ocupa o personagem, não paralela ao combate do mesmo personagem. |
| Fila de fabricação | Permitida, respeitando o limite de 12 horas de atividade ininterrupta. |
| Raridade dos equipamentos fabricados | Definida pela receita, com modificadores aleatórios. |
| Chance de sucesso do crafting | 100%; não altera a regra probabilística de aprimoramento de equipamentos. |
| Aquisição de receitas | Níveis profissionais, NPCs, loot e mercado. |
| Receitas aprendidas | Compartilhadas pela conta; requisitos profissionais permanecem individuais. |
| Ferramentas profissionais | Não implementar; não é uma funcionalidade apenas adiada. |
| Moeda econômica | Uma moeda universal: Ouro. |
| Mercado de equipamentos | Anúncios com preço fixo. |
| Mercado de materiais | Preço fixo inicialmente; ordens de compra e venda futuramente. |
| Taxa de mercado | Sim, ajustável conforme balanceamento; percentual a definir. |
| Negociação direta entre jogadores | Não inicialmente. |
| Comércio com NPCs | Sim, complementar ao mercado entre jogadores. |
| Equipamentos como ingredientes de crafting | Sim, em receitas específicas. |
| Monitoramento econômico | Introduzir posteriormente; dashboard e indicadores não são requisitos iniciais. |

Essas 19 decisões complementam D-014, D-020, D-024, D-032, D-046, D-048, D-049 e D-075 a D-092. A progressão de combate e profissional é individual; inventário, ouro e receitas aprendidas são da conta. Todos os personagens podem desenvolver todas as profissões, sem restrições por classe. A conta possui até três personagens e, portanto, até 24 progressões profissionais, mas apenas três personagens podem produzir simultaneamente. Não se introduzem ferramentas profissionais, durabilidade, vinculação ao equipar, gemas ou encantamentos iniciais por esta etapa.

### 12.2. Catálogo e cadeias produtivas

A divisão abaixo expressa a direção de design; produtos específicos, níveis, quantidades e taxas ainda não estão aprovados.

| Categoria | Profissão | Função proposta |
| --- | --- | --- |
| Coleta | Mineração | Minérios, pedras e cristais |
| Coleta | Lenhador | Madeiras e recursos florestais |
| Coleta | Herbologia | Ervas, plantas e ingredientes alquímicos |
| Produção | Ferraria | Armas metálicas, escudos e armaduras pesadas |
| Produção | Marcenaria | Arcos, bestas, cajados e componentes de madeira |
| Produção | Costura | Armaduras leves, tecidos e couro |
| Produção | Joalheria | Anéis, colares e talismãs; gemas não entram no escopo inicial |
| Produção | Alquimia | Poções e outros consumíveis |

Direção proposta: integrar materiais de coleta, drops de combate e insumos de outras profissões. Manter cadeias curtas (matéria-prima, refinamento, produto final), sem exigir dependências circulares. Definir origem de couro, fibras, tecidos e demais insumos da Costura, pois não há profissão inicial exclusiva de coleta têxtil ou de couro. Não presumir que pesca, culinária ou outras profissões estejam aprovadas. Sem ferramentas profissionais, o acesso e a produtividade podem depender do nível, região e recurso, com coeficientes a definir. Como níveis profissionais são ilimitados, avaliar retornos decrescentes ou limites efetivos de eficiência para evitar produção descontrolada. A curva polinomial de XP não basta para controlar a produção; avaliar XP por hora e rendimento por personagem-hora.

### 12.3. Produção idle, receitas e qualidade

- Cada fabricação ocupa o personagem durante o processamento; os outros podem realizar suas próprias atividades. A fila respeita 12 horas e eficiência offline de 100%, sem vantagem por manter o navegador aberto. Regras de corte, cancelamento, renovação e reembolso de lotes incompletos ainda pendentes.
- A receita determina a raridade do produto e o crafting tem sucesso garantido se cumpridos seus requisitos. Modificadores sorteados pelo servidor são aleatórios conforme o catálogo de itens; aprimoramento posterior continua probabilístico até +10, sem perda de nível.
- Receitas podem ser adquiridas via nível profissional, NPC, loot ou mercado. O conhecimento aprendido é compartilhado pela conta, mas cada fabricante precisa cumprir seus próprios requisitos. Ao excluir um personagem, receitas aprendidas continuam na conta; não presumir transferência de experiência profissional ao novo personagem.
- Proposta operacional: reservar ingredientes e ouro antes da produção, consumir conforme etapas concluídas, liquidar atividades antes de alterações e impedir dupla utilização ou venda de recursos reservados. Definir se a reserva cobre toda a fila ou apenas o próximo lote, assim como devoluções e tratamento de receitas ainda não aprendidas.
- Equipamentos específicos podem integrar receitas avançadas. A instância ingrediente deverá ser consumida de forma definitiva se a fabricação for concluída; requisitos de raridade, nível, aprimoramento e aproveitamento de atributos permanecem abertos. Recomenda-se confirmação explícita para itens valiosos e proteção contra consumo acidental.

### 12.4. Mercado e moeda

O Ouro é a única moeda econômica universal aprovada. Fragmentos e insumos são itens, não novas moedas. A economia é híbrida: NPCs complementam o mercado, sem substituir o comércio entre jogadores. Anúncios de preço fixo são o modelo inicial para equipamentos e materiais; ordens de compra e venda de materiais são uma expansão futura. Não há negociação direta inicialmente. Equipamentos permanecem comercializáveis após equipar, mas não podem ser transferidos enquanto o mesmo ativo estiver em uso ou reservado sem liquidação segura da atividade. O fluxo de snapshots defensivos deve evitar reutilizar benefícios de itens alienados em novas batalhas.

A taxa de mercado é obrigatória como mecanismo de design e ajustável; 5% foi apenas uma referência de discussão, não um parâmetro aprovado. Regras propostas: reserva de itens anunciados, transação atômica de compra e venda, cobrança transparente da taxa, expiração/cancelamento de anúncios e devolução segura de estoque. Quantidades parciais para materiais, precisão de preços, limites de anúncios e regras de NPCs seguem em aberto. Futuras ordens de compra precisarão reservar o ouro correspondente; não implementar o motor de matching no MVP apenas por antecipação.

### 12.5. Sustentabilidade e riscos

Avaliação qualitativa de coerência: **8,5/10**, sem testes ou simulação econômica.

| Risco | Implicação | Mitigação proposta |
| --- | --- | --- |
| Profissões ilimitadas | Veteranos podem dominar toda a cadeia e produzir volumes elevados | Custo de oportunidade dos três slots, rendimentos moderados e retornos decrescentes; calibrar tempo, não impor novas restrições de classe |
| Equipamentos revendáveis e sem desgaste | Saturação, principalmente de itens +10 | Reciclagem e receitas que consomem equipamentos; calibrar oferta por faixa e demanda |
| Receita consome um equipamento e gera outro | Transformação 1:1 não diminui necessariamente o estoque total | Avaliar consumo de múltiplos itens, subprodutos úteis e impacto por patamar; manter escolha econômica voluntária |
| Crafting garantido | Oferta previsível, mas repetição para obter modificadores ideais pode inflar estoque | Insumos e tempo proporcionais, reciclagem e calibragem de distribuição dos modificadores |
| Compra de itens por NPC | Pode gerar ouro indefinidamente e criar piso de preço | Preços de compra e venda conservadores; testar arbitragem e fontes monetárias |
| Monitoramento adiado | Problemas de inflação e duplicação podem ser percebidos tarde | Adiar dashboards, não a integridade transacional; recomendar histórico mínimo auditável desde a primeira operação |
| Exclusão de personagem | Perda potencial de níveis profissionais | Receitas compartilhadas reduzem perda de conhecimento; definir fluxo seguro e tratamento de filas e ativos |

Separar os fluxos de ouro (emissão por recompensas/NPCs e retirada por taxas, redefinição, crafting e aprimoramento) dos fluxos de itens (criação por coleta, loot e crafting; consumo por receitas, consumíveis e reciclagem). Transferências entre jogadores não criam nem destroem ouro, salvo taxas efetivamente retiradas. A livre comercialização não equivale a consumo de itens. Não presumir que uma receita de conversão 1:1 reduza estoque total; ela pode, contudo, criar demanda por patamares inferiores.

O monitoramento econômico analítico foi explicitamente adiado. Recomenda-se, sem transformar isso em aprovação de dashboard, manter registros transacionais auditáveis desde o início para permitir reconstrução de movimentações e análises futuras. A definição do momento de adoção dos indicadores (emissão líquida, estoques, preços, liquidez, produção e consumo) permanece aberta.

### 12.6. Implicações técnicas — propostas de implementação

Manter NestJS, TypeScript, PostgreSQL e monólito modular. PostgreSQL é a fonte de verdade para saldo, estoque, propriedade e reservas; Redis pode auxiliar cache e filas, não substituir consistência transacional. O motor de jogo calcula progressão e resultados; serviços de aplicação persistem mudanças atômicas. Sugestão de entidades conceituais, sem schema aprovado:

| Entidade | Responsabilidade |
| --- | --- |
| `professions`, `character_professions` | Catálogo, nível e XP individual |
| `gathering_nodes` | Recursos e requisitos por região |
| `recipes`, `recipe_ingredients`, `account_recipes` | Catálogo, insumos e conhecimento compartilhado |
| `crafting_jobs`, `inventory_reservations` | Fila, tempo, reservas e checkpoints |
| `market_listings`, `market_transactions` | Anúncios a preço fixo e operações efetivadas |
| `wallet_transactions`, `inventory_movements` | Histórico auditável de movimentos, conforme desenho de persistência |
| `market_orders` | Expansão futura para ordens de materiais |
| `economic_metrics` | Expansão futura para monitoramento analítico |

Recomendar ledger econômico append-only, idempotência, locks ou controle de concorrência equivalente, integridade de propriedade, versionamento de receitas, sorteios autoritativos e testes de invariantes (sem saldo negativo, duplicação de itens ou consumo duplo). A auditoria básica é uma recomendação de integridade, não uma antecipação do sistema de monitoramento adiado.

### 12.6A. Decisões da M4.01

- **D-305.** A fila de crafting é fixa: o jogador define no início a lista ordenada de receitas e quantidades, com duração total de até 12 horas. Insumos e ouro de toda a fila são reservados no início. Para alterar a fila, é preciso cancelar a atividade e iniciar outra.
- **D-306.** Os insumos e o ouro de uma unidade só são consumidos quando ela é concluída. No cancelamento ou na expiração, a unidade em andamento não gera produto e seus insumos voltam ao inventário, junto com os das unidades não iniciadas. Não há produto parcial.
- **D-307.** Na M4.01, a conta conhece as receitas iniciais e aprende as demais quando qualquer personagem atinge o nível exigido na profissão. Fabricar exige que o próprio fabricante tenha o nível mínimo da receita. NPCs, loot e mercado como fontes de receitas seguem para as tarefas correspondentes.
- **D-308.** O catálogo da M4.01 é mínimo e experimental. A raridade do equipamento fabricado é fixa na receita, sem modificadores aleatórios por instância até a M4.06 e a M4.07.
- **D-309.** Coleta e crafting têm prazo fixo de 12 horas. A continuidade enquanto a conta está conectada (D-288) vale só para expedições. O ciclo ou a unidade que termina exatamente no prazo conta; o que terminaria depois não conta. Mudanças de equipamento, atributos ou habilidades não encerram coleta nem crafting. Produtos de uma fila não alimentam entradas seguintes da mesma fila.
- **D-310.** Um ciclo de coleta iniciado não pode ser interrompido. Parar a coleta agenda o encerramento para o fim do ciclo em andamento, e o ciclo é entregue. Se esse fim passar do prazo de 12 horas, a atividade termina no prazo, e o ciclo não é concluído nem entregue. A exclusão do personagem aguarda o encerramento da coleta. O crafting segue D-306.

### 12.6B. Decisões da M4.03

Decisões de 03/12/2026. A taxa de 5% e as durações são parâmetros iniciais, calibráveis na M4.07.

- **D-320.** O mercado entre jogadores aceita anúncios a preço fixo de qualquer item do inventário: materiais, consumíveis, fragmentos, Pó de aprimoramento e equipamentos, inclusive a arma inicial. Cosméticos (D-202) e receitas, que são conhecimento da conta e não itens, ficam fora. O pó continua nascendo só da reciclagem (D-315).
- **D-321.** A taxa de mercado é de 5% do valor vendido, paga pelo vendedor e descontada do valor recebido. O percentual fica fixado no anúncio quando ele é criado, e uma mudança de taxa vale só para anúncios novos. O arredondamento é feito sobre o total acumulado do anúncio, para que dividir a compra não reduza a taxa. Não há taxa para anunciar.
- **D-322.** O preço é por unidade, em ouro inteiro, no mínimo 1. Materiais e demais itens empilháveis podem ser comprados em parte, até a quantidade restante. Equipamento é sempre uma unidade. O anúncio não pode ser editado: para mudar preço ou quantidade, é preciso cancelar e anunciar de novo.
- **D-323.** O vendedor escolhe a duração de 1, 3 ou 7 dias. Depois de expirado, o anúncio não pode ser comprado, e os itens ficam em custódia até o vendedor recolhê-los manualmente. Para anunciar de novo o mesmo item empilhável, é preciso recolher antes o anúncio expirado.
- **D-324.** Não há limite de anúncios por conta nem teto de preço. Cada conta tem no máximo um anúncio ativo ou expirado não recolhido por item empilhável. Equipamentos têm um anúncio por instância.
- **D-325.** O anúncio mostra o username da conta vendedora. A conta não pode comprar o próprio anúncio. Medidas contra múltiplas contas e manipulação de preços ficam restritas, no MVP, ao registro auditável das operações.
- **D-326.** Anunciar exige o item desequipado. O item anunciado fica em custódia do mercado: sai do inventário da conta e não pode ser equipado, aprimorado, reciclado, vendido ao NPC nem usado em atividades. O cancelamento e o recolhimento devolvem exatamente o restante. A compra transfere o item ao comprador e credita o vendedor na mesma transação.
- **D-327.** A conta tem um username obrigatório desde a criação, público e não alterável. Tem de 3 a 16 caracteres ASCII (letras, dígitos e `_`), é único sem distinção de maiúsculas e minúsculas e preserva a grafia original na exibição. Nomes reservados, como `admin`, `suporte`, `sistema`, `moderador` e os nomes dos NPCs, são recusados. O e-mail nunca aparece em respostas públicas. Como o banco da Alpha será zerado, não há migração de contas sem username.
- **D-328.** A conta recebe a arma inicial de cada classe uma única vez. Recriar um personagem de uma classe que já recebeu a arma não concede outra, e a arma existente não é equipada automaticamente. Sem arma equipada, o ataque básico usa o perfil da arma inicial da classe (D-294). A regra fecha a criação ilimitada de itens por criar e excluir personagens, que o mercado e o Mercador transformariam em ouro.

### 12.6C. Decisões da M4.06

Decisões de 04/12/2026. Tema, nomes, listas de monstros, receitas, materiais e missões e os valores de recompensa ainda serão propostos na M4.06.a. Os níveis e as chances são parâmetros iniciais, calibráveis por simulação e na M4.07.

- **D-329.** A segunda região de combate começa no nível 10, com monstros de nível 10 a cerca de 20, e dá sequência ao Covil das Presas. O desbloqueio continua sendo só o nível mínimo (D-113). A faixa final vem das simulações.
- **D-330.** O segundo chefe (D-232) fica numa localidade solo dedicada da segunda região, com encontro de chefe repetível (D-125) e fragmentos como proteção contra azar (D-086). O Covil das Presas continua sendo a única dungeon (D-233). O encontro de chefe pode ter duração máxima própria, maior que a dos encontros comuns.
- **D-331.** A segunda região reaproveita os equipamentos-base existentes nos drops, com chances maiores de raridades altas. Os equipamentos-base novos da M4.06 se limitam a acessórios (colar e anel), dentro do teto de D-235.
- **D-332.** As missões introdutórias (D-242) formam uma cadeia linear de 7 a 10 missões que cobre combate, profissões, Capital e a segunda região. Cada missão concede, uma única vez por conta, ouro, poções ou materiais básicos, sem equipamento e sem Pó de aprimoramento (D-315). As missões aparecem num cartão na tela Início, ao lado do tutorial atual, que continua sem recompensa.
- **D-333.** A segunda região é o Bosque de Eldoria, com quatro localidades solo: Orla do Bosque (nível 10), Matagal Sussurrante (14), Vale das Brumas (17) e Clareira do Carvalho Oco (20), esta dedicada ao chefe. As cotas de D-232 contam o catálogo inteiro, dungeon incluída. Lobo selvagem, javali e lobo do covil são comuns; o Javali Cerdas-de-Ferro é elite; a Presa Ancestral é chefe. Categoria e família ficam em dado próprio, fora da definição de combate.
- **D-334.** A segunda região tem nove monstros novos: os comuns Urso do Bosque, Aranha-gigante, Salteador do Bosque, Fogo-fátuo e Esqueleto Guardião; as elites Tecelã Venenosa, Capitão Salteador e Alma Penada; e o chefe Guardião do Carvalho Oco, de nível 20, sem fases. O encontro do chefe dura até 180 s e concede fragmentos do Carvalho Oco. A raridade Lendária não cai na segunda região até a M4.07.
- **D-335.** A M4.06 acrescenta 6 acessórios (3 colares e 3 anéis), 10 materiais, 3 nós de coleta (um por profissão de coleta) e 15 receitas aprendidas por nível. O total fica em 58 equipamentos-base e 39 receitas. Os dois acessórios de cerne também são fabricados com fragmentos do Carvalho Oco. O Mercador compra os materiais novos, mas não os vende.
- **D-336.** A cadeia de missões introdutórias tem dez missões, em ordem estrita: Primeiro herói, A primeira expedição, Pontos bem gastos, Primeira habilidade, Mãos à obra, Negócio na Capital, Primeiro anúncio, Covil das Presas, Treino de arena e Rumo ao Bosque de Eldoria. Somadas, as recompensas dão 950 de ouro, 40 poções e 60 materiais básicos. O catálogo completo, com números experimentais, fica em `docs/conteudo/m406-catalogo.md`.

### 12.7. Questões abertas

- Catálogo de recursos, regiões de coleta, materiais refinados, receitas, XP/hora, duração por unidade, produtividade, patamares e coeficientes de progressão profissional.
- Critérios de desbloqueio e obtenção de receitas, tratamento de duplicatas, comércio de receitas não aprendidas e preservação de conhecimento ao excluir personagem.
- Limites de fila, reserva, cancelamento, interrupção no prazo de 12 horas, devolução de insumos e comportamento com inventário cheio.
- Ingredientes de equipamentos, aproveitamento de aprimoramentos, retorno da reciclagem, limites contra arbitragem, oferta de materiais e mecanismos de retirada de ouro e itens.
- Percentual e incidência da taxa de mercado, regras de preços, anúncios, NPCs, negociações parciais e medidas contra bots, múltiplas contas e manipulação.
- Momento de introduzir ordens de compra/venda e monitoramento analítico; definir escopo mínimo de auditoria técnica antes da implementação.

**Etapa subsequente consolidada:** mundo e conteúdo PvE (seção 13). Regras competitivas consolidadas na seção 14; fórmulas e seleção definitiva do catálogo permanecem pendentes; escopo do MVP consolidado em 14D.

## 13. Mundo, regiões, monstros e dungeons — consolidado

### 13.1. Decisões aprovadas

| Característica | Definição |
| --- | --- |
| Estrutura do mundo | Regiões e localidades interconectadas; mundo segmentado. |
| Desbloqueio de regiões | Somente nível mínimo; sem exigência de derrotar chefes ou cumprir missões para desbloquear regiões. |
| Desbloqueios | Compartilhados pela conta, com requisitos individuais de atividade. |
| Localidades de coleta | Requisitos profissionais independentes do combate. |
| Mapas de combate | Localidades específicas para solo e trio; sem duplas. Desde D-290, expedições são solo e o trio atua em dungeons. |
| Categorias de monstros | Comum, Elite e Chefe; sem categoria de minichefe. |
| Famílias de monstros | Sim. |
| Resistências e vulnerabilidades | Sim, evitando imunidades absolutas. |
| Encontros de combate | Individuais por atividade; não compartilhados globalmente. |
| Seleção de farming | Somente localidade; sem seleção direta de monstro específico. |
| Dungeons | Sequência automatizada de encontros. |
| Participantes das dungeons | Exclusivamente trio. |
| Chefes | Somente atributos e habilidades superiores; sem fases ou mecânicas exclusivas de chefe inicialmente. |
| Acesso a dungeons e chefes | Repetição livre, com itens de acesso em conteúdos especiais; sem limite diário geral. |
| Dificuldades de dungeon | Normal, Heroica e Lendária. |
| Recursos naturais | Individuais, sem esgotamento global. |
| Viagens | Instantâneas e gratuitas entre localidades elegíveis. |
| Missões | Progressão, exploração e conquistas. |
| Bestiário | Informativo e compartilhado pela conta; sem bônus permanentes de poder por abates. |
| Probabilidades de loot | Visíveis ao jogador. |
| Eventos mundiais | Implementar futuramente; fora do escopo inicial. |
| Escalonamento de monstros | Atributos e níveis fixos; sem escalonamento automático pelo nível do personagem. |

### 13.2. Estrutura regional e elegibilidade

- Hierarquia conceitual: mundo → regiões → localidades → encontros/atividades. A conexão geográfica serve à navegação e identidade do mundo, não impõe tempo ou custo de viagem. Movimentação permanece exclusivamente visual, conforme seção 10.
- O desbloqueio regional é compartilhado pela conta e depende somente de nível mínimo, sem portões obrigatórios por chefe, missão ou dungeon. Cada atividade verifica os requisitos individuais dos participantes. Em coleta, os requisitos são profissionais e independentes do combate.
- Questão em aberto: como um personagem exclusivamente profissional poderá desbloquear uma região ainda fechada na conta? Recomenda-se avaliar uma rota de desbloqueio por nível profissional pertinente, além do nível de combate, sem introduzir dependência de combate na coleta. A elegibilidade de cada localidade permanece independente. Não há regra aprovada sobre qual personagem ou nível dispara o desbloqueio, nem sobre perda do acesso após exclusão de personagem.
- Localidades são específicas para solo ou trio. Desde D-290, as localidades de expedição são individuais e o trio atua somente em dungeons. Dungeons sempre exigem os três personagens da própria conta; não foi aprovado agrupamento entre contas nem restrição de todos os chefes a trios.
- Biomas e conteúdo ilustrativo, não catálogo definitivo: campos, florestas, pântanos, desertos, montanhas geladas e áreas vulcânicas. Nomes, mapas, quantidade de regiões, níveis, conexões e recursos são pendentes. A direção artística continua inspirada em Warspear Online, com identidade própria.

### 13.3. Monstros, encontros e farming

- Categorias: Comum, Elite e Chefe. Famílias candidatas: bestas, humanoides, mortos-vivos, insetoides, elementais, construtos, dracônicos e demoníacos. A lista final e seus efeitos não estão aprovados.
- Monstros têm níveis e atributos fixos por definição de conteúdo. As resistências e vulnerabilidades permitem diferenças de desempenho entre builds; evitar imunidades absolutas e preservar a viabilidade de todas as classes no solo. Valores, limites e interação com defesa mágica ainda precisam de balanceamento.
- O jogador seleciona a localidade, não um monstro específico. A composição dos encontros deriva da configuração da localidade. Sugere-se usar pesos de encontro e apresentar ao jogador as criaturas possíveis, probabilidades e loot. O modelo exato de sorteio não está aprovado.
- O motor compartilhado processa cada encontro de forma independente por atividade, sem competição por spawn global. Fluxo proposto: gerar encontro → simular → distribuir recompensas → aplicar recuperação/intervalo → repetir até o término da atividade, respeitando as 12 horas, suprimentos e regra de derrota.
- Chefes são definidos por atributos e habilidades superiores, usando as capacidades genéricas do motor; não exigem fases de HP, scripts exclusivos, movimentação real ou mecânicas próprias de chefe. Habilidades genéricas como cura, dano em área, controle e proteção podem criar variedade sem alterar o motor. A composição das equipes inimigas e o catálogo de habilidades ainda serão definidos.

### 13.4. Dungeons e dificuldades

- Dungeons são sequências automatizadas de encontros, exclusivamente em trio. Vida, mana, recuperação e consumíveis obedecem às regras PvE já consolidadas; não se presume restauração completa a cada etapa.
- Normal, Heroica e Lendária são as dificuldades aprovadas. Recomenda-se definições fixas por dificuldade (atributos, composição de encontros, habilidades existentes e loot), sem escalonamento pelo nível do jogador nem fases exclusivas de chefe. A ordem de desbloqueio permanece pendente; somente Normal no MVP (14D).
- Dungeons e chefes são repetíveis livremente, com itens de acesso em conteúdos especiais. A repetição respeita o limite de 12 horas por atividade e disponibilidade de recursos. Definir consumo de chaves, tratamento de derrotas, recompensas parciais, expiração com dungeon em andamento e reinício; não há regra final sobre esses detalhes.
- Dungeons devem oferecer uma razão estratégica para concentrar os três personagens em uma atividade, sem tornar o solo irrelevante. Comparar XP, ouro, loot e recursos por hora-personagem. Fragmentos para conteúdos selecionados continuam aprovados conforme D-086.
- **D-290.** Expedições são sempre individuais e são a única fonte de XP de combate. Dungeons são sempre em trio, focadas em ouro e itens, e não concedem XP. Atividades em trio fora de dungeons deixam de aceitar novos inícios; atividades existentes preservam executor, prazo e regras até a liquidação. XP de profissões segue a seção 12.
- **D-291.** A dungeon Normal repete runs completas durante a atividade, até o prazo ou o limite de derrotas. Cada run percorre as etapas em ordem fixa e termina no chefe. Cada vitória de etapa concede ouro e drops da etapa; a tabela própria do chefe só é sorteada ao derrotá-lo. Uma run interrompida mantém as recompensas já obtidas. Entre etapas e entre runs valem as regras de recuperação do trio: poção reservada, descanso por limiar e recuperação do integrante nocauteado. A eliminação de todo o trio falha a run, e a próxima recomeça na primeira etapa. Três falhas consecutivas encerram a atividade. Parâmetros numéricos, etapas e monstros são experimentais.
- **D-292.** Meta de calibração da dungeon: em média, o dobro de ouro e o dobro de itens obtidos por personagem-hora em relação a expedições solo dos mesmos personagens no mesmo nível. A comparação é feita pelo simulador com as mesmas versões e sementes registradas. Um personagem recriado só entra na dungeon ao atingir o nível mínimo pelas expedições solo.
- **D-344 (18/12/2026).** Método de medição de D-292 (E-06 do plano):
  - os dois lados usam o perfil de build `equipped`, com pontos gastos e o melhor equipamento do nível;
  - o lado solo é medido por hora de expedição, com reinício imediato a cada fim (D-342), e não por uma expedição isolada;
  - os dois lados reservam 10 poções por personagem e expedição, 30 para o trio na dungeon, com o limiar padrão;
  - a meta é medida nos níveis 8, 15, 25, 35 e 45.

  A meta do dobro de D-292 não muda.
- **D-345 (18/12/2026).** Metas do balanceamento PvE por classe (E-04, E-05 e E-10 do plano):
  - **Dispersão entre classes.** A razão entre o ouro por hora da melhor e da pior classe no PvE solo é de no máximo 1,4. A medida usa o perfil `equipped`, 10 poções por personagem, a mesma localidade e o mesmo nível, com reinício (D-342). Clérigo e Paladino podem trocar algum dano por sustentação dentro desse limite. Substitui, para o PvE solo, a referência de 20% de 14A.3.
  - **Suprema na primeira prioridade (proposta anterior a D-351, que mantém os custos).** O custo percentual de mana das supremas será reduzido em nova versão de conteúdo, para que a suprema na frente não esvazie a mana das habilidades ativas. Os valores são propostos e aprovados na calibração. A interface não ganha orientação nova por esta decisão.
  - **Primeira expedição.** Com as 5 poções da primeira missão, um recruta de nível 1 em Campos Verdes vence pelo menos 5 encontros antes de cair em 80% das sementes, nas seis classes.

  São metas de calibração, sinais de investigação como os de 14A.3, e não mudam D-338 nem D-342.
- **D-300.** Depois de vencer uma onda da dungeon Normal, o trio avança com o HP e o MP do fim do combate. Poções reservadas podem recuperar HP de integrantes vivos conforme o limiar de uso. Quem terminou nocauteado segue com HP zero. A regra vale também após vencer o chefe, ao passar à primeira onda da próxima run. A recuperação prevista em D-291 é aplicada ao entrar na dungeon e após uma run fracassada. Atividades iniciadas em versões anteriores seguem suas regras versionadas.
- **D-301.** Ao derrotar o chefe ou fracassar uma run da dungeon, o trio recupera imediatamente 100% do HP e do MP, inclusive integrantes nocauteados e na falha que encerra a atividade. Entre ondas da mesma run vale D-300. A restauração é exclusiva de dungeons. Atividades já iniciadas seguem a versão de origem.
- **D-304.** Ao iniciar uma atividade de dungeon, os três integrantes entram com HP e MP máximos, inclusive se chegarem nocauteados. A entrada dispensa descanso e consumo de poções e segue para a busca da primeira onda. Entre ondas e ao fim de uma run, valem D-300 e D-301. Atividades já iniciadas seguem a versão de origem. A tela da dungeon é identificada pela atividade e destaca a formação, o combate e os resultados do trio. O cabeçalho de personagem pertence ao detalhe da expedição.

### 13.5. Coleta, missões e bestiário

- Recursos naturais são individuais, não se esgotam globalmente. Cada atividade obedece aos requisitos profissionais, tempos e tabelas de recursos. Não introduzir ferramentas profissionais (D-103).
- Missões de progressão e exploração, além de conquistas, são aprovadas; não tornam o desbloqueio regional dependente de conclusão de missões. Missões diárias e semanais não foram aprovadas. Eventos mundiais ficam para fase futura.
- Bestiário informativo compartilhado pela conta, sem bônus acumulativos de poder. Conteúdo sugerido: atributos, habilidades, resistências, localidades, abates e tabelas de loot. Probabilidades de loot devem ser visíveis; indicar se a chance é por monstro, encontro ou outro sorteio e distinguir fragmentos/loot garantido de drops probabilísticos. Regra de descoberta e granularidade da interface a definir.

### 13.6. Avaliação de coerência e riscos

Avaliação qualitativa: 9/10 para adequação ao projeto, sem simulações ou validação com jogadores. A simplificação dos chefes e a ausência de mundo compartilhado reduzem esforço técnico e artístico, mas a diversidade de encontros passa a depender fortemente das configurações de habilidades e composições.

| Risco | Mitigação proposta, não decisão adicional |
| --- | --- |
| Chefes e dificuldades repetitivos | Combinar habilidades genéricas, resistências, composições e tabelas de loot distintas por dificuldade, sem fases próprias. |
| Desbloqueios por nível incompatíveis com carreira profissional | Considerar nível profissional pertinente como rota alternativa de desbloqueio regional, mantendo elegibilidade individual. |
| Dungeons inacessíveis sem três personagens elegíveis | Disponibilizar alternativas solo e ajustar requisitos; avaliar defasagem de personagens sem exigir classe específica. |
| Farming de um item pouco previsível | Expor distribuição de encontros e loot; criar localidades com perfis de recursos distintos, sem seleção direta de monstro. |
| Níveis ilimitados gerando excesso de recursos iniciais | Avaliar intervalo mínimo entre encontros, rendimento por hora e reciclagem; manter níveis dos monstros fixos. |
| Dungeons repetíveis gerando excesso de loot | Balancear duração, chances, custos de acesso seletivos e retorno por hora-personagem. |
| Custo de produção de conteúdo | Reutilizar tilemaps, sprites, habilidades genéricas e templates de encontros; delimitar catálogo do MVP posteriormente. |

### 13.7. Implicações técnicas — propostas de implementação

- Definições de conteúdo versionadas para regiões, localidades, famílias, monstros, encontros, dungeons, etapas, dificuldades, missões e loot. Separar conteúdo público de regras internas autoritativas. Probabilidades públicas não implicam exposição das sementes ou do estado de sorteio.
- Entidades candidatas: `regions`, `locations`, `region_connections`, `account_region_unlocks`, `monsters`, `monster_families`, `monster_skills`, `encounter_definitions`, `dungeons`, `dungeon_stages`, `dungeon_difficulties`, `account_bestiary`, `quests`, `account_quests`. Não é modelagem final. Não há necessidade inicial de entidade `boss_phases` nem de sistema de spawn global.
- O motor puro TypeScript utiliza dados versionados, sementes controladas pelo servidor e relógio virtual; Phaser renderiza apenas os eventos pertinentes. Persistir checkpoints e progresso de dungeon de modo idempotente; registrar loot e consumo de itens de acesso atomicamente. Não é necessário executar NPCs ou monstros permanentemente no servidor.
- Validar elegibilidade de cada personagem e reservar a formação/recursos antes de iniciar a atividade. A sincronização offline não pode duplicar recompensas nem reiniciar indevidamente o período de 12 horas.

### 13.8. Questões em aberto

- Catálogo, geografia, número de regiões, níveis mínimos, requisito de desbloqueio profissional e permanência do desbloqueio após exclusão/recriação.
- Catálogo de monstros, famílias, habilidades, resistências, pesos de encontros, intervalos de respawn e probabilidades de loot por atividade.
- Critérios e recompensas de cada dificuldade, quantidade de etapas, entrada, chaves, derrota, recompensas parciais e limite de sessão durante uma dungeon. D-290 e D-291 definem XP, ciclo, recompensas parciais, recuperação e derrota da dungeon Normal; chaves e dificuldades superiores seguem em aberto.
- Regras do bestiário, missões, conquistas, expansão do mundo e conteúdo do MVP.
- Parâmetros competitivos e prevenção de abusos; regras gerais da arena, matchmaking, rankings, temporadas e recompensas consolidadas na seção 14.

**Etapa subsequente consolidada:** sistema competitivo, PvP, arenas, rankings e temporadas (seção 14).

## 14. Sistema competitivo, PvP, arenas, rankings e temporadas — consolidado

### 14.1. Decisões aprovadas

**Atualização 0.17.0 (D-240 a D-241):** temporadas e reset sazonal são posteriores ao MVP. O ranking inicial é contínuo; títulos e emblemas são as recompensas iniciais. As regras sazonais abaixo são preservadas para fase futura. Não exigir tabelas, jobs ou lógica sazonal no MVP (ver 14D.3).

| Decisão | Definição |
| --- | --- |
| Modalidades iniciais | Arena ranqueada e treinamento. |
| Configurações de combate | Uma configuração única de PvP por conta, utilizada tanto na ofensiva quanto na defensiva; independente da estratégia PvE. |
| Normalização de atributos | Nenhuma na arena: poder real dos personagens, sem nivelamento artificial. |
| Indicador de poder de combate | Sim; fórmula a definir. |
| Matchmaking | Rating competitivo como critério principal e poder de combate como auxiliar. |
| Seleção de adversários na arena ranqueada | Matchmaking automático. |
| Sistema de classificação | Elo; parâmetros a definir. |
| Divisões competitivas | Sim, Bronze até Lendário; faixas a definir. |
| Quantidade de batalhas ranqueadas | Tentativas regeneradas automaticamente. |
| Regeneração de tentativas | Uma a cada duas horas. |
| Capacidade de tentativas | Doze tentativas acumuláveis. |
| Rating em confrontos defensivos | Ambos os participantes ganham ou perdem rating conforme o resultado e Elo. |
| Limite de confrontos defensivos | Sim; quantidade e janela ainda pendentes. |
| Duração das temporadas | 30 dias. |
| Reset sazonal do rating | Parcial; somente rating, sem reset de progressão dos personagens ou patrimônio. |
| Recompensas competitivas | Cosméticos, títulos e reconhecimento; sem recompensa de poder prevista na arena. |
| Rankings adicionais | Nível, poder de combate e profissões. |
| Arena de treinamento | Escolha livre de adversários, sem recompensas; não altera rating nem consome tentativas ranqueadas. Os adversários são trios de referência do conteúdo, sem treinamento contra outras contas (D-293). |
| Informações públicas dos adversários | Equipamentos, atributos e habilidades públicos; estratégias (condições e prioridades) privadas. |
| Batalhas que atingem o tempo máximo | Empate. |
| Experiência obtida no PvP | Nenhuma. |
| Guildas | Implementar futuramente. |
| Torneios | Implementar futuramente. |

**D-293.** A arena de treinamento oferece somente trios de referência do conteúdo. O jogador escolhe livremente a composição, as posições e o nível do trio adversário. Não há treinamento contra outras contas; elas só se enfrentam na arena ranqueada. O treino usa a formação única da conta, com HP e MP iniciais completos e sem consumíveis, e não concede XP, loot ou ouro, não altera rating nem consome tentativas. O prazo de 180 s, o intervalo de 10 s entre treinos e a retenção dos 20 treinos mais recentes por conta são parâmetros experimentais.

Estas 23 decisões (D-134 a D-156) complementam a arena assíncrona trio contra trio, independente das atividades produtivas, com o mesmo motor de combate do PvE, HP/MP iniciais completos e consumíveis proibidos inicialmente. A configuração única substitui a proposta de configurações ofensiva e defensiva independentes. Guildas e torneios estão adiados; não são requisitos iniciais. Os parâmetros de balanceamento e exemplos numéricos a seguir não são decisões adicionais.

### 14.2. Configuração única e resolução assíncrona

- A conta possui uma configuração de PvP que representa seus três personagens reais, incluindo posicionamento lógico, habilidades equipadas, condições e prioridades. A mesma configuração serve ao iniciar desafios e ao receber desafios enquanto offline. Não há equipamentos virtuais duplicados por configuração. PvE permanece independente.
- O desafiante entra em matchmaking automático e o servidor seleciona uma defesa elegível. O adversário não precisa estar conectado. O resultado oficial é calculado pelo motor autoritativo; a reprodução pelo Phaser não interfere no resultado.
- Recomendação técnica: capturar snapshots imutáveis de ambos no início de cada partida, com equipamentos efetivamente possuídos e equipados, atributos, habilidades, estratégia, versão de regras e semente do servidor. Não reutilizar snapshots antigos como defesa ativa depois de vender itens ou excluir personagens. Validar propriedade, requisitos e composição antes de iniciar o confronto; mudanças posteriores não alteram partidas já iniciadas.
- Não permitir cancelamento gratuito após revelar o adversário é uma proposta de integridade; definir regras de desconexão, falha técnica e reembolso de tentativa. A escolha livre é reservada ao treinamento, entre trios de referência (D-293), sem XP, loot, rating ou prêmio e com limites técnicos de frequência recomendados.
- A condição de vitória é derrotar todo o trio rival; empate por tempo máximo é aprovado. Empate por derrota simultânea, a duração exata e a ordem de eventos no limite de tempo permanecem detalhamento proposto/pendente.

### 14.3. Poder real, matchmaking e Elo

A arena utiliza os atributos e equipamentos reais, sem normalização. O poder de combate é uma estimativa, não uma probabilidade exata de vitória: não deve substituir o Elo ou ignorar sinergias, controle, cura e resistências. Proposta de implementação: priorizar proximidade de Elo, aplicar uma faixa flexível de poder de combate como proteção auxiliar, ampliar a busca gradualmente com limites de disparidade e aguardar quando não houver adversário apropriado. Evitar faixas rígidas de nível ou escolha manual de adversários ranqueados. Avaliar proteção para equipes iniciantes e prevenção de redução artificial de poder/rating.

Modelo Elo usual, como referência de implementação ainda sujeita a parametrização:

- Expectativa A: E_A = 1 / (1 + 10^((R_B - R_A)/400)).
- Atualização A: R'_A = R_A + K * (S_A - E_A), com S_A = 1 (vitória), 0,5 (empate) ou 0 (derrota). A expectativa de B é complementar.
- Com K idêntico para ambos e arredondamento simétrico, a transferência de pontos por partida é de soma zero. Parâmetros iniciais, K, escala, arredondamento, piso, calibração e tratamento de inatividade são pendentes. Reset sazonal e entrada de novos jogadores alteram a distribuição global mesmo quando cada partida é de soma zero.
- Empates no limite de duração podem favorecer equipes de desgaste: um jogador de Elo menor ganha pontos ao empatar com um jogador de Elo maior. Medir frequência de empates e desempenho por composição; não substituir o empate aprovado por morte súbita ou critério de vida restante sem nova decisão.
- Com sete pontos de atributos por nível e progressão sem limite, Elo e matchmaking organizam confrontos, mas não eliminam a vantagem acumulada de nível. Reset de rating também não reduz poder real. Avaliar retornos decrescentes das fórmulas gerais, distribuição de XP/h e mecanismos futuros de recuperação de defasagem; nenhuma normalização da arena está aprovada.

### 14.4. Tentativas e exposição defensiva

Uma tentativa regenerada a cada duas horas permite 12 novas tentativas a cada 24 horas, com reserva de até 12. Uma reserva vazia enche em 24 horas. Em 30 dias são até 360 tentativas regeneradas, sem contar saldo inicial e descontando tempo passado com reserva cheia. A arena não é uma atividade idle de 12 horas e não interrompe nem renova sessões produtivas. Não exigir presença a cada duas horas; o jogador pode acumular as tentativas e utilizá-las em lote. Batalhas de defesa também afetam o Elo dos dois participantes.

- Recomendações: somente o desafiante consome uma tentativa; defesas têm orçamento separado por conta, controle de concorrência e proteção contra repetição de pares. Não vender tentativas ranqueadas por dinheiro real. Esses detalhes operacionais não foram explicitamente aprovados.
- O valor do limite defensivo permanece pendente. Um limite muito baixo em relação às 12 tentativas ofensivas/dia pode impedir o matchmaking: em população fechada, cada partida demanda uma defesa. Para N contas elegíveis e ativas, se todas usarem 12 ataques/dia e cada conta admitir no máximo 5 defesas/dia, oferta máxima de 5N defesas não atende demanda de 12N ataques. A proposta anterior de cinco defesas/dia não é requisito e deve ser reavaliada. Considerar distribuição da atividade, contas elegíveis offline, janela móvel, limite compatível com demanda e políticas de exposição equilibrada; nunca criar adversários fictícios ranqueados sem aprovação.
- Simulação e replay são independentes da disponibilidade do navegador. Recomendar armazenamento do próximo instante de regeneração e saldo, com cálculo lazy, sem cron individual a cada duas horas. Definir estado inicial, comportamento ao atingir capacidade, tentativa em partida interrompida, simultaneidade, renovação entre temporadas e fuso/relógio de referência.

### 14.5. Temporadas, rankings e recompensas

Após o MVP: temporadas de 30 dias, com reset parcial do Elo. No MVP, ranking contínuo sem reset sazonal. Níveis, profissões, habilidades, equipamentos, ouro e inventário permanecem. Exemplo não aprovado: ancorar rating em 1500 e preservar 50% da distância até a âncora (2400 vira 1950; 1100 vira 1300). Avaliar compressão excessiva, especialmente entre equipes de poderes muito diferentes; não usar reset como substituto de balanceamento. D-303 define as divisões do ranking contínuo na seção 14D.3.

- Ranking de arena por conta; ranking de nível de combate por personagem; poder de combate por equipe e profissões por personagem são unidades recomendadas. Rankings adicionais não implicam reset sazonal de progressão ou prêmios adicionais automáticos.
- Cosméticos, títulos e reconhecimento são as recompensas competitivas aprovadas. D-303 especifica elegibilidade, desempates e cosméticos do ranking contínuo. Para as temporadas futuras, seguem em aberto os critérios de classificação final versus melhor posição, participação mínima, desempates, entrega e regras para evitar manipulação. Histórico de temporadas, Hall da Fama e variantes cosméticas seguem como propostas.
- A frequência mensal cria até cerca de 12 ciclos em 360 dias; reduzir custo artístico com emblemas, títulos, molduras e variantes visuais. Evitar transformar a temporada em obrigação diária ou distribuir prêmios que aumentem o poder de quem já venceu.
- Informações públicas: equipamentos, atributos e habilidades. Condições e prioridades estratégicas permanecem privadas; não enviar configuração privada nos payloads públicos ou em replays. Logs podem permitir inferir comportamento, mas não devem expor a configuração original. Definir visibilidade dos históricos e replays de terceiros.

### 14.6. Avaliação de coerência e riscos

Avaliação qualitativa: **8,5/10**, sem simulações. Incentivo ao PvE e simplicidade da configuração são fortes; acessibilidade de novos jogadores, capacidade de matchmaking e estratégias de empate são os maiores riscos.

| Risco | Mitigação proposta (não consolidada) |
| --- | --- |
| Níveis ilimitados e arena sem normalização | Simular múltiplas faixas de nível e cenários de entrada tardia; matchmaking por Elo e poder, fórmulas gerais com retornos decrescentes e eventual recuperação de defasagem. |
| Matchmaking por poder facilita reduzir atributos propositalmente | Validar snapshots reais, utilizar Elo como eixo e investigar redução artificial; evitar poder como critério exclusivo. |
| Exposição defensiva insuficiente | Dimensionar limite pela demanda, testar filas e saturação; impedir repetição abusiva de pares. |
| Configuração única facilita estudar padrões | Preservar diversidade de estratégias versáteis, ocultar condições e prioridades e disponibilizar treinamento sem recompensa. |
| Equipes defensivas buscam empates | Monitorar empates por composição/faixa de Elo; calibrar combate, duração e efeitos antes de propor mudança de regra. |
| Temporadas curtas comprimem rating e aumentam custo de premiações | Testar reset parcial, distribuição por poder e reutilização de cosméticos; finalizar cada temporada de forma consistente. |
| Ranking dominado por volume de partidas | Elo, tentativas limitadas, controle de confrontos defensivos e critérios de elegibilidade; testar a influência do volume. |
| Alterações concorrentes de inventário/rating | Snapshots imutáveis, validação de propriedade, liquidação transacional e idempotente e controle de concorrência. |

### 14.7. Implicações técnicas — propostas de implementação

Manter monólito modular NestJS, engine TypeScript independente, PostgreSQL como fonte da verdade e REST para iniciar/consultar partidas. Redis, filas e workers são opcionais conforme volume. Não exigir WebSocket ou presença simultânea. Estrutura candidata: `arena`, `matchmaking`, `rankings`, `seasons`, `competitive-rewards`, `battle-history` na API; rating, snapshots e regras competitivas no game-engine.

Entidades conceituais: `arena_configurations` (única por conta), `arena_ratings`, `arena_tickets`, `arena_matches`, `arena_match_participants` (snapshots), `arena_match_events`, `arena_rating_history`, `competitive_seasons`, `season_rankings`, `season_rewards`, `account_season_rewards`. Definir armazenamento/retensão de replays e dados privados, sem exigir schema definitivo nesta etapa.

Recomendações: reserva atômica de tentativa e vaga defensiva, idempotência por partida, atualização dos dois ratings na mesma transação com ordenação consistente de locks, validação das versões/snapshots e prevenção de repetição de pares. Após a introdução das temporadas, cada partida sazonal pertence a uma temporada definida; tratar partidas pendentes no encerramento antes de congelar ranking, calcular reset e entregar recompensas idempotentemente. No MVP não exigir temporada associada às partidas. Treinamento não escreve rating ou recompensas. Testar invariantes, simulações determinísticas, concorrência, capacidade defensiva, desbalanceamento e empates. Auditoria transacional competitiva é recomendação técnica, sem antecipar o dashboard econômico adiado.

### 14.8. Questões em aberto

- Fórmula de poder de combate, parâmetros de Elo, rating inicial, calibração e limites do matchmaking.
- Número/janela de defesas, elegibilidade de contas, intervalo entre confrontos repetidos, tentativas iniciais e no reset, falhas, cancelamentos e regras de abuso.
- Para as temporadas futuras, percentual e âncora do reset, elegibilidade para prêmios, desempates e catálogo de recompensas. Visibilidade e retenção de replays seguem em aberto.
- Duração máxima da batalha, derrota simultânea, resolução no instante limite, regras de atualização de configuração e proteção de dados estratégicos.
- Retornos decrescentes, relação entre XP necessária e XP/h, mecanismos de recuperação de defasagem e relevância dos equipamentos em níveis altos. Não alterar as decisões de poder real ou níveis ilimitados sem nova aprovação.

**Próxima etapa:** balanceamento e simulações; regras de habilidades na seção 8.6 e lista de secundários e princípios matemáticos na seção 9.10. Coeficientes e testes completos permanecem pendentes.

## 14A. Estratégia de balanceamento e simulações — consolidada

A aprovação da estratégia não representa implementação do simulador nem validação definitiva do balanceamento. As 12 diretrizes D-183 a D-194 foram aceitas em conjunto. A implementação será iniciada após o planejamento geral, pelo motor de jogo, antes do backend completo. A stack existente permanece inalterada.

| Decisão | Definição |
| --- | --- |
| Simulador | Headless, escrito em TypeScript, sem dependência de NestJS, PostgreSQL, Redis, Vue ou Phaser. |
| Motor de combate | Compartilhado entre simulador e jogo real; não desenvolver motor descartável separado. |
| Processamento temporal | Eventos discretos e tempo virtual. |
| Aleatoriedade | Determinística, baseada em sementes. |
| Execução | CLI, sem dependência de interface gráfica. |
| Estratégia estatística | Monte Carlo e builds de referência. |
| Otimização evolutiva | Implementação futura. |
| Relatórios | JSON e CSV inicialmente. |
| Simulação econômica | Antes do lançamento. |
| Testes | Vitest e testes de regressão. |
| Coeficientes matemáticos | Versionados e configuráveis; valores continuam experimentais. |
| Ordem de desenvolvimento | Game Engine antes do backend completo. |

### 14A.1. Arquitetura e contratos propostos

- `packages/game-engine`: funções de atributos e regras de combate, efeitos, seleção de alvos, fila de eventos, RNG e simulação; pacote puro TypeScript, privado, sem I/O ou dependências de infraestrutura.
- `packages/game-content`: definições e coeficientes versionados de classes, habilidades, itens, inimigos e regras; conteúdo público separado do conteúdo servidor quando necessário.
- `apps/simulator`: CLI para preparar cenários, distribuir execuções e agregar relatórios; `scenarios/`, `experiments/`, `reports/`, `src/` como organização candidata. Vitest valida o motor; Piscina apenas se benchmarks justificarem paralelismo.
- Entrada conceitual: semente, versão de regras e conteúdo, modo PvE/PvP, snapshots de equipes, estado inicial e duração máxima. Saída: vencedor ou empate, duração virtual, estatísticas, estado final e eventos opcionais. Nenhuma duração depende do relógio de execução.
- Definir ordem estável de eventos simultâneos, regras de morte simultânea, arredondamento, limites de eventos e algoritmo RNG versionado. Mesma entrada completa e versão devem resultar na mesma saída; paralelismo não altera sementes nem resultados. Sementes da arena real são geradas no servidor, não escolhidas pelo jogador.
- Relatórios JSON/CSV devem registrar identificação do cenário, versão, sementes ou procedimento de derivação, amostra, resultados e hipóteses; logs/replays detalhados opcionais para não aumentar memória desnecessariamente. Medir throughput e memória antes de decidir estratégia operacional.

### 14A.2. Plano de experimentos (proposta de execução)

| Experimento | Objetivo |
| --- | --- |
| Duelo diagnóstico | Isolar efeitos de atributos, armas e habilidades; não é modalidade pública de PvP. |
| Solo PvE | Viabilidade das seis classes, progressão, sustentação e produtividade. |
| Trio PvE | Sinergias, dungeons, risco e recompensas em relação a três atividades solo. |
| Trio PvP | Comparar as 20 composições, empates, disparidade de nível/poder, builds e vantagem de lado. |
| Sessão idle de 12 horas | XP, loot, derrotas, mana, consumíveis, recuperação, recursos e equivalência online/offline. |
| Economia | Produção e consumo de ouro, itens, crafting, reciclagem, aprimoramento e mercado antes do lançamento. |

Amostragem: builds de referência e extremas, depois amostras aleatórias válidas; Monte Carlo com sementes reproduzíveis. Uma matriz de 20 × 20 composições ordenadas, incluindo espelhos, com 1.000 confrontos por célula, é um exemplo de orçamento de 400.000 batalhas para uma build por composição, não um número obrigatório. Alternar lados e usar amostras independentes de validação para reduzir vieses. Reportar vitória, derrota e empate separadamente, pontuação esperada (vitória + 0,5 × empate), tamanho amostral e incerteza. Não cruzar exaustivamente todas as builds. Otimização evolutiva fica para fase futura.

Métricas: DPS, cura efetiva/HPS, cura excedente, TTK, duração mediana e percentis, mana, tempo de controle, taxa de vitória/derrota/empate, XP/h, ouro/h, loot/h e custo de consumíveis. Comparar por hora-personagem e por conta quando atividades ocuparem capacidades diferentes.

### 14A.3. Metas experimentais, não requisitos

| Indicador | Referência inicial |
| --- | --- |
| Duração mediana PvP trio | 30–90 s |
| Tempo máximo PvP | 180 s |
| Empates PvP | Menos de 5% |
| Encontro comum PvE | 5–20 s |
| Chefe | 30–120 s |
| Dungeon | 3–10 min |
| Tempo sob controle | Em média menos de 25% por personagem |
| Diferença de produtividade solo entre classes | Razão de no máximo 1,4 entre a melhor e a pior classe em ouro por hora (D-345; antes, preferencialmente até 20%), em condições comparáveis |
| Composição dominante | Investigar acima de 65% de vitórias contra conjunto representativo de referência |
| Profissões contra caça (D-343) | Melhor cadeia de coleta, fabricação e venda entre 0,3 e 1,0 vez o ouro por hora da caça solo na mesma faixa de nível |
| Dungeon contra profissões na ausência (D-343) | Ouro por hora-personagem da dungeon entre 1 e 3 vezes o da melhor cadeia de profissões da faixa |
| Poções (D-343) | Produção sobre consumo entre 0,9 e 1,5 no perfil misto a partir da faixa 20–29; até 3 no perfil caçador |
| Remoção de ouro (D-343) | Pelo menos 30% da emissão a partir da faixa 20–29 nos perfis caçador, misto e aprimorador |

Os limiares são sinais de investigação e não condições automáticas de aprovação; amostras, distribuição de oponentes, níveis, equipamentos e contextos devem ser explicitados. PvP continua sem normalização. Todos os coeficientes, inclusive duração máxima, permanecem experimentais.

**D-343 (18/12/2026).** Os quatro sinais econômicos acima são as metas da calibração econômica (E-01 do plano). Eles são medidos com o simulador econômico (`--activity economy`), com os perfis sintéticos de conta, em 30 dias e nas duas sementes. O ouro por hora da caça solo é o do perfil misto na mesma faixa de nível. A faixa é o nível mais alto da conta no fim do dia. Continuam sinais de investigação, não condições automáticas de aprovação, e os perfis continuam hipóteses (D-341). Não há meta para o crescimento do estoque de ouro por conta.

### 14A.4. Riscos e evidência preliminar

A discussão anterior apresentou resultados de um protótipo de duelos físicos básicos, com 20.000 confrontos por cenário reportados, sem habilidades, equipamentos, cura, mana ou controles. Não foi disponibilizado código, sementes ou relatório executável junto ao documento para reprodução independente. Portanto, esses números não são tratados como resultados validados do motor definitivo. O cálculo analítico documentado em 9.10.3 fornece uma referência verificável pelas fórmulas explicitadas. Hipóteses a investigar: VIT potencialmente dominante em dano físico por combinar HP e defesa; AGI potencialmente fraca em duelos básicos mas relevante com habilidades de ataques consecutivos; desigualdade de nível acentuada sem normalização; efeitos de cura e controle no tempo limite. Não alterar coeficientes com base apenas em duelos.

Simular a economia não antecipa o dashboard de monitoramento econômico em produção, que permanece adiado conforme D-111. Registrar operações de ouro e itens com rastreabilidade continua recomendação técnica. Uma sessão de 12h com três personagens equivale a até 36 horas-personagem; renovação manual permite mais de uma sessão por dia. Simular oferta e demanda por patamar, consumo de equipamentos, taxas, reciclagem, preços e progressão; não confundir transferência de ouro entre contas com emissão líquida.

### 14A.5. Testes e sequência de implementação (proposta)

Unitários de fórmulas; determinismo e regressão com casos versionados; invariantes de HP, mana e estados; efeitos e prioridades; testes estatísticos com tolerâncias e amostras adequadas; performance em lote. Testes de correção separados de metas de balanceamento. Validar conservação de recursos, idempotência e concorrência quando integrar ao backend.

Sequência: (1) fundamentos matemáticos; (2) motor de eventos e ataques básicos; (3) efeitos, alvos e condições; (4) catálogo candidato de habilidades; (5) simulações de builds; (6) trios; (7) atividades idle; (8) economia; (9) calibração e regressão. A definição final de habilidades e as configurações de conteúdo ainda estão pendentes. Não exigir interface, Redis ou banco para validar o motor puro.

**Etapas de planejamento subsequentes:** diretrizes de monetização registradas e planejamento comercial adiado na seção 14B; UI/UX consolidada na seção 14C; escopo do MVP consolidado na seção 14D.

## 14B. Monetização — diretrizes consolidadas, planejamento adiado

**Escopo atual:** não olhar para monetização neste momento, conforme esclarecimento explícito do usuário. Registrar as restrições de produto para preservar a integridade competitiva, sem desenvolver estratégia comercial, precificação, projeções, integrações de pagamento ou backlog de funcionalidades pagas. O foco segue sendo validar o jogo. A seção registra decisões de direção, não requisitos de implementação do MVP.

| Decisão | Definição |
| --- | --- |
| Modelo de acesso | Free-to-play. |
| Diretriz competitiva | Sem vantagens produtivas ou competitivas pagas. |
| Loja de cosméticos | Não implementar. |
| Assinatura premium | Não implementar. |
| Passe de temporada | Implementar futuramente, exclusivamente cosmético; sem compromisso de lançamento. |
| Pacote de fundador | Não implementar. |
| Cosméticos adquiridos | Compartilhados pela conta, respeitando compatibilidade visual. |
| Comercialização de cosméticos | Não permitir comércio entre jogadores. |
| Moeda premium | Não; eventuais compras futuras diretamente em dinheiro real, sem conversão em Ouro. |
| Cosméticos competitivos | Preservar exclusividade das conquistas. |
| Loot boxes pagas | Não implementar. |
| Publicidade | Não implementar. |
| Monetização no MVP | Priorizar validação do jogo antes da monetização. Monetização fora do foco atual; não planejar ou implementar pagamentos, passe, preços ou projeções nesta fase. |
| Preços | Definir posteriormente, após validação; sem valores aprovados. |

### 14B.1. Implicações para o escopo e o gameplay

- Acesso gratuito; não condicionar classes, personagens, conteúdo PvE, arena, eficiência offline, tempo de atividade, loot, XP, equipamentos, taxas, crafting ou capacidade produtiva a pagamento.
- A economia de Ouro e o marketplace de itens de jogo permanecem conforme seção 12; cosméticos não são negociáveis entre jogadores. Recompensas competitivas, títulos e reconhecimento continuam conforme seção 14 e não dependem de monetização.
- O passe de temporada exclusivamente cosmético é uma possibilidade futura aprovada, não uma tarefa atual. As temporadas ranqueadas de 30 dias independem do passe. Nenhuma regra de progressão do passe, preço ou calendário comercial foi aprovada.
- O MVP não requer checkout, webhooks de pagamento, assinatura, moeda premium, loja, anúncios ou passe pago. Não adicionar essas estruturas ao Game Engine nem exigir módulos comerciais preventivos.
- O projeto não possui receita comercial prevista no escopo atual; custos de desenvolvimento, assets e operação precisarão ser suportados enquanto o jogo é validado. Sem projeções financeiras nesta fase.
- Recomenda-se validar a experiência, a retenção voluntária, o equilíbrio competitivo e a viabilidade técnica antes de retomar a discussão comercial. Nenhuma meta numérica adicional foi aprovada.

**Etapa seguinte:** UI/UX, identidade visual e estrutura de interfaces, consolidadas na seção 14C; posteriormente delimitação do MVP, modelagem e implementação conforme roadmap.

## 14C. UI/UX, identidade visual e interfaces — diretrizes consolidadas

Aprovadas em 28/11/2026 as vinte diretrizes abaixo (D-209 a D-228). Os protótipos conceituais, números fictícios e especificações de assets discutidos não são requisitos finais. O escopo do MVP foi posteriormente consolidado na seção 14D.

### 14C.1. Diretrizes aprovadas

| ID | Diretriz |
| --- | --- |
| D-209 | Interface híbrida: RPG visual e gerenciamento estratégico. |
| D-210 | Tema escuro medieval minimalista. |
| D-211 | Tipografia temática nos títulos e funcional nos textos. |
| D-212 | Desktop com navegação lateral e painel persistente da equipe. |
| D-213 | Mobile com navegação inferior e layout próprio. |
| D-214 | Desktop e mobile com a mesma prioridade. |
| D-215 | Visão consolidada das atividades dos três personagens. |
| D-216 | Renovação manual coletiva das atividades, respeitando a duração máxima e os requisitos individuais. |
| D-217 | Combates animados, com modo de visualização simplificada. |
| D-218 | Inventário em grade e comparação de equipamentos. |
| D-219 | Tela de personagem organizada em abas. |
| D-220 | Habilidades organizadas em três colunas de especialização. |
| D-221 | Configuração estratégica através de condições e prioridades. |
| D-222 | Mapa mundial visual e interativo. |
| D-223 | Relatório consolidado de progresso offline. |
| D-224 | Sprites-base por classe, armas e escudos visíveis. |
| D-225 | Reutilização de animações e efeitos gráficos. |
| D-226 | Design System próprio. |
| D-227 | Vue para interfaces e Phaser exclusivamente para representação gráfica. |
| D-228 | Suspensão de renderização quando desnecessária. |

### 14C.2. Organização da experiência

- A experiência combina a imersão de um RPG medieval em pixel art 2D, perspectiva superior oblíqua (Warspear Online como referência estética, sem copiar assets), com gerenciamento eficiente das atividades automatizadas. O cenário não precisa permanecer visível em páginas administrativas do jogo.
- Desktop: navegação lateral, conteúdo principal e painel persistente da equipe. Barra superior com Ouro, perfil e notificações, e painel direito recolhível em telas menores são propostas de layout. Mobile: navegação inferior e composição adaptada, não mera redução do desktop. Início, Mundo, Equipe, Arena e Mais são rótulos sugeridos; atalhos e ordem permanecem em aberto. Prioridade equivalente para ambas as plataformas, sem exigir implementação nativa.
- Equipe: exibir estado, atividade e progresso dos três personagens. Mostrar o tempo restante quando a atividade tiver prazo. Agrupar trio em uma única atividade visual e distinguir pausa, derrota, recuperação, conclusão e inatividade. Reinício coletivo é manual e gratuito, com elegibilidade, materiais, limites e resultado por personagem.
- Personagem: abas para atributos, equipamentos, habilidades e profissões; estratégia com condições predefinidas e lista ordenada de ativas. Organização exata das abas ainda pendente. Preservar cinco atributos primários, doze secundários, oito slots de equipamento, três caminhos combináveis e slots de habilidades aprovados. Aprender/aprimorar e equipar/configurar habilidades são operações distintas. Três colunas como estrutura conceitual; no mobile, avaliar abas ou empilhamento mantendo os três caminhos acessíveis, sem obrigar texto ilegível ou rolagem horizontal.
- Inventário compartilhado em grade, comparação de equipamentos e visualização de modificadores. Recomendações: filtros, favoritos, raridade identificada por texto além de cor, proteção de itens, indicação de proprietário/uso/reserva; tooltips no desktop e painel inferior no mobile. Limites de capacidade e detalhes de reciclagem permanecem pendentes.
- Mundo: mapa visual interativo das regiões e localidades, seleção de atividade e apresentação de requisitos, encontros, recursos e probabilidades de loot. Sem deslocamento manual, mantendo viagens instantâneas e gratuitas. Geografia, nomes e níveis ainda ilustrativos.
- Combate: animações de eventos confirmados, vida/mana, dano, cura, efeitos e modo simplificado sem animações. Controles de reprodução 1x/2x/4x e pular para resultado disponível são sugestões. Não ativar habilidades manualmente nem alterar tempo produtivo ou recompensas pela velocidade da reprodução. Replays e relatórios conforme regras anteriores.
- Progresso offline: resumo consolidado por conta, com detalhamento por personagem e ganhos de experiência, itens, Ouro, produção e ocorrências relevantes. Recomenda-se apresentar resultados reconciliados pelo servidor, sem botão de resgate que gere recompensas novamente. Frequência de exibição e formato exato a validar.
- Profissões, marketplace e arena: interfaces de gestão com informações comparáveis, filas, custos, filtros e requisitos. Na arena, mostrar tentativas, regeneração, ranking, estratégia única e histórico, incluindo confrontos defensivos; respeitar privacidade de condições/prioridades de adversários. Subdivisões competitivas de exemplo não estão aprovadas.

### 14C.3. Direção artística e Design System

- Tema escuro medieval minimalista, com tipografia temática restrita sobretudo a títulos e tipografia funcional nos textos, números e relatórios. Design System próprio sobre a stack aprovada (Vue, Tailwind, Pinia e Phaser); acessibilidade, contraste e estados interativos deverão ser validados. Identificar raridade e estado por mais de um canal (não somente cor).
- Paleta de referência, não definitiva: fundo #15191D, superfícies #23292F, bordas #394149, dourado #C2A46E, pergaminho #D8C5A0 e texto #E4E0D8. Cores ilustrativas de raridades: Comum #9CA3AF, Incomum #59A86A, Raro #548AD4, Épico #A16BD5, Lendário #D6A74E. Famílias tipográficas específicas e tokens finais pendentes.
- Sprites-base por classe, armas e escudos visíveis; não implica representação independente de todos os oito slots. Aparências de conjuntos e renderização por camadas adicionais são propostas a avaliar. Reutilizar animações corporais e efeitos; não exigir animação única para cada uma das 72 habilidades.
- Dimensões experimentais: tiles 32×32 px, frames de personagens 48×48 px, monstros comuns 32–64 px, chefes 64–128 px, ícones 32×32 px e quatro direções; validar escala e legibilidade em uma cena real antes de produzir em quantidade. Nearest neighbor é recomendação para manter nitidez dos pixels. Animações candidatas: idle, caminhada, ataque básico, conjuração, receber dano e derrota. Produzir/licenciar assets próprios e registrar suas licenças.

### 14C.4. Arquitetura, consistência e desempenho

- Vue implementa interfaces, navegação, formulários, inventário, gestão, rankings e relatórios; Phaser exclusivamente cenários, sprites, animações, efeitos e reprodução visual de combates. Pinia mantém estado de interface e sincronização, sem assumir regras autoritativas. NestJS e Game Engine permanecem responsáveis pelo estado e resultados oficiais.
- Suspender renderização gráfica quando desnecessária (aba oculta, página sem cenário ou modo simplificado); retomar a partir de estado confirmado, sem suspender ou acelerar as atividades no servidor. Recomenda-se carregar assets sob demanda, reutilizar atlas e destruir/desativar cenas quando apropriado. Não obrigar o uso simultâneo de três canvases no caso de atividades independentes.
- Ações de troca de equipamento, estratégia, renovação e crafting devem respeitar propriedade, reservas, snapshots e transações já previstos. Recomenda-se indicar estados de sincronização e erro, evitando exibir resultados otimistas como confirmados. Não alterar regras competitivas, produtivas ou econômicas para acomodar o frontend.

### 14C.5. Riscos, recomendações e pendências

| Risco | Recomendação |
| --- | --- |
| Excesso de informação, especialmente mobile | Priorização de estado/ação, detalhes sob demanda e testes em telas estreitas. |
| Gerenciar três personagens se torna cansativo | Resumo agrupado para trio, ações coletivas manuais e respostas individuais. |
| Custo artístico excessivo | Cena vertical de referência e reuso de sprites/efeitos antes de escalar produção. |
| Renderização consome bateria/CPU ou interfere na produtividade percebida | Suspensão gráfica, modo simplificado e sincronização com tempo do servidor. |
| Visual não corresponde ao posicionamento lógico | Alinhar alvos e efeitos aos eventos oficiais; não atribuir significado mecânico às coordenadas do cenário. |
| Raridades/estados ilegíveis | Texto, ícones, contraste e navegação acessível, além das cores. |

**Em aberto:** fluxos finais, layout e breakpoints, navegação e atalhos específicos, design tokens e fontes, dimensões e formatos de sprites, cobertura de animações, representação adicional de armaduras, requisitos de acessibilidade e testes de desempenho, comportamento de renovação coletiva em casos de erro/expiração e escopo artístico e funcional do MVP. As vinte diretrizes são aprovadas; as recomendações adicionais e exemplos não são novas decisões. Não houve implementação ou validação de usabilidade nesta etapa.

**Etapa subsequente:** escopo do MVP consolidado na seção 14D; próxima discussão: modelagem de dados e arquitetura dos módulos, seguida da implementação do motor/CLI. Monetização permanece fora do foco.

## 14D. Escopo do MVP — consolidado

Aprovadas em 28/11/2026 as 19 decisões abaixo (D-229 a D-247). O MVP público é uma etapa de validação da progressão, builds, gestão de três personagens, competitividade e retenção, não a totalidade da visão do jogo. O recorte de lançamento prevalece sobre referências anteriores de conteúdo; as regras de longo prazo não são revogadas.

### 14D.1. Decisões aprovadas

| Decisão | Definição |
| --- | --- |
| Classes no MVP público | 6 classes |
| Catálogo de habilidades no MVP | 60 habilidades; catálogo completo de 72 preservado como referência |
| Mundo inicial | Capital + 2 regiões de combate |
| Conteúdo de monstros | 8 comuns, 4 elites e 2 chefes |
| Dungeons | 1 dungeon — dificuldade Normal |
| Profissões | 8 profissões com conteúdo reduzido |
| Equipamentos-base | 40 a 60 |
| Receitas de crafting | 20 a 40 |
| Conjuntos de equipamentos | Postergar |
| Marketplace | Equipamentos e materiais com preço fixo |
| Arena | Ranqueada e treinamento no MVP público |
| Temporadas competitivas | Introduzir posteriormente; ranking contínuo sem reset sazonal no MVP |
| Recompensas competitivas iniciais | Títulos e emblemas |
| Missões | Somente introdutórias |
| Sistemas sociais | Postergar chat, amigos e mensagens |
| Plataformas | Web responsiva — desktop e mobile |
| Infraestrutura | Introduzir componentes conforme necessidade |
| Estratégia de desenvolvimento | Game Engine → Vertical Slice → Alpha → Beta → MVP público; Alpha e Beta são marcos internos, sem jogadores externos (D-341) |
| Monetização | Completamente fora do escopo |

### 14D.2. Habilidades: 60 no lançamento

**D-352 (01/01/2027).** No PvE, em todos os ranks, aumentar o coeficiente de poder de Julgamento Sagrado em 25%, de Chama Divina em 80% por pulso, de Golpe Justo em 30% e de Martelo Divino em 25%, em relação ao conteúdo de D-351. Preservar dano fixo, custos de mana, tempos, demais efeitos e intervalos das armas. O ajuste é exclusivo do PvE. A arena tem avaliação separada. Ver [medições de balanceamento](balanceamento-d351.md).

**D-351 (01/01/2027).** Cada classe tem sete ativas e três passivas, totalizando 42 ativas e 18 passivas nas seis classes. A seleção e os três caminhos combináveis de D-289 permanecem. As antigas supremas são ativas, com os mesmos custos de mana, recargas e efeitos. Cada configuração de PvE ou PvP admite até quatro ativas em uma lista de prioridade e duas passivas. Qualquer combinação compatível com a arma é válida, mesmo com várias das antigas supremas.

Todas as habilidades da classe podem ser aprendidas desde o nível 1. O personagem começa com um ponto e recebe outro a cada múltiplo de cinco. Aprender e subir cada rank custam um ponto. Com cinco ranks por habilidade, há pontos para ocupar os seis espaços no nível 25, maximizar essas seis habilidades no 145 e maximizar as dez no 245, se o investimento for direcionado a cada objetivo. Pontos excedentes continuam acumulando (D-173).

Uma configuração completa permite C(7,4) × C(3,2) = 105 seleções teóricas por classe antes de considerar prioridade, condições, armas e pontos disponíveis.

A seleção aprovada corresponde às 72 candidatas da seção 8.6.2 com os seguintes adiamentos. A [M3.01 no plano](implementation-plan.md#m301--seleção-das-60-habilidades) registra a lista completa e as evidências.

| Classe | Ativas adiadas |
| --- | --- |
| Guerreiro | Golpe de Escudo, Grito de Guerra |
| Arqueiro | Chuva de Flechas, Armadilha de Espinhos |
| Mago | Explosão Flamejante, Míssil Arcano |
| Ladino | Execução, Golpe Desorientador |
| Clérigo | Regeneração, Bênção de Poder |
| Paladino | Proteção Divina, Luz Restauradora |

A referência de 72 candidatas e 18 alternativas na seção 8.6 fica preservada. Dano e sustentação solo, diversidade de alvos e respostas a controle, evasão, cura e barreiras orientam a implementação. Requisitos específicos de arma e coeficientes seguem sujeitos a calibração. As builds maduras de referência devem ter ao menos três ativas elegíveis.

**Histórico de D-289, substituído por D-351 quanto aos tipos, espaços e pontos.** Nessa distribuição, C(4,3) × C(3,2) × 3 = 36 seleções teóricas por classe, contra 180 no catálogo de 72 (redução de 80% nas seleções, embora o volume de habilidades caia 16,7%). Não inclui ordem, condições, equipamentos, posições ou níveis. Com 10 habilidades e 5 ranks, incluindo um ponto para o desbloqueio, são 50 pontos; nível 51 se a obtenção começar no nível 2 e todos os requisitos forem satisfeitos. Excedentes acumulam; catálogo completo permanece com 72 e requer 60 pontos nas mesmas hipóteses. Não consolidar novos coeficientes ou níveis mínimos nesta etapa.

### 14D.3. Arena contínua e recompensas

Arena assíncrona trio contra trio, ranqueada e treinamento; configuração única, poder real, Elo, matchmaking automático com poder auxiliar, divisões Bronze a Lendário, 12 tentativas acumuláveis e regeneração a cada 2 horas, rating de ambos os participantes e limite defensivo permanecem. Não haverá temporadas, reset parcial, ranking sazonal congelado, jobs de fechamento ou premiação sazonal no MVP. A regra futura de temporadas de 30 dias permanece aprovada. Ranking contínuo é a interpretação operacional do adiamento; não pressupõe novas regras de decaimento. Sem adversário elegível, recomenda-se não consumir tentativa; bots somente identificados em testes/treinamento, nunca simulando jogadores no ranking. Limite defensivo, parâmetros Elo, critérios de emparelhamento e replays ainda exigem especificação. Monitorar estagnação do ranking, entrada tardia e disponibilidade de adversários; sem temporada não significa que o problema de poder acumulado esteja resolvido.

**D-303.** A conta entra no ranking ao concluir cinco partidas ranqueadas como desafiante. A classificação usa Elo atual e os empates compartilham posição. Cada integrante do trio aparece com o ícone e o nome da classe e seu nível atual. Bronze é a divisão inicial. Prata, Ouro, Platina, Diamante, Mestre e Lendário começam a 50, 150, 250, 350, 450 e 550 pontos acima do Elo inicial da M4.04, respectivamente. Desde a quinta ofensiva concluída, o Elo após cada confronto, inclusive em defesa, concede o título e o emblema da divisão alcançada e das anteriores. As conquistas são cosméticas e permanentes. A tela destaca a maior conquista e mostra a divisão atual. Rankings secundários ficam para depois.

### 14D.4. Recorte funcional e conteúdo

Preservar as regras fundamentais de personagem, 5 atributos primários e 12 secundários, níveis ilimitados, combate solo/trio, progressão e atividades offline de 12h com eficiência integral e renovação manual coletiva, equipamentos com 8 slots, 5 raridades, aprimoramento até +10 sem perda de nível, loot, coleta e crafting idle, ouro e marketplace. Diretrizes de UI/UX da seção 14C aplicam-se ao MVP. Não usar a redução de conteúdo como justificativa para remover regras já aprovadas.

Propostas de detalhamento discutidas (não novas decisões): 4 localidades solo, 2 trio, 6 de coleta, 4 famílias de monstros, dois recursos por profissão de coleta, dois patamares de materiais, 4–8 receitas por profissão de produção; Capital, Campos Verdes (referência 1–15) e Bosque de Eldoria (15–30), sem limite artificial de nível 30. Uma dungeon Normal e dois chefes totais; dificuldades superiores depois. Priorizar missões introdutórias. Bestiário básico, conquistas gerais, reciclagem automática, fragmentos contra azar, replays de chefes e rankings adicionais são desejáveis no recorte discutido, mas sua prioridade final não foi explicitamente confirmada. Títulos e emblemas competitivos e replays PvP integram a proposta inicial. Conjuntos, gemas, encantamentos, guildas, torneios, eventos mundiais, ordens de compra/venda, negociação direta, chat/amigos/mensagens, apps nativos e monetização ficam fora do MVP. Proteger operações econômicas com auditoria transacional mínima mesmo sem dashboard econômico avançado; regras de reserva, concorrência e idempotência devem ser detalhadas na modelagem.

Assets de referência: 6 sprites-base de classe, 8 bases para monstros comuns com variantes de elites, 2 chefes, 2 tilesets de regiões, capital/dungeon/arena, 6 famílias de animação corporal, 10–15 famílias de efeitos, 60 ícones de habilidades e 40–60 ícones de equipamento-base. Quantidades de assets, nomes de regiões, níveis de referência, dimensões e conteúdo específico ainda são propostas; validar pipeline artístico com uma cena real antes de produzir em escala. O patamar de conteúdo inicial deve ser testado contra a curva de XP para evitar que jogadores esgotem os desafios cedo demais.

### 14D.5. Marcos de desenvolvimento

| Marco | Entrega proposta | Critério de saída proposto |
| --- | --- | --- |
| Game Engine | Motor puro TypeScript, eventos, atributos, dano físico/mágico, cura, efeitos, CLI; começar com Guerreiro, Mago e Clérigo como protótipo | Combates reproduzíveis e testes de invariantes |
| Vertical Slice | Cadastro, personagens, uma localidade, combate idle, reconciliação offline, loot, equipamento, UI mínima e cena Phaser | Ciclo atividade → recompensa → melhoria funciona de ponta a ponta sem duplicação |
| Alpha | Seis classes, habilidades, trios, primeira dungeon, treinamento e estratégias | Diversidade e fluxos verificados por testes automatizados, simulações e revisão interna (D-341; antes, jogadores convidados testavam diversidade e diversão) |
| Beta | Oito profissões, crafting, mercado a preço fixo, arena ranqueada contínua, 60 habilidades, segunda região | Economia e PvP avaliados por simulação e testes; concorrência, antifraude e balanceamento avaliados (D-341; antes, testes com população real) |
| MVP público | Recorte aprovado completo, tutorial, responsividade, segurança, performance, backups e correções | Critérios técnicos verificados e evidências de diversão/retenção; sem monetização nem temporadas |

A sequência é aprovada; composição detalhada e critérios de saída são recomendações.

**D-341 (17/12/2026).** Por ora não haverá beta convidada nem validação com jogadores externos. Alpha e Beta passam a ser marcos internos de desenvolvimento. Os critérios que dependiam de jogadores convidados ou de população real são substituídos por testes automatizados, simulações reproduzíveis e revisão interna das capturas e dos fluxos. Métricas de retenção e uso só fazem sentido com jogadores e ficam para quando houver usuários. A validação com jogadores poderá voltar ao plano por decisão futura, sem data.

Infraestrutura inicial: stack base TypeScript, Vue/Vite/Tailwind/Pinia/Phaser, NestJS/Fastify, Drizzle, PostgreSQL, Zod, pnpm, Vitest/Playwright, Docker/Nginx. R2/CDN, Redis, BullMQ, Piscina e Socket.IO conforme necessidade e benchmarks. REST e polling moderado como proposta inicial; processamento idle em lotes limitados, sem processo individual contínuo; sincronização autoritativa e idempotente.

### 14D.6. Validação e riscos

Metas internas experimentais, não benchmarks ou compromissos: tutorial ≥80%, retenção D1 ≥40%, D7 ≥20%, D30 ≥10%, uso semanal do PvP por elegíveis ≥50%, uso dos três personagens por elegíveis ≥70%, participação semanal no mercado por elegíveis ≥30%, empates PvP <5%. Definir denominadores, coortes, eventos mínimos e critérios de elegibilidade antes da medição. Não bloquear lançamento apenas por falta de maturação de uma coorte D30 sem definir janela de avaliação. Testar determinismo, invariantes, reconciliação offline idempotente, compra concorrente sem duplicação, liquidação Elo/tentativas, segurança do servidor, restauração de backups, viabilidade solo, matchmaking e carga. Sem testes ou implementação efetuados nesta etapa.

Riscos principais: escopo ainda elevado para MVP (avaliação qualitativa anterior 9/10); baixa diversidade de ativas; ranking contínuo estagnado; mundo limitado frente a níveis infinitos; mercado com baixa liquidez inicial; custo de arte e calibração. Reduzir variedade de conteúdo e reutilizar componentes, não comprometer integridade do motor, da economia ou da arena. Não transformar a visão de longo prazo em infraestrutura antecipada. Monetização permanece completamente fora do planejamento e da implementação atuais.

**Etapas subsequentes:** modelagem de dados e arquitetura consolidadas na seção 14E; contratos TypeScript na seção 14F. Próximo marco: implementação do Game Engine. Calibração e seleção final das habilidades continuam pendentes.

## 14E. Modelagem de dados e arquitetura dos módulos — consolidado

Aprovadas em 28/11/2026 as 20 decisões D-248 a D-267. Esta seção consolida a direção arquitetural, não uma migration executável nem um schema físico definitivo. O detalhamento abaixo é referência técnica para implementação incremental; não altera regras de gameplay anteriormente aprovadas.

### 14E.1. Decisões aprovadas

| ID | Tema | Definição |
| --- | --- | --- |
| D-248 | Arquitetura backend | Monólito modular simplificado. |
| D-249 | Definições do jogo | Game Content tipado e versionado no repositório. |
| D-250 | Identificadores persistentes | UUID v7. |
| D-251 | Autenticação inicial | E-mail e senha. |
| D-252 | Exclusão de personagens | Exclusão lógica. |
| D-253 | Atributos derivados | Calculados pelo Game Engine. |
| D-254 | Inventário | Separar itens empilháveis e equipamentos individuais. |
| D-255 | Configurações de personagens | Uma build PvE e uma build PvP. |
| D-256 | Atividades idle | Modelo unificado por tipo de atividade. |
| D-257 | Equipes PvE | Representadas pelos participantes da atividade. |
| D-258 | Alteração de build durante atividades | Reconciliar e encerrar antes da alteração. |
| D-259 | Materiais e consumíveis | Reservas por atividade. |
| D-260 | Itens anunciados no marketplace | Custódia até venda ou cancelamento. |
| D-261 | Auditoria econômica | Saldo persistente e histórico de movimentações. |
| D-262 | Persistência de farming | Checkpoints e resultados agregados. |
| D-263 | Persistência do PvP | Snapshots imutáveis, resultados e eventos compactos. |
| D-264 | Partidas ranqueadas concorrentes por conta | Não permitir inicialmente. |
| D-265 | Versionamento de atividades | Manter versão inicial até o encerramento. |
| D-266 | Concorrência e idempotência | Transações, locks, revisões e chaves idempotentes. |
| D-267 | Evolução do schema | Migrations incrementais conforme os marcos. |

### 14E.2. Limites dos domínios e contratos

- Game Content: definições estáticas tipadas de classes, habilidades, equipamentos, itens, monstros, encontros, loot, regiões/localidades, dungeons, profissões, receitas, missões e parâmetros. Identificadores textuais estáveis para definições; referências validadas em CI e antes de deploy. Não reutilizar identificadores removidos; manter compatibilidade com instâncias e versões históricas. Catálogo administrativo no banco não faz parte da direção inicial.
- Game Engine: lógica TypeScript pura, recebe definições e snapshots, calcula atributos, eventos e resultados sem dependências de NestJS, banco, relógio de parede ou Phaser. Estado transitório em memória. Simulador CLI e testes consomem o mesmo motor. Dados públicos são projetados via contratos; não exportar estratégias privadas, sementes ou conteúdo exclusivamente servidor ao cliente.
- NestJS: monólito modular, serviços de aplicação orquestram autorização, transações, persistência e versões. Módulos candidatos: auth, accounts, characters, skills, inventory, equipment, activities, combat, world, professions, crafting, economy, marketplace, arena, rankings, quests e achievements. Sem microserviços, Event Sourcing ou CQRS completo como requisito. Compartilhar contexto transacional quando operações cruzam módulos, sem dependências circulares ou acesso arbitrário às tabelas alheias.
- PostgreSQL: fonte autoritativa do estado persistente. Redis e filas são opcionais e não substituem integridade de transações. Migrations Drizzle incrementais; convenções propostas: inglês, snake_case, plural, timestamptz em UTC, bigint para ouro e XP, integer para níveis com limites técnicos explícitos, pontos-base para probabilidades e JSONB validado/versionado para estruturas flexíveis. UUID v7 para IDs persistentes individuais; chaves compostas são adequadas a tabelas de associação. Serializar bigint como string decimal nos contratos JSON quando necessário. Geração UUID v7 e suporte da versão de PostgreSQL/Drizzle serão verificados na implementação.

### 14E.3. Entidades candidatas e invariantes

Os campos abaixo são conceituais; tipos, índices, FKs, enums, precisão, políticas de retenção e nomes finais dependem dos contratos e migrations de cada marco. Identificadores `*_id` persistentes usam UUID v7 quando aplicável; referências a definições usam IDs textuais. Restrições entre registros exigem FKs compostas, constraints ou validações transacionais, não apenas CHECK sobre uma linha.

| Entidade | Campos principais propostos | Invariante / responsabilidade |
| --- | --- | --- |
| `accounts` | id, email, password_hash, username, status, email_verified_at, created_at, updated_at | E-mail e username únicos conforme política de normalização; autenticação por e-mail e senha. |
| `account_sessions` | id, account_id, refresh_token_hash, expires_at, revoked_at, created_at | Sessões revogáveis; Argon2id e tokens curtos/refresh rotativo são propostas de segurança. |
| `characters` | id, account_id, class_id, slot, name, level, experience, created_at, updated_at, deleted_at | Slot 1–3; índices únicos parciais de conta+slot e conta+classe para não excluídos; nível ≥1, XP ≥0. |
| `character_attributes` | character_id, allocated_strength, allocated_intelligence, allocated_vitality, allocated_agility, allocated_spirit | Somente pontos manuais persistidos; crescimento automático e secundários calculados pelo motor; somatório não excede pontos adquiridos. |
| `character_resources` | character_id, current_hp, current_mp, updated_at | Estado PvE fora de atividade; checkpoint ativo é autoridade durante atividade; PvP independente. |
| `character_skills` | character_id, skill_id, rank, learned_at | Chave composta; rank 1–5, classe e pontos válidos. |
| `character_builds` | id, character_id, mode, revision, updated_at | Único por personagem+modo (pve/pvp). |
| `character_build_skills` | build_id, skill_id, slot, priority, condition | Slots únicos, habilidades aprendidas e compatíveis; condições declarativas validadas; prioridades das ativas na mesma lista. |
| `inventory_stacks` | account_id, item_definition_id, quantity, updated_at | Chave composta, estoque não negativo. Definir semântica de saldo disponível vs reservado explicitamente. |
| `equipment_instances` | id, account_id, equipment_definition_id, definition_version, rarity, enhancement_level, affixes, is_favorite, status, created_at | Instância única, propriedade verificável; persistir modificadores sorteados; aprimoramento 0–10. |
| `character_equipment` | character_id, slot, equipment_instance_id, equipped_at | PK personagem+slot; equipamento único globalmente entre slots; validar mesma conta, classe, nível, mão secundária e custódia. |
| `activities` | id, account_id, type, location_id, status, started_at, expires_at, processed_until, rules_version, content_version, seed, revision, parameters, checkpoint, finished_at | Modelo unificado, cursor monotônico, versão fixa e checkpoint retomável. |
| `activity_participants` | activity_id, character_id, position, released_at | Índice parcial único por personagem não liberado; todos da mesma conta; cardinalidade 1 ou 3 conforme tipo. |
| `activity_settlements` | id, activity_id, sequence, period_start, period_end, summary, created_at | Único atividade+sequência; sem sobreposição de períodos; efeitos e cursor na mesma transação. |
| `character_professions` | character_id, profession_id, level, experience | XP e nível individuais; chave composta. |
| `account_recipes` | account_id, recipe_id, learned_at | Conhecimento compartilhado pela conta; chave composta. |
| `crafting_jobs` | id, activity_id, recipe_id, recipe_version, quantity, completed_quantity, queue_position, status | Fila com ordem única; progresso não excede quantidade planejada. |
| `inventory_reservations` | id, account_id, activity_id, item_definition_id, quantity, status | Reserva de material/consumível; instâncias individuais exigem identificação e exclusividade próprias. |
| `account_wallets` | account_id, gold_balance, updated_at | Ouro inteiro, saldo não negativo. |
| `wallet_transactions` | id, account_id, operation_id, amount, balance_after, reason, reference_id, created_at | Histórico auditável, valores assinados, gravação atômica com saldo. |
| `inventory_movements` | id, operation_id, account_id, item_definition_id ou equipment_instance_id, quantity, reason, reference_id, created_at | Auditoria de criação, transferência, consumo, custódia e devolução; sem duplicação. |
| `market_listings` | id, seller_account_id, equipment_instance_id ou item_definition_id, quantity, unit_price, status, created_at, sold_at | Exatamente um tipo de item; equipamento quantidade 1; custódia exclusiva e preço positivo; saldo remanescente de materiais. |
| `market_transactions` | id, listing_id, seller_account_id, buyer_account_id, quantity, gross_amount, fee_amount, net_amount, created_at | Débito, crédito, taxa e entrega atômicos; gross = net + fee. |
| `account_unlocked_regions`, `account_bestiary`, `account_quests` | account_id, definition_id, progress/status | Progresso por conta, requisitos individuais por atividade; bestiário conforme prioridade do MVP. |
| `account_achievements`, `account_titles`, `account_emblems` | account_id, definition_id, acquired_at | Concessão única e idempotente; títulos/emblemas competitivos iniciais, sem temporadas no MVP. |
| `arena_ratings` | account_id, rating, peak_rating, wins, losses, draws, updated_at | Elo e contadores atualizados atomicamente; divisão derivada. |
| `arena_tickets` | account_id, available_tickets, next_regeneration_at, updated_at | Capacidade 12, uma tentativa a cada 2h, regeneração sob demanda. |
| `arena_configurations` | account_id, front_character_id, middle_character_id, back_character_id, revision, updated_at | Trio distinto, mesma conta, uma configuração ofensiva/defensiva; referencia builds PvP e equipamentos reais. |
| `arena_matches` | id, challenger_account_id, defender_account_id, mode, status, winner, seed, rules_version, content_version, duration_ms, started_at, finished_at | Um resultado oficial; nenhum Elo/XP/recompensa/tentativa no treinamento. |
| `arena_match_participants` | match_id, account_id, side, rating_before, rating_after, combat_power, snapshot | Snapshots imutáveis por partida, não reutilizáveis como defesa atual. |
| `arena_rating_history` | id, match_id, account_id, previous_rating, new_rating, rating_delta, created_at | Único partida+conta; atualização conjunta dos dois jogadores. |
| `idempotency_keys` | account_id, key, operation_type, request_hash, result_reference, created_at, expires_at | Chave única em escopo definido; mesma chave com payload diferente rejeitada. |

### 14E.4. Atividades, checkpoints e reservas

Tipos: solo_combat, party_combat, gathering, crafting e dungeon. Desde D-290, party_combat não aceita novos inícios; o trio atua em dungeons. Solo/coleta/crafting têm um participante; party_combat e dungeon têm três. Não há entidade permanente de equipe PvE no MVP. Um personagem não pode ocupar mais de uma atividade produtiva. A arena permanece independente. O prazo de 12h não é renovado por consultas ou reconciliações passivas.

Fluxo proposto: (1) ler checkpoint, cursor, revisão, versões e reservas; (2) determinar limite elegível pelo mínimo entre horário autoritativo, expiração e interrupção; (3) simular lote limitado fora da transação de escrita; (4) bloquear registros relevantes e conferir revisões de todas as dependências mutáveis; (5) aplicar XP, ouro, loot e consumos e gravar settlement; (6) atualizar checkpoint e cursor; (7) commit único. Resultado obsoleto é descartado e recalculado; uma falha não gera recompensas parciais. O estado do gerador aleatório, relógio virtual, encontro, recursos, efeitos e recargas deve permitir retomar no mesmo instante. Exigir equivalência entre simulação em lote único e segmentada para os mesmos inputs e horizonte. Evitar logs completos de farming e processamentos sem progresso.

Estados candidatos: running, stopping, completed, expired, cancelled. Fixar um instante de parada persistente (`stop_requested_at` ou equivalente) para que a liquidação não avance indefinidamente; expiração não libera participantes antes da liquidação. Erro técnico não equivale a derrota. D-286 define o tratamento do encontro incompleto e a renovação manual. Limites de processamento e outras transições definitivas permanecem pendentes.

Mudanças manuais que afetem uma atividade (atributos, equipamentos, aprimoramento, habilidades e estratégia PvE) exigem reconciliação e encerramento prévios. Em trio, encerrar a atividade dos três. Mudanças exclusivamente PvP que não alteram o estado produtivo não devem interromper o PvE. Progressão natural obtida dentro da própria atividade deve ser tratada pelo motor na linha do tempo, sem cancelar automaticamente a atividade. Ação explícita de equipar e reiniciar pode simplificar a interface, mas não dispensa validações, nem permite renovação automática. Política de HP/MP, cancelamento e recuperação ao reiniciar deve evitar abusos.

Reservas por atividade separam recursos disponíveis de comprometidos. Proposta: debitar disponibilidade ao reservar, consumir do saldo reservado e devolver apenas o saldo restante no encerramento. A mesma instância de equipamento não pode ser simultaneamente equipada, reservada como ingrediente e anunciada. Reservar também consumíveis de combate para garantir concorrência e reprodutibilidade; definir reposição e consumo durante a atividade. A conta continua dona dos itens enquanto reservados/custodiados; não há vinculação permanente. Definir ordem e disponibilidade de recompensas produzidas por atividades paralelas que ainda não foram reconciliadas.

### 14E.5. Economia e marketplace

Saldo atual e histórico de movimentações coexistem (sem Event Sourcing). Histórico auditável de todas as operações relevantes, inclusive reservas, transferências, taxas e consumo; agrupar lançamentos por operação e conferir invariantes. Custódia exclui o item da disponibilidade até venda/cancelamento. Compras parciais de materiais, arredondamento da taxa, expiração de anúncio e política para auto-compra são pontos de detalhamento. Compra deve bloquear anúncio e contas em ordem consistente, revalidar estoque/preço/saldo, debitar comprador, creditar vendedor, remover taxa, entregar item e atualizar histórico/anúncio em uma transação. Sem saldo negativo ou duplicação. Monitoramento econômico avançado segue postergado.

### 14E.6. Arena e versionamento

Ranking contínuo no MVP, sem tabelas/jobs sazonais obrigatórios. Uma partida ranqueada em processamento por conta, seja desafiante ou defensora. Proposta: reservar ambos os participantes e a tentativa em transação curta, com exclusividade persistente (por exemplo, tabela de reservas com chave única por conta), simular fora da transação e liquidar Elo, resultado e histórico conjuntamente. Não manter locks SQL abertos durante a simulação. Prever lease/recuperação de partidas abandonadas, política de reembolso de tentativa e retomada idempotente. Sem adversário elegível, recomendar não consumir tentativa. Limite defensivo ainda pendente e deve comportar demanda de 12 ataques/dia por jogador ativo. Treinamento separado do Elo e das reservas ranqueadas, com limites técnicos de abuso.

Capturar snapshots atuais e consistentes de ambos os trios, reconciliando XP/progresso idle relevante antes da captura, sem encerrar ou renovar atividades por causa da arena. Seleção de candidatos e reconciliação devem ter custo limitado; revalidar versões e elegibilidade na reserva final. Snapshot inclui atributos, equipamentos e habilidades, posições, estratégias e regras. Mudanças posteriores não alteram uma partida em andamento; nova partida jamais usa equipamento vendido por causa de snapshot antigo. API pública usa projeção autorizada; replays podem revelar indiretamente escolhas estratégicas.

Fixar versão de conteúdo e regras até encerramento da atividade, inclusive se deploy ocorrer durante o período offline. A expiração limita produção, não a idade do checkpoint pendente: uma atividade de 12h pode ficar sem reconciliação por dias. Manter artefatos/implementações compatíveis enquanto houver atividades pendentes e conforme janela de replay, ou liquidar controladamente antes de retirar versão, com política explícita para correções emergenciais. Um número de versão sozinho não reproduz uma partida. Persistir resultado oficial e eventos compactos do PvP; JSONB inicialmente como proposta, R2 se necessário. Guardar também versão de schema do snapshot/checkpoint, regras de PRNG e ordenação de eventos; não expor material secreto a clientes. Farming utiliza apenas agregados e checkpoints, relatórios detalhados de conteúdos selecionados conforme escopo.

### 14E.7. Concorrência, integridade e exclusão

Usar transações PostgreSQL, row locks, revisões otimistas e chaves idempotentes em conjunto. Revalidar as dependências relevantes, inclusive reservas e propriedade de itens, e não somente a revisão da atividade. Ordenar locks de múltiplas contas de modo determinístico, prever retries de deadlock/conflito e operação idempotente com chave vinculada ao payload. Identificadores de negócio únicos (settlement, partida, concessão) devem impedir duplicação mesmo após expirar a chave HTTP. Não tratar UUID v7 como autorização ou fonte do relógio oficial.

Exclusão lógica não implica restauração: personagem excluído não é jogável e libera slot/classe após encerramento das atividades e tratamento de referências. Proposta: desequipar e preservar bens da conta, resolver reservas e remover elegibilidade PvP, mantendo histórico. Detalhar exclusão enquanto partida está em processamento, nomes e dados pessoais, confirmação e política de retenção. Testar regras de propriedade, cross-account, saldo/estoque não negativo, ausência de consumo duplo, concorrência entre dispositivos, recuperação de crash e equivalência de checkpoint.

### 14E.8. Implementação incremental, riscos e pendências

| Marco | Persistência e implementação previstas (proposta) |
| --- | --- |
| Game Engine | Sem banco: tipos, conteúdo, fórmulas, fila de eventos, PRNG, simulador CLI e testes. |
| Vertical Slice | Contas, personagens, atributos, inventário, equipamentos, atividades, checkpoints, saldo e auditoria mínima. |
| Alpha | Habilidades/builds completas, dungeons e treino PvP. |
| Beta | Profissões/crafting, marketplace, arena ranqueada e rankings. |
| MVP público | Testes de concorrência, carga, integridade e restauração; calibração, segurança e estabilidade. |

Riscos centrais: reconciliação retroativa, consumo concorrente, versão antiga indisponível, snapshot stale, reserva de arena abandonada e acoplamento entre módulos. Recomendações acima são detalhamento técnico, não decisões adicionais. Pendências: implementação dos contratos e validação da serialização (diretrizes consolidadas na seção 14F), representação numérica detalhada do motor, schema físico e índices, política de checkpoints/encerramento/renovação, recuperação de falhas, parâmetros do Elo e matchmaking, reserva/consumo de recursos, migração de versões, retenção e privacidade de replays, autenticação segura e testes de carga. Nenhum schema, migration, motor ou benchmark foi implementado nesta etapa.

**Etapa subsequente:** diretrizes dos contratos TypeScript consolidadas na seção 14F. Priorizar os contratos necessários ao Marco 1 e inicializar o monorepo para implementação incremental. Monetização permanece fora do escopo.

## 14F. Contratos e interfaces TypeScript — diretrizes consolidadas

Aprovadas em 28/11/2026 as 18 diretrizes D-268 a D-285. Esta seção encerra a etapa de planejamento conceitual e arquitetural. Os contratos concretos são referências iniciais evolutivas; não constituem implementação funcional nem aprovação de coeficientes experimentais.

### 14F.1. Diretrizes aprovadas

| ID | Diretriz |
| --- | --- |
| D-268 | Separação entre tipos internos e contratos públicos. |
| D-269 | Game Engine recebe regras e conteúdo por parâmetros. |
| D-270 | TypeScript com configurações estritas. |
| D-271 | Tempo virtual em milissegundos inteiros. |
| D-272 | Probabilidades e modificadores percentuais em pontos-base. |
| D-273 | BigInt para dados persistentes e strings decimais na serialização. |
| D-274 | Definições e snapshots imutáveis. |
| D-275 | Efeitos declarativos através de discriminated unions. |
| D-276 | Ordem padronizada de aplicação de modificadores. |
| D-277 | Habilidades ativas e passivas com estruturas distintas. |
| D-278 | Prioridade representada pela ordem das habilidades. |
| D-279 | Contratos distintos de simulação PvE e PvP. |
| D-280 | Personagens e monstros compartilhando o motor. |
| D-281 | Fila de eventos com ordenação determinística. |
| D-282 | Gerador pseudoaleatório próprio e serializável. |
| D-283 | Equivalência entre processamento contínuo e segmentado. |
| D-284 | Versionamento de motor, conteúdo e schemas. |
| D-285 | Inicialização somente dos pacotes necessários ao Game Engine. |

### 14F.2. Fronteiras dos pacotes

| Pacote | Responsabilidade |
| --- | --- |
| `game-types` | Tipos internos do domínio, sem dependência de frameworks. |
| `game-content` | Definições e coeficientes versionados; conteúdo privado não exposto integralmente ao cliente. |
| `game-engine` | Regras puras, simulação e cálculos; recebe regras e conteúdo por parâmetros. |
| `apps/simulator` | CLI para cenários, experimentos, relatórios e balanceamento. |
| `contracts` | DTOs públicos e validação Zod nas fronteiras, quando houver API. |
| `game-utils` / `assets` | Introduzir conforme necessidade; funções puras e recursos gráficos/sonoros, respectivamente. |

Dependências iniciais: engine e content dependem dos tipos; CLI utiliza engine e content. Não importar NestJS, Drizzle, PostgreSQL, Redis, Vue ou Phaser no motor. API e workers orquestrarão o motor posteriormente. Frontend consome apenas contratos e dados públicos; não importa engine ou conteúdo privado. Evitar dependências circulares e abstrações prematuras.

### 14F.3. Representação, validação e imutabilidade

- TypeScript estrito; recomendação de configuração: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`.
- Nomes em inglês, propriedades camelCase e persistência snake_case. UUID v7 e IDs de conteúdo estáveis representados por strings. Tempo virtual em milissegundos inteiros; relógio real fornecido pela orquestração, nunca consultado implicitamente pelo motor.
- Probabilidades e percentuais em BPS (10.000 = 100%); multiplicadores podem superar 10.000 e modificadores podem ser negativos conforme a regra. Distinguir alteração absoluta em BPS de bônus relativo sobre uma taxa. Validar faixa por unidade e contexto.
- Ouro, XP e quantidades persistentes em BigInt quando aplicável; strings decimais canônicas nos contratos JSON. Valores de combate inteiros em faixa segura de `number` como proposta inicial; validar também intermediários, arredondamento, overflow e resíduos fracionários. Não converter BigInt para number sem verificar limites. Limites técnicos não equivalem a limites de progressão do design.
- Definições e snapshots imutáveis; `readonly` é proteção estática, não garantia de imutabilidade em runtime. Motor possui estado interno próprio e não modifica entradas. Validar dados externos e referências de conteúdo; tipos estáticos não substituem validação runtime.

### 14F.4. Contratos de referência

| Contrato | Finalidade |
| --- | --- |
| `PrimaryStats`, `SecondaryStats` | Cinco primários e doze secundários aprovados; precisão e multiplicador crítico são regras, não atributos acumuláveis independentes. |
| `CharacterDefinition` | Classe, bases, crescimento e três especializações. |
| `EquipmentDefinition`, `EquipmentSnapshot`, `StatModifier` | Definições, instâncias e bônus efetivos, absolutos ou percentuais. |
| `SkillDefinition`, `SkillRankDefinition`, `PassiveRule`, `EffectDefinition` | Ativas e passivas com estruturas distintas; cinco ranks; efeitos declarativos discriminados. |
| `CombatBuild`, `SkillCondition` | Até quatro ativas e duas passivas. Lista ordenada de ações e condições predefinidas compatíveis. |
| `CharacterSnapshot`, `MonsterSnapshot`, `CombatantSnapshot` | Entradas imutáveis com atributos, recursos, posição, arma, habilidades e dados necessários; mesmo motor para personagens e monstros. |
| `SimulationInput`, `SimulationResult`, `CombatOutcome` | União discriminada PvE solo/trio com orçamento de consumíveis; PvP trio/trio sem consumíveis. Resultado de jogo separado de falha técnica. |
| `CombatState`, `ScheduledEvent`, `CombatEvent` | Estado de execução, fila temporal e eventos de relatório/replay. |
| `CombatCheckpoint`, `ActivityCheckpoint`, `RandomState` | Retomada determinística de combate/atividade e PRNG. |
| `VersionRef`, `GameRules`, `CombatContent`, `SimulationOptions` | Versões, regras e conteúdo injetados e opções de rastreamento. |
| `GameEngine` | Entrada principal `simulate(input, rules, content, options)`; avanço parcial/retomada a detalhar por testes. |

Arquivo acompanhante: `medieval-rpg-game-contracts-v0.19-proposta.ts`. Mantido como referência técnica, não schema final. Verificado nesta consolidação com TypeScript 5.8.3, `--noEmit --strict --noUncheckedIndexedAccess --exactOptionalPropertyTypes --target ES2022`, sem erros de compilação. Nenhuma garantia de comportamento decorre dessa checagem. Schemas Zod, fórmulas, execução de efeitos, fluxo idle e regras completas não estão implementados nesse arquivo.

### 14F.5. Ordem de cálculo e efeitos

Sequência de referência para padronização: bases da classe → crescimento automático → pontos livres → modificadores primários absolutos → percentuais primários → cálculo dos secundários → modificadores secundários absolutos e percentuais → efeitos temporários → limites globais. Detalhar a posição de passivas, agregação de bônus, recálculo de secundários sob efeitos primários e política de HP/MP quando máximos mudam. Não reaplicar bônus de equipamentos já incluídos em snapshots. Valores numéricos permanecem experimentais.

Efeitos reutilizáveis (dano, cura, barreira, modificadores, controle, periódico, dissipação, interrupção) por discriminated unions; evoluir o catálogo conforme necessidades reais. As ativas compartilham a lista de prioridade; passivas têm regras próprias. Validar classe, rank, slots, requisitos de armas e condições. Prever limites de encadeamento de gatilhos. Requisitos de alvo, efeitos de provocação, empilhamento, resistência e demais detalhes serão refinados durante a implementação; não assumir que os tipos candidatos cobrem todas as 60 habilidades.

### 14F.6. Eventos, aleatoriedade, checkpoints e versões

- Fila por instante virtual e regra determinística de desempate; sequência estável. Política para eventos simultâneos ainda pendente, com testes espelhados para evitar viés de lado. Não usar timers reais ou frames como relógio do motor.
- PRNG próprio, inicializado por semente e com estado serializável; algoritmo a escolher durante a implementação. Recomenda-se separar streams de combate, loot e outros sorteios quando necessário. Rastreamento e logging não devem consumir aleatoriedade nem alterar o resultado.
- Checkpoint deve preservar relógio, sequência, fila, RNG, HP/MP, recargas, conjurações, efeitos, resíduos fracionários, consumíveis reservados, progresso intermediário e fase da atividade. Detalhes de crafting, profissão e dungeon evoluem nos marcos correspondentes. Separar estado temporário de resultados já liquidados.
- Equivalência obrigatória entre execução contínua e segmentada para entradas, versões, recursos, semente e intervenções equivalentes. Testar também corte no mesmo instante de eventos, serialização/restauração, ausência de duplicação de recompensas e invariância ao nível de rastreamento.
- `engineVersion`, `contentVersion` e `schemaVersion` identificam componentes compatíveis; regras devem pertencer ao conjunto versionado correto. Preservar artefatos necessários às atividades pendentes (inclusive expiradas sem liquidação) e replays segundo política futura. Falta de versão ou limite técnico gera erro recuperável, não derrota.

### 14F.7. Encerramento do planejamento e entrada na implementação

Planejamento estrutural encerrado na versão 0.19.0, com 285 registros históricos. Decisões futuras devem ser motivadas por implementação, testes, simulações ou requisitos comprovados. Não confundir encerramento do planejamento com conclusão do jogo ou de todo o balanceamento.

Ordem recomendada para o Marco 1: inicializar workspace pnpm e TypeScript estrito; tipos e fixtures mínimas; fórmulas experimentais e testes; PRNG serializável; fila de eventos; combate básico; efeitos/habilidades iniciais; simulador CLI; testes de determinismo, invariantes e regressão. Guerreiro, Mago e Clérigo como referências iniciais, sem reduzir as seis classes do MVP público. Usar Vitest e evitar backend, frontend, banco e serviços externos neste marco. Preparar AGENTS.md e plano incremental como próximos artefatos recomendados, não entregues nesta consolidação.

Marco 2 (Vertical Slice) introduzirá backend, persistência e interface mínima; Alpha, Beta e MVP público seguem seção 14D. Permanecem pendentes os coeficientes finais, política de simultaneidade, algoritmo PRNG, contratos de retomada, seleção final das 60 habilidades, schemas físicos, assets, parâmetros de matchmaking e demais detalhes indicados no roadmap. Monetização e temporadas continuam fora do MVP; não antecipar infraestrutura dessas funcionalidades.

## 15. Referências para game design

Referências discutidas, sem compromisso de reproduzir suas mecânicas:

| Jogo | Aspectos de interesse |
| --- | --- |
| Melvor Idle | Progressão de habilidades, coleta e crafting |
| IdleOn | Identidade pixel art, classes e progressão idle |
| Old School RuneScape | Economia, habilidades e liberdade de progressão |
| Shakes & Fidget | Arenas, rankings e retenção competitiva |
| Poke Idle | Combate automatizado, simplicidade e incentivo competitivo |
| Warspear Online | Perspectiva superior oblíqua em pixel art e cenários tilemaps (D-051) |
| World of Warcraft | Tom de fantasia heroica, peso das armaduras e silhuetas dos combatentes (D-302) |

## 16. Roadmap de definição e implementação

- [x] Definir stack tecnológica e direção arquitetural.
- [x] Definir conceito e identidade principal do jogo; detalhamento dos diferenciais permanece em evolução.
- [x] Definir a direção do core gameplay loop e as formações solo/trio.
- [x] Definir equipe de aventureiros e classes fixas como modelo de personagens.
- [x] Definir limite de personagens, disponibilidade dos slots, progressão individual e restrição de classes na equipe.
- [x] Definir seis classes iniciais, papéis flexíveis, caminhos combináveis, slots de habilidades, condições configuráveis, profissões independentes, unicidade de classe na criação e regra de exclusão/recriação.
- [x] Definir cinco atributos primários (STR, INT, VIT, AGI e SPI), com Força aplicada a dano físico corpo a corpo e à distância.
- [x] Definir regras gerais de progressão: nível sem limite, curva polinomial, pontos de atributos/habilidades, aprimoramento até 5, redefinição paga, profissões individuais, endgame horizontal e atividade de 12 horas com eficiência offline de 100%.
- [x] Definir modelo geral do motor de combate e direção visual inspirada em Warspear Online.
- [x] Definir regras gerais de equipamentos, itens, raridades e loot (seção 11).
- [ ] Detalhar catálogo, slots específicos, modificadores, conjuntos, chances de drop e aprimoramento e regras de reciclagem.
- [x] Definir distribuição automática de atributos por classe e princípios de fórmulas, simplificação dos secundários e dimensões do poder de combate (seção 9.10).
- [x] Aprovar lista de 12 atributos secundários (seção 9.10.1).
- [ ] Detalhar fórmulas, parâmetros de XP, coeficientes e limites; simular e calibrar o balanceamento.
- [x] Definir estrutura de habilidades e especializações, catálogo de 72, maximização integral, pontos excedentes, desbloqueio e prioridade (seção 8.6).
- [ ] Selecionar definitivamente as 72 habilidades a partir da referência, detalhar efeitos, requisitos, níveis, custos, recargas e condições de combate.
- [x] Definir estratégia de simulação e balanceamento (seção 14A; D-183 a D-194).
- [ ] Implementar motor compartilhado e CLI, comparar builds e composições, simular sessões idle/economia e calibrar fórmulas e poder de combate.
- [ ] Definir mecanismos de balanceamento de níveis ilimitados, entrada no endgame e regras competitivas para diferenças de nível.
- [ ] Definir fluxo seguro de exclusão/recriação e tratamento de ativos, atividades e histórico.
- [x] Definir idle puro, PvE e PvP assíncrono como direção de jogabilidade.
- [x] Definir independência da arena PvP em relação ao PvE.
- [x] Definir regras gerais do sistema competitivo: arena ranqueada e treinamento, configuração única, poder real, Elo, tentativas, temporadas, rankings e recompensas (seção 14).
- [ ] Detalhar parâmetros de combate e PvP (poder de combate, Elo, matchmaking, limite defensivo, reset parcial, duração máxima, elegibilidade e recompensas).
- [x] Definir economia híbrida como direção.
- [x] Definir inventário e economia compartilhados pela conta.
- [x] Definir regras gerais de profissões, coleta, crafting e economia (seção 12).
- [ ] Detalhar recursos, receitas, produtividade, taxas de mercado, regras de NPCs, sumidouros e prevenção de abusos.
- [ ] Planejar ordens de compra/venda de materiais e monitoramento econômico para fases posteriores.
- [x] Definir direção da auditoria transacional mínima (saldo e histórico de movimentações, seção 14E); implementação pendente.
- [x] Definir fantasia medieval clássica e mapa de regiões desbloqueáveis.
- [x] Definir regras gerais de mundo, regiões, monstros, dungeons e chefes (seção 13).
- [ ] Detalhar catálogo de regiões, localidades e inimigos, parâmetros de desbloqueio, distribuição de encontros, dificuldades, missões e bestiário.
- [ ] Planejar eventos mundiais para fase posterior.
- [x] Definir temporadas futuras de 30 dias com reset parcial do rating; MVP sem temporadas; adiar guildas e torneios.
- [ ] Planejar guildas e torneios para fases posteriores.
- [x] Registrar diretrizes de acesso gratuito e integridade competitiva, sem monetização no escopo atual (seção 14B).
- [ ] Retomar discussão comercial somente em fase futura, após validação; passe exclusivamente cosmético e preços pendentes.
- [x] Definir diretrizes de UI/UX e identidade visual própria (seção 14C; D-209 a D-228).
- [ ] Detalhar fluxos, interfaces, Design System e escopo de assets; validar cena de referência e usabilidade desktop/mobile.
- [x] Delimitar o MVP (seção 14D; D-229 a D-247).
- [ ] Selecionar as 60 habilidades do MVP e as 12 adiadas, validar distribuição e compatibilidade de armas.
- [ ] Detalhar ranking contínuo, títulos e emblemas; introduzir temporadas apenas após o MVP.
- [ ] Detalhar o conteúdo reduzido de regiões, equipamentos, receitas e monstros e critérios dos cinco marcos.
- [x] Consolidar a direção da modelagem de dados e arquitetura dos módulos (seção 14E; D-248 a D-267).
- [x] Consolidar diretrizes e contratos iniciais de referência do Game Engine e Game Content (seção 14F; D-268 a D-285).
- [x] Encerrar a etapa de planejamento estrutural.
- [ ] Preparar AGENTS.md e plano incremental; inicializar monorepo mínimo e implementar o Marco 1.
- [ ] Refinar contratos concretos e validar comportamento durante a implementação.
- [ ] Detalhar schema físico, migrations, regras de negócio e testes de integridade conforme os marcos.
- [ ] Inicializar o projeto e implementar.

**Próximo marco:** inicialização do monorepo mínimo e implementação incremental do Game Engine/CLI antes do backend completo. Preparar AGENTS.md e plano de implementação como apoio. Calibração matemática e detalhamento de interfaces/assets permanecem pendentes; não reabrir planejamento amplo sem evidências. Monetização fora do foco atual.

## 17. Registro de decisões

| ID | Data | Decisão | Status |
| --- | --- | --- | --- |
| D-001 | 27/11/2026 | RPG idle medieval, pixel art, executado no navegador | Consolidada |
| D-002 | 27/11/2026 | Frontend Vue 3 + Vite + Phaser + TypeScript | Consolidada |
| D-003 | 27/11/2026 | Node.js + NestJS em substituição ao Laravel; Go não adotado | Consolidada |
| D-004 | 27/11/2026 | Fastify, Drizzle ORM e PostgreSQL como base do backend | Consolidada |
| D-005 | 27/11/2026 | Monorepo pnpm e monólito modular | Diretriz adotada |
| D-006 | 27/11/2026 | Motor de jogo independente e servidor autoritativo | Diretriz adotada |
| D-007 | 27/11/2026 | Progressão baseada em timestamps | Diretriz adotada |
| D-008 | 27/11/2026 | Introdução gradual de Redis, BullMQ, Piscina e Socket.IO | Diretriz adotada |
| D-009 | 27/11/2026 | Competitividade e builds como identidade principal | Consolidada |
| D-010 | 27/11/2026 | Idle puro, com execução automatizada | Consolidada |
| D-011 | 27/11/2026 | Equipe de aventureiros por jogador | Consolidada |
| D-012 | 27/11/2026 | Classes fixas | Consolidada |
| D-013 | 27/11/2026 | Mapa de regiões desbloqueáveis | Consolidada |
| D-014 | 27/11/2026 | Economia híbrida (NPCs e jogadores) | Consolidada |
| D-015 | 27/11/2026 | PvE e PvP assíncrono | Consolidada |
| D-016 | 27/11/2026 | Fantasia medieval clássica | Consolidada |
| D-017 | 27/11/2026 | Até três personagens ativos simultaneamente | Consolidada |
| D-018 | 27/11/2026 | Limite total de três personagens por conta, sem reservas | Consolidada |
| D-019 | 27/11/2026 | Formações PvE solo ou trio, sem duplas | Consolidada |
| D-020 | 27/11/2026 | Inventário e economia compartilhados pela conta | Consolidada |
| D-021 | 27/11/2026 | Progressão individual por personagem | Consolidada |
| D-022 | 27/11/2026 | Repetição de classes proibida na equipe | Consolidada |
| D-023 | 27/11/2026 | Três slots disponíveis imediatamente | Consolidada |
| D-024 | 27/11/2026 | Atividades idle de combate, coleta e outras atividades | Consolidada |
| D-025 | 27/11/2026 | Arena PvP independente das atividades PvE | Consolidada |
| D-026 | 27/11/2026 | Seis classes iniciais | Consolidada |
| D-027 | 27/11/2026 | Catálogo: Guerreiro, Arqueiro, Mago, Ladino, Clérigo e Paladino | Consolidada |
| D-028 | 27/11/2026 | Papéis de combate flexíveis e não obrigatórios | Consolidada |
| D-029 | 27/11/2026 | Três caminhos de habilidades combináveis por classe | Consolidada |
| D-030 | 27/11/2026 | Três habilidades ativas, duas passivas e uma suprema equipáveis por personagem | Substituída por D-351 |
| D-031 | 27/11/2026 | Condições de combate configuráveis pelo jogador | Consolidada |
| D-032 | 27/11/2026 | Profissões independentes das classes | Consolidada |
| D-033 | 27/11/2026 | Alteração de classe somente por exclusão e recriação do personagem | Consolidada |
| D-034 | 27/11/2026 | Unicidade de classe exigida na criação dos personagens da conta; complementa D-022 | Consolidada |
| D-035 | 27/11/2026 | Cinco atributos primários: Força, Inteligência, Vitalidade, Agilidade e Espírito; sem Destreza | Consolidada |
| D-036 | 27/11/2026 | Força representa poder ofensivo físico corpo a corpo e à distância | Consolidada |
| D-037 | 27/11/2026 | Nível de combate sem limite máximo inicial | Consolidada |
| D-038 | 27/11/2026 | Curva de experiência polinomial crescente | Consolidada |
| D-039 | 27/11/2026 | Distribuição de atributos híbrida: automática por classe e manual | Consolidada |
| D-040 | 27/11/2026 | Cinco pontos automáticos de atributos por nível ganho | Consolidada |
| D-041 | 27/11/2026 | Dois pontos livres de atributos por nível ganho | Consolidada |
| D-042 | 27/11/2026 | Um ponto de habilidade por nível ganho | Substituída por D-351 |
| D-043 | 27/11/2026 | Desbloqueio e aprimoramento de habilidades por pontos | Consolidada |
| D-044 | 27/11/2026 | Nível máximo de cinco por habilidade | Consolidada |
| D-045 | 27/11/2026 | Redefinição de atributos e habilidades mediante moedas do jogo | Consolidada |
| D-046 | 27/11/2026 | Progressão profissional individual por personagem e independente do combate | Consolidada |
| D-047 | 27/11/2026 | Endgame predominantemente horizontal | Consolidada |
| D-048 | 27/11/2026 | Eficiência offline de 100% em relação à atividade equivalente online | Consolidada |
| D-049 | 27/11/2026 | Limite de atividade ininterrupta de 12 horas | Consolidada |
| D-050 | 27/11/2026 | Modelo de combate: Tempo contínuo baseado em eventos; avançar relógio virtual até a próxima ação relevante. | Consolidada |
| D-051 | 27/11/2026 | Direção visual: Warspear Online como referência; pixel art 2D, perspectiva superior oblíqua (top-down em três quartos), cenários tilemaps. Substitui a proposta de perspectiva lateral. | Consolidada |
| D-052 | 27/11/2026 | Movimentação: Automática e visual, sem controle manual; não determina o resultado oficial. | Consolidada |
| D-053 | 27/11/2026 | Simulação espacial: Sem colisões físicas, distâncias espaciais ou pathfinding autoritativo inicialmente. | Consolidada |
| D-054 | 27/11/2026 | Posicionamento lógico: Três posições: frontal, intermediária e retaguarda; sem restrições de classe. | Consolidada |
| D-055 | 27/11/2026 | Tipos de dano: Físico, mágico e verdadeiro; verdadeiro ignora defesas física e mágica. | Consolidada |
| D-056 | 27/11/2026 | Subtipos mágicos: Permitidos; catálogo e resistências específicas ainda pendentes. | Consolidada |
| D-057 | 27/11/2026 | Recursos: Vida (HP) e mana (MP) para todas as classes. | Consolidada |
| D-058 | 27/11/2026 | Velocidade e recarga: Velocidade de ataques básicos independente das recargas de habilidades; agilidade não reduz diretamente todas as recargas. | Consolidada |
| D-059 | 27/11/2026 | Estratégias: Uma condição predefinida configurável por habilidade e ordem de prioridade; execução automática. | Consolidada |
| D-060 | 27/11/2026 | Efeitos de status: Positivos, negativos e controle de grupo. | Consolidada |
| D-061 | 27/11/2026 | Controle consecutivo: Resistência progressiva a efeitos de controle repetidos. | Consolidada |
| D-062 | 27/11/2026 | Persistência PvE: Vida e mana persistem entre encontros, com recuperação automática. | Consolidada |
| D-063 | 27/11/2026 | Penalidade por derrota: Tempo de recuperação, sem perda de níveis, XP, equipamentos ou moedas por derrota; sem morte permanente. | Consolidada |
| D-064 | 27/11/2026 | Comportamento após derrota: Configurável pelo jogador. | Consolidada |
| D-065 | 27/11/2026 | Consumíveis automáticos: Permitidos no PvE, com condições e recargas. | Consolidada |
| D-066 | 27/11/2026 | Consumíveis na arena: Proibidos inicialmente. | Consolidada |
| D-067 | 27/11/2026 | Formação PvP: Trio contra trio; arena independente das atividades PvE. | Consolidada |
| D-068 | 27/11/2026 | Motor compartilhado: Mesmo motor PvE e PvP, com conjuntos de regras específicos. | Consolidada |
| D-069 | 27/11/2026 | Duração de batalha: Limitada; duração e critérios ao expirar ainda pendentes. | Consolidada |
| D-070 | 27/11/2026 | Relatórios: Detalhados, para auxiliar diagnóstico de builds e estratégias. | Consolidada |
| D-071 | 27/11/2026 | Replays: Disponíveis para PvP e encontros relevantes; escopo e retenção a definir. | Consolidada |
| D-072 | 27/11/2026 | Aleatoriedade: Sementes controladas pelo servidor e simulação reproduzível com mesmas entradas, versão e semente. | Consolidada |
| D-073 | 27/11/2026 | Representação de equipamentos: Diretriz visual: equipamentos visíveis no personagem quando viável; escopo do MVP pendente. | Diretriz adotada |
| D-074 | 27/11/2026 | Animações direcionais: Diretriz visual: sprites de corpo inteiro com animações direcionais; quantidade de direções e assets pendentes. | Diretriz adotada |
| D-075 | 28/11/2026 | Slots de equipamentos: Oito slots por personagem. | Consolidada |
| D-076 | 28/11/2026 | Restrições de equipamentos: Por classe e nível. | Consolidada |
| D-077 | 28/11/2026 | Raridades: Cinco: Comum, Incomum, Raro, Épico e Lendário. | Consolidada |
| D-078 | 28/11/2026 | Atributos dos equipamentos: Atributos básicos fixos e modificadores aleatórios. | Consolidada |
| D-079 | 28/11/2026 | Equipamentos lendários: Somente atributos superiores; sem efeitos exclusivos de raridade que alterem mecânicas. | Consolidada |
| D-080 | 28/11/2026 | Aprimoramento máximo: +10. | Consolidada |
| D-081 | 28/11/2026 | Sucesso de aprimoramento: Probabilístico, sem perda de nível de aprimoramento. | Consolidada |
| D-082 | 28/11/2026 | Gemas: Introduzir futuramente; fora do escopo inicial. | Consolidada |
| D-083 | 28/11/2026 | Encantamentos: Introduzir futuramente; fora do escopo inicial. | Consolidada |
| D-084 | 28/11/2026 | Conjuntos de equipamentos: Conjuntos de duas a quatro peças. | Consolidada |
| D-085 | 28/11/2026 | Tabelas de loot: Específicas por monstro e atividade. | Consolidada |
| D-086 | 28/11/2026 | Proteção contra azar: Fragmentos para determinados chefes e dungeons. | Consolidada |
| D-087 | 28/11/2026 | Escalonamento de equipamentos: Patamares de poder e requisitos de nível fixos; sem escalonamento dinâmico pelo nível do personagem. | Consolidada |
| D-088 | 28/11/2026 | Comercialização de equipamentos: Livre comercialização, inclusive após equipar; não há vinculação automática à conta por equipar. | Consolidada |
| D-089 | 28/11/2026 | Durabilidade: Sem desgaste de equipamentos. | Consolidada |
| D-090 | 28/11/2026 | Reciclagem: Permitida, inclusive com regras automáticas. | Consolidada |
| D-091 | 28/11/2026 | Equipamentos via crafting: Competitivos, inclusive lendários específicos. | Consolidada |
| D-092 | 28/11/2026 | Recompensas PvP: Predominantemente cosméticas e de reconhecimento. | Consolidada |
| D-093 | 28/11/2026 | Profissões iniciais: Oito: Mineração, Lenhador, Herbologia, Ferraria, Marcenaria, Costura, Joalheria e Alquimia. | Consolidada |
| D-094 | 28/11/2026 | Limite de profissões por personagem: Todas as oito profissões disponíveis; uma atividade produtiva por personagem simultaneamente. | Consolidada |
| D-095 | 28/11/2026 | Nível máximo profissional: Sem limite máximo de design. | Consolidada |
| D-096 | 28/11/2026 | Curva de experiência profissional: Polinomial crescente; parâmetros pendentes. | Consolidada |
| D-097 | 28/11/2026 | Crafting: Atividade idle que ocupa o personagem, não paralela ao combate do mesmo personagem. | Consolidada |
| D-098 | 28/11/2026 | Fila de fabricação: Permitida, respeitando o limite de 12 horas de atividade ininterrupta. | Consolidada |
| D-099 | 28/11/2026 | Raridade dos equipamentos fabricados: Definida pela receita, com modificadores aleatórios. | Consolidada |
| D-100 | 28/11/2026 | Chance de sucesso do crafting: 100%; não altera a regra probabilística de aprimoramento de equipamentos. | Consolidada |
| D-101 | 28/11/2026 | Aquisição de receitas: Níveis profissionais, NPCs, loot e mercado. | Consolidada |
| D-102 | 28/11/2026 | Receitas aprendidas: Compartilhadas pela conta; requisitos profissionais permanecem individuais. | Consolidada |
| D-103 | 28/11/2026 | Ferramentas profissionais: Não implementar; não é uma funcionalidade apenas adiada. | Consolidada |
| D-104 | 28/11/2026 | Moeda econômica: Uma moeda universal: Ouro. | Consolidada |
| D-105 | 28/11/2026 | Mercado de equipamentos: Anúncios com preço fixo. | Consolidada |
| D-106 | 28/11/2026 | Mercado de materiais: Preço fixo inicialmente; ordens de compra e venda futuramente. | Consolidada |
| D-107 | 28/11/2026 | Taxa de mercado: Sim, ajustável conforme balanceamento; percentual a definir. | Consolidada |
| D-108 | 28/11/2026 | Negociação direta entre jogadores: Não inicialmente. | Consolidada |
| D-109 | 28/11/2026 | Comércio com NPCs: Sim, complementar ao mercado entre jogadores. | Consolidada |
| D-110 | 28/11/2026 | Equipamentos como ingredientes de crafting: Sim, em receitas específicas. | Consolidada |
| D-111 | 28/11/2026 | Monitoramento econômico: Introduzir posteriormente; dashboard e indicadores não são requisitos iniciais. | Consolidada |
| D-112 | 28/11/2026 | Estrutura do mundo: Regiões e localidades interconectadas; mundo segmentado. | Consolidada |
| D-113 | 28/11/2026 | Desbloqueio de regiões: Somente nível mínimo; sem exigência de derrotar chefes ou cumprir missões para desbloquear regiões. | Consolidada |
| D-114 | 28/11/2026 | Desbloqueios: Compartilhados pela conta, com requisitos individuais de atividade. | Consolidada |
| D-115 | 28/11/2026 | Localidades de coleta: Requisitos profissionais independentes do combate. | Consolidada |
| D-116 | 28/11/2026 | Mapas de combate: Localidades específicas para solo e trio; sem duplas. | Consolidada |
| D-117 | 28/11/2026 | Categorias de monstros: Comum, Elite e Chefe; sem categoria de minichefe. | Consolidada |
| D-118 | 28/11/2026 | Famílias de monstros: Sim. | Consolidada |
| D-119 | 28/11/2026 | Resistências e vulnerabilidades: Sim, evitando imunidades absolutas. | Consolidada |
| D-120 | 28/11/2026 | Encontros de combate: Individuais por atividade; não compartilhados globalmente. | Consolidada |
| D-121 | 28/11/2026 | Seleção de farming: Somente localidade; sem seleção direta de monstro específico. | Consolidada |
| D-122 | 28/11/2026 | Dungeons: Sequência automatizada de encontros. | Consolidada |
| D-123 | 28/11/2026 | Participantes das dungeons: Exclusivamente trio. | Consolidada |
| D-124 | 28/11/2026 | Chefes: Somente atributos e habilidades superiores; sem fases ou mecânicas exclusivas de chefe inicialmente. | Consolidada |
| D-125 | 28/11/2026 | Acesso a dungeons e chefes: Repetição livre, com itens de acesso em conteúdos especiais; sem limite diário geral. | Consolidada |
| D-126 | 28/11/2026 | Dificuldades de dungeon: Normal, Heroica e Lendária. | Consolidada |
| D-127 | 28/11/2026 | Recursos naturais: Individuais, sem esgotamento global. | Consolidada |
| D-128 | 28/11/2026 | Viagens: Instantâneas e gratuitas entre localidades elegíveis. | Consolidada |
| D-129 | 28/11/2026 | Missões: Progressão, exploração e conquistas. | Consolidada |
| D-130 | 28/11/2026 | Bestiário: Informativo e compartilhado pela conta; sem bônus permanentes de poder por abates. | Consolidada |
| D-131 | 28/11/2026 | Probabilidades de loot: Visíveis ao jogador. | Consolidada |
| D-132 | 28/11/2026 | Eventos mundiais: Implementar futuramente; fora do escopo inicial. | Consolidada |
| D-133 | 28/11/2026 | Escalonamento de monstros: Atributos e níveis fixos; sem escalonamento automático pelo nível do personagem. | Consolidada |
| D-134 | 28/11/2026 | Modalidades iniciais: Arena ranqueada e treinamento. | Consolidada |
| D-135 | 28/11/2026 | Configurações de combate: Uma configuração única de PvP por conta, utilizada tanto na ofensiva quanto na defensiva; independente da estratégia PvE. | Consolidada |
| D-136 | 28/11/2026 | Normalização de atributos: Nenhuma na arena: poder real dos personagens, sem nivelamento artificial. | Consolidada |
| D-137 | 28/11/2026 | Indicador de poder de combate: Sim; fórmula a definir. | Consolidada |
| D-138 | 28/11/2026 | Matchmaking: Rating competitivo como critério principal e poder de combate como auxiliar. | Consolidada |
| D-139 | 28/11/2026 | Seleção de adversários na arena ranqueada: Matchmaking automático. | Consolidada |
| D-140 | 28/11/2026 | Sistema de classificação: Elo; parâmetros a definir. | Consolidada |
| D-141 | 28/11/2026 | Divisões competitivas: Sim, Bronze até Lendário; faixas a definir. | Consolidada |
| D-142 | 28/11/2026 | Quantidade de batalhas ranqueadas: Tentativas regeneradas automaticamente. | Consolidada |
| D-143 | 28/11/2026 | Regeneração de tentativas: Uma a cada duas horas. | Consolidada |
| D-144 | 28/11/2026 | Capacidade de tentativas: Doze tentativas acumuláveis. | Consolidada |
| D-145 | 28/11/2026 | Rating em confrontos defensivos: Ambos os participantes ganham ou perdem rating conforme o resultado e Elo. | Consolidada |
| D-146 | 28/11/2026 | Limite de confrontos defensivos: Sim; quantidade e janela ainda pendentes. | Consolidada |
| D-147 | 28/11/2026 | Duração das temporadas: 30 dias. | Consolidada |
| D-148 | 28/11/2026 | Reset sazonal do rating: Parcial; somente rating, sem reset de progressão dos personagens ou patrimônio. | Consolidada |
| D-149 | 28/11/2026 | Recompensas competitivas: Cosméticos, títulos e reconhecimento; sem recompensa de poder prevista na arena. | Consolidada |
| D-150 | 28/11/2026 | Rankings adicionais: Nível, poder de combate e profissões. | Consolidada |
| D-151 | 28/11/2026 | Arena de treinamento: Escolha livre de adversários, sem recompensas; não altera rating nem consome tentativas ranqueadas. | Consolidada |
| D-152 | 28/11/2026 | Informações públicas dos adversários: Equipamentos, atributos e habilidades públicos; estratégias (condições e prioridades) privadas. | Consolidada |
| D-153 | 28/11/2026 | Batalhas que atingem o tempo máximo: Empate. | Consolidada |
| D-154 | 28/11/2026 | Experiência obtida no PvP: Nenhuma. | Consolidada |
| D-155 | 28/11/2026 | Guildas: Implementar futuramente. | Consolidada |
| D-156 | 28/11/2026 | Torneios: Implementar futuramente. | Consolidada |
| D-157 | 28/11/2026 | Crescimento natural das classes: distribuição de cinco pontos por classe conforme tabela da seção 9.6; preservados dois pontos livres por nível. | Consolidada |
| D-158 | 28/11/2026 | Atributos secundários: simplificar além da proposta de 14; lista final ainda não aprovada. | Consolidada |
| D-159 | 28/11/2026 | Crescimento de vida, mana, ataque e cura: linear. | Consolidada |
| D-160 | 28/11/2026 | Mitigação defensiva: retornos decrescentes com limite assintótico. | Consolidada |
| D-161 | 28/11/2026 | Velocidade de ataque e evasão: retornos decrescentes. | Consolidada |
| D-162 | 28/11/2026 | Acertos críticos: chance base, equipamentos e habilidades; sem influência direta de atributos primários. | Consolidada |
| D-163 | 28/11/2026 | Velocidade base de ataque: definida pelo tipo de arma. | Consolidada |
| D-164 | 28/11/2026 | Bloqueio: redução parcial de dano. | Consolidada |
| D-165 | 28/11/2026 | Regeneração de mana: percentual da mana máxima influenciado por Espírito. | Consolidada |
| D-166 | 28/11/2026 | Custo de mana das habilidades: valor fixo mais percentual da mana máxima. | Consolidada |
| D-167 | 28/11/2026 | Modificadores de equipamentos: absolutos e percentuais. | Consolidada |
| D-168 | 28/11/2026 | Poder de combate: ofensiva, sobrevivência, sustentação e utilidade; fórmula e pesos pendentes. | Consolidada |
| D-169 | 28/11/2026 | Coeficientes e limites numéricos: experimentais até simulações completas. | Consolidada |
| D-170 | 28/11/2026 | Estrutura das especializações: Três caminhos combináveis, sem pré-requisitos entre caminhos. | Consolidada |
| D-171 | 28/11/2026 | Quantidade de habilidades: 12 por classe, 72 no catálogo completo. | Consolidada |
| D-172 | 28/11/2026 | Pontos de habilidades em níveis elevados: Permitir maximizar todas as habilidades. | Consolidada |
| D-173 | 28/11/2026 | Pontos excedentes: Acumular para futuras habilidades. | Consolidada |
| D-174 | 28/11/2026 | Desbloqueio de habilidades: Nível mínimo do personagem e pontos. | Substituída por D-351 |
| D-175 | 28/11/2026 | Aprimoramento: Um ponto por nível de habilidade. | Consolidada |
| D-176 | 28/11/2026 | Habilidades supremas: Mana e recarga prolongada. | Substituída por D-351 |
| D-177 | 28/11/2026 | Prioridade de execução: Ativas e suprema na mesma lista ordenada. | Substituída por D-351 |
| D-178 | 28/11/2026 | Requisitos de armas: Sim, em habilidades específicas. | Consolidada |
| D-179 | 28/11/2026 | Tipo de dano dos ataques básicos: Definido pela arma. | Consolidada |
| D-180 | 28/11/2026 | Sinergias entre classes: Naturais, através das habilidades. | Consolidada |
| D-181 | 28/11/2026 | Atributos secundários: 12 propostos aprovados, sem Precisão e Dano Crítico independentes; complementa D-158. | Consolidada |
| D-182 | 28/11/2026 | Catálogo apresentado: Referência inicial, sujeito a balanceamento; seleção de 72 candidatas na seção 8.6.2 é proposta. | Consolidada |
| D-183 | 28/11/2026 | Simulador: Headless, escrito em TypeScript, sem dependência de NestJS, PostgreSQL, Redis, Vue ou Phaser. | Diretriz adotada |
| D-184 | 28/11/2026 | Motor de combate: Compartilhado entre simulador e jogo real; não desenvolver motor descartável separado. | Diretriz adotada |
| D-185 | 28/11/2026 | Processamento temporal: Eventos discretos e tempo virtual. | Diretriz adotada |
| D-186 | 28/11/2026 | Aleatoriedade: Determinística, baseada em sementes. | Diretriz adotada |
| D-187 | 28/11/2026 | Execução: CLI, sem dependência de interface gráfica. | Diretriz adotada |
| D-188 | 28/11/2026 | Estratégia estatística: Monte Carlo e builds de referência. | Diretriz adotada |
| D-189 | 28/11/2026 | Otimização evolutiva: Implementação futura. | Diretriz adotada |
| D-190 | 28/11/2026 | Relatórios: JSON e CSV inicialmente. | Diretriz adotada |
| D-191 | 28/11/2026 | Simulação econômica: Antes do lançamento. | Diretriz adotada |
| D-192 | 28/11/2026 | Testes: Vitest e testes de regressão. | Diretriz adotada |
| D-193 | 28/11/2026 | Coeficientes matemáticos: Versionados e configuráveis; valores continuam experimentais. | Diretriz adotada |
| D-194 | 28/11/2026 | Ordem de desenvolvimento: Game Engine antes do backend completo. | Diretriz adotada |
| D-195 | 28/11/2026 | Modelo de acesso: Free-to-play. | Consolidada |
| D-196 | 28/11/2026 | Diretriz competitiva: Sem vantagens produtivas ou competitivas pagas. | Consolidada |
| D-197 | 28/11/2026 | Loja de cosméticos: Não implementar. | Consolidada |
| D-198 | 28/11/2026 | Assinatura premium: Não implementar. | Consolidada |
| D-199 | 28/11/2026 | Passe de temporada: Implementar futuramente, exclusivamente cosmético; sem compromisso de lançamento. | Consolidada |
| D-200 | 28/11/2026 | Pacote de fundador: Não implementar. | Consolidada |
| D-201 | 28/11/2026 | Cosméticos adquiridos: Compartilhados pela conta, respeitando compatibilidade visual. | Consolidada |
| D-202 | 28/11/2026 | Comercialização de cosméticos: Não permitir comércio entre jogadores. | Consolidada |
| D-203 | 28/11/2026 | Moeda premium: Não; eventuais compras futuras diretamente em dinheiro real, sem conversão em Ouro. | Consolidada |
| D-204 | 28/11/2026 | Cosméticos competitivos: Preservar exclusividade das conquistas. | Consolidada |
| D-205 | 28/11/2026 | Loot boxes pagas: Não implementar. | Consolidada |
| D-206 | 28/11/2026 | Publicidade: Não implementar. | Consolidada |
| D-207 | 28/11/2026 | Monetização no MVP: Priorizar validação do jogo antes da monetização. Monetização fora do foco atual; não planejar ou implementar pagamentos, passe, preços ou projeções nesta fase. | Consolidada |
| D-208 | 28/11/2026 | Preços: Definir posteriormente, após validação; sem valores aprovados. | Consolidada |
| D-209 | 28/11/2026 | Interface híbrida: RPG visual e gerenciamento estratégico. | Diretriz adotada |
| D-210 | 28/11/2026 | Tema escuro medieval minimalista. | Diretriz adotada |
| D-211 | 28/11/2026 | Tipografia temática nos títulos e funcional nos textos. | Diretriz adotada |
| D-212 | 28/11/2026 | Desktop com navegação lateral e painel persistente da equipe. | Diretriz adotada |
| D-213 | 28/11/2026 | Mobile com navegação inferior e layout próprio. | Diretriz adotada |
| D-214 | 28/11/2026 | Desktop e mobile com a mesma prioridade. | Diretriz adotada |
| D-215 | 28/11/2026 | Visão consolidada das atividades dos três personagens. | Diretriz adotada |
| D-216 | 28/11/2026 | Renovação manual coletiva das atividades, respeitando a duração máxima e os requisitos individuais. | Diretriz adotada |
| D-217 | 28/11/2026 | Combates animados, com modo de visualização simplificada. | Diretriz adotada |
| D-218 | 28/11/2026 | Inventário em grade e comparação de equipamentos. | Diretriz adotada |
| D-219 | 28/11/2026 | Tela de personagem organizada em abas. | Diretriz adotada |
| D-220 | 28/11/2026 | Habilidades organizadas em três colunas de especialização. | Diretriz adotada |
| D-221 | 28/11/2026 | Configuração estratégica através de condições e prioridades. | Diretriz adotada |
| D-222 | 28/11/2026 | Mapa mundial visual e interativo. | Diretriz adotada |
| D-223 | 28/11/2026 | Relatório consolidado de progresso offline. | Diretriz adotada |
| D-224 | 28/11/2026 | Sprites-base por classe, armas e escudos visíveis. | Diretriz adotada |
| D-225 | 28/11/2026 | Reutilização de animações e efeitos gráficos. | Diretriz adotada |
| D-226 | 28/11/2026 | Design System próprio. | Diretriz adotada |
| D-227 | 28/11/2026 | Vue para interfaces e Phaser exclusivamente para representação gráfica. | Diretriz adotada |
| D-228 | 28/11/2026 | Suspensão de renderização quando desnecessária. | Diretriz adotada |
| D-229 | 28/11/2026 | Classes no MVP público: 6 classes. | Consolidada |
| D-230 | 28/11/2026 | Catálogo de habilidades no MVP: 60 habilidades; catálogo completo de 72 preservado como referência. | Consolidada |
| D-231 | 28/11/2026 | Mundo inicial: Capital + 2 regiões de combate. | Consolidada |
| D-232 | 28/11/2026 | Conteúdo de monstros: 8 comuns, 4 elites e 2 chefes. | Consolidada |
| D-233 | 28/11/2026 | Dungeons: 1 dungeon — dificuldade Normal. | Consolidada |
| D-234 | 28/11/2026 | Profissões: 8 profissões com conteúdo reduzido. | Consolidada |
| D-235 | 28/11/2026 | Equipamentos-base: 40 a 60. | Consolidada |
| D-236 | 28/11/2026 | Receitas de crafting: 20 a 40. | Consolidada |
| D-237 | 28/11/2026 | Conjuntos de equipamentos: Postergar. | Consolidada |
| D-238 | 28/11/2026 | Marketplace: Equipamentos e materiais com preço fixo. | Consolidada |
| D-239 | 28/11/2026 | Arena: Ranqueada e treinamento no MVP público. | Consolidada |
| D-240 | 28/11/2026 | Temporadas competitivas: Introduzir posteriormente; ranking contínuo sem reset sazonal no MVP. | Consolidada |
| D-241 | 28/11/2026 | Recompensas competitivas iniciais: Títulos e emblemas. | Consolidada |
| D-242 | 28/11/2026 | Missões: Somente introdutórias. | Consolidada |
| D-243 | 28/11/2026 | Sistemas sociais: Postergar chat, amigos e mensagens. | Consolidada |
| D-244 | 28/11/2026 | Plataformas: Web responsiva — desktop e mobile. | Consolidada |
| D-245 | 28/11/2026 | Infraestrutura: Introduzir componentes conforme necessidade. | Consolidada |
| D-246 | 28/11/2026 | Estratégia de desenvolvimento: Game Engine → Vertical Slice → Alpha → Beta → MVP público. | Consolidada |
| D-247 | 28/11/2026 | Monetização: Completamente fora do escopo. | Consolidada |
| D-248 | 28/11/2026 | Arquitetura backend: Monólito modular simplificado. | Consolidada |
| D-249 | 28/11/2026 | Definições do jogo: Game Content tipado e versionado no repositório. | Consolidada |
| D-250 | 28/11/2026 | Identificadores persistentes: UUID v7. | Consolidada |
| D-251 | 28/11/2026 | Autenticação inicial: E-mail e senha. | Consolidada |
| D-252 | 28/11/2026 | Exclusão de personagens: Exclusão lógica. | Consolidada |
| D-253 | 28/11/2026 | Atributos derivados: Calculados pelo Game Engine. | Consolidada |
| D-254 | 28/11/2026 | Inventário: Separar itens empilháveis e equipamentos individuais. | Consolidada |
| D-255 | 28/11/2026 | Configurações de personagens: Uma build PvE e uma build PvP. | Consolidada |
| D-256 | 28/11/2026 | Atividades idle: Modelo unificado por tipo de atividade. | Consolidada |
| D-257 | 28/11/2026 | Equipes PvE: Representadas pelos participantes da atividade. | Consolidada |
| D-258 | 28/11/2026 | Alteração de build durante atividades: Reconciliar e encerrar antes da alteração. | Consolidada |
| D-259 | 28/11/2026 | Materiais e consumíveis: Reservas por atividade. | Consolidada |
| D-260 | 28/11/2026 | Itens anunciados no marketplace: Custódia até venda ou cancelamento. | Consolidada |
| D-261 | 28/11/2026 | Auditoria econômica: Saldo persistente e histórico de movimentações. | Consolidada |
| D-262 | 28/11/2026 | Persistência de farming: Checkpoints e resultados agregados. | Consolidada |
| D-263 | 28/11/2026 | Persistência do PvP: Snapshots imutáveis, resultados e eventos compactos. | Consolidada |
| D-264 | 28/11/2026 | Partidas ranqueadas concorrentes por conta: Não permitir inicialmente. | Consolidada |
| D-265 | 28/11/2026 | Versionamento de atividades: Manter versão inicial até o encerramento. | Consolidada |
| D-266 | 28/11/2026 | Concorrência e idempotência: Transações, locks, revisões e chaves idempotentes. | Consolidada |
| D-267 | 28/11/2026 | Evolução do schema: Migrations incrementais conforme os marcos. | Consolidada |

| D-268 | 28/11/2026 | Separação entre tipos internos e contratos públicos. | Consolidada |
| D-269 | 28/11/2026 | Game Engine recebe regras e conteúdo por parâmetros. | Consolidada |
| D-270 | 28/11/2026 | TypeScript com configurações estritas. | Consolidada |
| D-271 | 28/11/2026 | Tempo virtual em milissegundos inteiros. | Consolidada |
| D-272 | 28/11/2026 | Probabilidades e modificadores percentuais em pontos-base. | Consolidada |
| D-273 | 28/11/2026 | BigInt para dados persistentes e strings decimais na serialização. | Consolidada |
| D-274 | 28/11/2026 | Definições e snapshots imutáveis. | Consolidada |
| D-275 | 28/11/2026 | Efeitos declarativos através de discriminated unions. | Consolidada |
| D-276 | 28/11/2026 | Ordem padronizada de aplicação de modificadores. | Consolidada |
| D-277 | 28/11/2026 | Habilidades ativas e passivas com estruturas distintas. | Consolidada |
| D-278 | 28/11/2026 | Prioridade representada pela ordem das habilidades. | Consolidada |
| D-279 | 28/11/2026 | Contratos distintos de simulação PvE e PvP. | Consolidada |
| D-280 | 28/11/2026 | Personagens e monstros compartilhando o motor. | Consolidada |
| D-281 | 28/11/2026 | Fila de eventos com ordenação determinística. | Consolidada |
| D-282 | 28/11/2026 | Gerador pseudoaleatório próprio e serializável. | Consolidada |
| D-283 | 28/11/2026 | Equivalência entre processamento contínuo e segmentado. | Consolidada |
| D-284 | 28/11/2026 | Versionamento de motor, conteúdo e schemas. | Consolidada |
| D-285 | 28/11/2026 | Inicialização somente dos pacotes necessários ao Game Engine. | Consolidada |
| D-286 | 28/11/2026 | Encontro PvE incompleto no corte da atividade encerra sem recompensa e preserva HP, MP e consumos anteriores ao corte. Renovação manual abre novo período de 12 horas após a liquidação. | Consolidada |
| D-287 | 28/11/2026 | Parâmetros experimentais do Vertical Slice: Campos Verdes (Lobo 70%, Javali 30%), busca de 5 s, encontro de até 60 s, descanso abaixo de 70% de HP ou 30% de MP, poção entre encontros abaixo de 50% de HP, recuperação de 120 s após derrota, encerramento após três falhas consecutivas, curva 50·L² e recompensas por monstro. | Consolidada (experimental) |
| D-288 | 29/11/2026 | Expedição solo nova continua enquanto a conta está conectada e por até 12 horas após perda da última conexão. A primeira morte ou falta de poção reservada quando necessária também encerra a expedição. Reinício manual após encerramento. | Consolidada |
| D-289 | 29/11/2026 | Seleção das 60 habilidades do MVP na seção 14D.2. Cada classe tem quatro ativas, três passivas e três supremas em três caminhos combináveis. Preservar as 72 candidatas como referência. | Consolidada |
| D-290 | 30/11/2026 | Expedições sempre individuais e única fonte de XP de combate. Dungeons sempre em trio, focadas em ouro e itens, sem XP. Trio fora de dungeons sem novos inícios. | Consolidada |
| D-291 | 30/11/2026 | Dungeon Normal: runs repetidas na atividade, etapas em ordem fixa com chefe final, ouro e drops por etapa, tabela do chefe ao derrotá-lo, recuperação do trio entre etapas, eliminação total reinicia na primeira etapa e três falhas consecutivas encerram. | Consolidada |
| D-292 | 30/11/2026 | Dungeon calibrada para render em média o dobro de ouro e de itens por personagem-hora das expedições solo no mesmo nível. Personagem recriado alcança o nível mínimo pelas expedições solo. | Consolidada |
| D-293 | 30/11/2026 | Arena de treinamento somente contra trios de referência do conteúdo, com composição, posições e nível livres; sem treinamento contra outras contas. Prazo de 180 s, intervalo de 10 s e retenção de 20 treinos experimentais. | Consolidada |
| D-294 | 30/11/2026 | Arma inicial da classe concedida como instância real e equipada na mão principal na criação; backfill para personagens existentes; mão vazia mantém o ataque básico da arma inicial. | Consolidada |
| D-295 | 30/11/2026 | Sem armas de duas mãos; mão secundária por família: escudo (Guerreiro e Paladino), aljava (arco), livro de encantamentos (cajado e Clérigo). Mão secundária do Ladino em aberto. | Consolidada |
| D-296 | 30/11/2026 | Restrições de arma das habilidades por família de arma, não por arma específica. | Consolidada |
| D-297 | 30/11/2026 | Raridade pertence à instância do equipamento; concessões atuais são Comuns até haver regra de sorteio. | Consolidada |
| D-298 | 30/11/2026 | Mão secundária do Ladino: bolsa de venenos, só de atributos. | Consolidada |
| D-299 | 30/11/2026 | Raridade sorteada no drop com pesos por fonte e +15% nos atributos base por nível de raridade; parâmetros experimentais. | Consolidada |
| D-300 | 30/11/2026 | Vitória na dungeon Normal leva o HP e o MP para a onda seguinte. Poções reservadas recuperam HP conforme o limiar de uso. Recuperação automática ao entrar e depois de perder a run. | Consolidada |
| D-301 | 30/11/2026 | Dungeon restaura imediatamente o HP e o MP de todo o trio ao concluir ou fracassar uma run. | Consolidada |
| D-302 | 30/11/2026 | Adota a folha de referência de fantasia heroica para os sprites de personagens e monstros. Complementa D-051. | Consolidada |
| D-303 | 01/12/2026 | Ranking contínuo da arena por Elo da conta, com posições compartilhadas e cinco desafios concluídos para qualificação. Divisões concedem títulos e emblemas permanentes conforme a seção 14D.3. Complementa D-240 e D-241. | Consolidada |
| D-304 | 01/12/2026 | Dungeons começam com HP e MP máximos para todo o trio, sem descanso inicial ou consumo de poções. O detalhe da dungeon tem tela própria, dedicada ao trio. Atualiza a entrada prevista em D-300. | Consolidada |
| D-305 | 01/12/2026 | Fila de crafting fixa no início, até 12 h, com reserva de todos os insumos e do ouro. | Consolidada |
| D-306 | 01/12/2026 | Crafting consome insumos na conclusão da unidade; cancelamento e expiração devolvem a unidade em andamento e as não iniciadas. | Consolidada |
| D-307 | 01/12/2026 | Receitas iniciais da conta e desbloqueio pelo nível profissional de qualquer personagem; fabricação exige o nível do fabricante. | Consolidada |
| D-308 | 01/12/2026 | Catálogo mínimo da M4.01 com raridade fixa pela receita, sem modificadores aleatórios. | Consolidada |
| D-309 | 01/12/2026 | Coleta e crafting com prazo fixo de 12 h; conta o que termina no prazo; mudanças de build não os encerram; intermediários não alimentam a mesma fila. | Consolidada |
| D-310 | 01/12/2026 | Ciclo de coleta iniciado não é interrompido: a parada encerra ao fim do ciclo, que é entregue; exclusão aguarda o encerramento. | Consolidada |
| D-311 | 01/12/2026 | Mago e Clérigo compartilham todos os equipamentos, em qualquer versão do catálogo; as restrições de arma das habilidades continuam valendo. | Consolidada |
| D-312 | 01/12/2026 | Drops de equipamento não são filtrados pelas classes da conta ou do grupo; itens de outras classes são recompensas válidas. | Consolidada |
| D-313 | 03/12/2026 | Aprimoramento consome ouro e Pó de aprimoramento; a falha preserva item e nível; chance fixa por nível-alvo, sem proteção contra azar. | Consolidada |
| D-314 | 03/12/2026 | Cada nível de aprimoramento soma 4% aos modificadores base, junto com a raridade; armas iniciais ganham ataque base. | Consolidada |
| D-315 | 03/12/2026 | Pó só pela reciclagem; reciclar destrói o item e devolve pó por raridade e patamar, mais 50% do pó dos sucessos. | Consolidada |
| D-316 | 03/12/2026 | Reciclagem manual ou por regras salvas, aplicadas só sob demanda com prévia e confirmação. | Consolidada |
| D-317 | 03/12/2026 | NPCs da Capital: Ferreiro, Mercador (compra e vende básicos, nunca o pó) e Vendedor de receitas exclusivas. | Consolidada |
| D-318 | 03/12/2026 | Migração explícita das armas iniciais para a versão do catálogo com ataque base. | Consolidada |
| D-319 | 03/12/2026 | Aprimorar item equipado encerra expedição ou dungeon como equipar; reciclar e vender exigem item desequipado. | Consolidada |
| D-320 | 03/12/2026 | Mercado a preço fixo de qualquer item do inventário, inclusive pó e fragmentos; cosméticos e receitas fora. | Consolidada |
| D-321 | 03/12/2026 | Taxa de 5% paga pelo vendedor, fixada no anúncio e arredondada sobre o total acumulado; sem taxa para anunciar. | Consolidada |
| D-322 | 03/12/2026 | Preço por unidade; compra parcial de empilháveis; equipamento unitário; anúncio não editável. | Consolidada |
| D-323 | 03/12/2026 | Duração de 1, 3 ou 7 dias; expirado fica em custódia até recolhimento manual. | Consolidada |
| D-324 | 03/12/2026 | Sem limite de anúncios ou teto de preço; um anúncio por item empilhável por conta. | Consolidada |
| D-325 | 03/12/2026 | Anúncio mostra o username do vendedor; compra do próprio anúncio proibida. | Consolidada |
| D-326 | 03/12/2026 | Anunciar exige item desequipado; item anunciado em custódia, fora de qualquer uso. | Consolidada |
| D-327 | 03/12/2026 | Username obrigatório na criação da conta, público, único e não alterável. | Consolidada |
| D-328 | 03/12/2026 | Arma inicial concedida uma vez por classe por conta; recriar a classe não concede outra. | Consolidada |
| D-329 | 04/12/2026 | Segunda região a partir do nível 10, monstros de 10 a cerca de 20. | Consolidada |
| D-330 | 04/12/2026 | Segundo chefe em localidade solo dedicada da segunda região, repetível, com fragmentos. | Consolidada |
| D-331 | 04/12/2026 | Segunda região reaproveita equipamentos-base; novos itens só acessórios, dentro de D-235. | Consolidada |
| D-332 | 04/12/2026 | Missões introdutórias: cadeia de 7 a 10, recompensa única sem equipamento nem pó, cartão na Início. | Consolidada |
| D-333 | 04/12/2026 | Bosque de Eldoria com quatro localidades solo (10, 14, 17 e chefe 20); cotas de monstros contam o catálogo inteiro. | Consolidada |
| D-334 | 04/12/2026 | Nove monstros novos; chefe Guardião do Carvalho Oco com até 180 s e fragmentos; sem Lendário até a M4.07. | Consolidada |
| D-335 | 04/12/2026 | 6 acessórios, 10 materiais, 3 nós e 15 receitas por nível; Mercador compra os materiais novos. | Consolidada |
| D-336 | 04/12/2026 | Dez missões introdutórias em ordem estrita, com as recompensas do catálogo da M4.06. | Consolidada |
| D-337 | 05/12/2026 | O recrutamento usa a classe e a vaga. A classe identifica o personagem na interface, inclusive os já recrutados. | Consolidada |
| D-338 | 05/12/2026 | Expedições solo encadeiam encontros com HP, MP e recargas restantes, sem descanso. A primeira morte encerra a expedição e o reinício é manual. | Consolidada |
| D-339 | 05/12/2026 | Poções reservadas têm limiar de vida configurável por atividade PvE e curam instantaneamente antes do próximo golpe. | Consolidada |
| D-340 | 07/12/2026 | O Mercador da Capital só compra itens da conta em troca de ouro; não oferece estoque. Substitui a venda de itens de D-317. | Consolidada |
| D-341 | 17/12/2026 | Sem beta convidada nem validação com jogadores externos por ora; Alpha e Beta são marcos internos verificados por testes, simulações e revisão interna. | Consolidada |
| D-342 | 17/12/2026 | Expedições solo curtas aceitas sob D-338: sem meta de duração mínima; o idle de longa ausência fica com a dungeon e as profissões. | Consolidada |
| D-343 | 18/12/2026 | Metas econômicas em 14A.3: profissões de 0,3 a 1,0 vez a caça, dungeon de 1 a 3 vezes as profissões na ausência, poções de 0,9 a 1,5 no perfil misto e até 3 no caçador, remoção de pelo menos 30% da emissão a partir da faixa 20–29. Sem meta para o estoque de ouro. | Consolidada |
| D-344 | 18/12/2026 | D-292 medida com o perfil `equipped`, solo por hora com reinício, 10 poções por personagem nos dois lados e níveis 8, 15, 25, 35 e 45. | Consolidada |
| D-345 | 18/12/2026 | Razão de até 1,4 entre classes no PvE solo; custo de mana das supremas reduzido em nova versão; primeira expedição com pelo menos 5 vitórias em 80% das sementes. | Consolidada |
| D-346 | 31/12/2026 | Combate PvE em mapa com ondas que se acumulam. O motor controla surgimento, chegada e vagas de ataque; o percurso é visual. Câmera com zoom. Expedição solo primeiro, dungeon depois; arena sem mudança. | Consolidada (parâmetros experimentais) |
| D-347 | 31/12/2026 | Intervalos de armas da M4.07.e aprovados para PvE e arena, arredondados a 50 ms, em nova versão de conteúdo. | Consolidada |
| D-348 | 31/12/2026 | Cinco Poções de vida menor no primeiro recrutamento de cada classe na conta; reserva sugerida no início da expedição. | Consolidada |
| D-349 | 31/12/2026 | Etapas da dungeon viram salas em ondas no mapa, com recompensa por sala; metas de D-290 e D-292 mantidas. | Consolidada (parâmetros experimentais) |
| D-350 | 31/12/2026 | Escolha de ritmo na expedição em ondas; Agressivo restrito por nível; recompensa por abate recalibrada; chefe solo sem ondas. | Consolidada (parâmetros experimentais) |
| D-351 | 01/01/2027 | Sete ativas e três passivas por classe, todas acessíveis desde o nível 1. Equipar até quatro ativas e duas passivas. Um ponto inicial e mais um nos níveis múltiplos de cinco. Custos mantidos. Atualiza parcialmente D-289 e D-345. | Consolidada |
| D-352 | 01/01/2027 | Aumentar os coeficientes de poder de quatro ativas do Clérigo e do Paladino no PvE, conforme 14D.2. | Consolidada |

## 18. Histórico de versões

| Versão | Data | Alterações |
| --- | --- | --- |
| 0.1.0 | 27/11/2026 | Consolidação das discussões iniciais: visão, stack, arquitetura, progressão idle e próximos passos. |
| 0.2.0 | 27/11/2026 | Consolidação das oito decisões de Game Design; revisão da visão, domínios e roadmap; registro de riscos, propostas e questões abertas. Stack preservada. |
| 0.3.0 | 27/11/2026 | Consolidação de nove decisões sobre Core Gameplay Loop e personagens; revisão da visão, questões abertas, riscos, implicações técnicas e roadmap. Stack e decisões anteriores preservadas. |
| 0.4.0 | 27/11/2026 | Consolidação das nove decisões do sistema de classes; inclusão da seção 8, avaliação de riscos, implicações técnicas e revisão de questões abertas e roadmap. Preservadas as decisões anteriores, com unicidade de classe estendida à criação e exclusão/recriação definida como única forma de alteração de classe. |
| 0.5.0 | 27/11/2026 | Consolidação dos cinco atributos primários e do escopo da Força; inclusão da seção 9 com efeitos secundários propostos, riscos e parâmetros de progressão pendentes. Decisões anteriores preservadas. |
| 0.6.0 | 27/11/2026 | Consolidação das 13 decisões do sistema de progressão; substituição das propostas de limite 60, três pontos livres e atividade de 24/48 horas; revisão das seções 1, 4, 6–9 e roadmap, riscos e questões abertas. Decisões anteriores preservadas. |
| 0.7.0 | 27/11/2026 | Consolidação do motor de combate e direção visual: 23 decisões e duas diretrizes (D-050 a D-074). Perspectiva lateral substituída por top-down em três quartos inspirado em Warspear Online; parâmetros de balanceamento e escopo artístico pendentes. Stack e decisões anteriores preservadas. |
| 0.8.0 | 28/11/2026 | Consolidação das 18 decisões de equipamentos, itens e loot (D-075 a D-092); inclusão da seção 11, avaliação de riscos econômicos, implicações técnicas e atualização do roadmap. Gemas e encantamentos adiados; lendários somente com atributos superiores, aprimoramento probabilístico sem perda de nível e livre comercialização após equipar. Decisões anteriores preservadas. |
| 0.9.0 | 28/11/2026 | Consolidação das 19 decisões de profissões, coleta, crafting e economia (D-093 a D-111); inclusão da seção 12, revisão de riscos, roadmap e referências internas. Ferramentas profissionais não serão implementadas; ordens de compra/venda de materiais e monitoramento econômico ficam para fases posteriores. Decisões anteriores preservadas. |
| 0.10.0 | 28/11/2026 | Consolidação das 22 decisões de mundo e PvE (D-112 a D-133); inclusão da seção 13, revisão de referências e roadmap. Desbloqueio apenas por nível, farming por localidade, dungeons exclusivamente trio, três categorias de monstros e chefes sem fases próprias. Decisões anteriores preservadas. |
| 0.11.0 | 28/11/2026 | Consolidação das 23 decisões do sistema competitivo (D-134 a D-156); inclusão da seção 14, revisão das referências, riscos e roadmap. Configuração PvP única, poder real, Elo, regeneração a cada 2 horas com capacidade 12, temporadas de 30 dias e reset parcial. Guildas e torneios adiados. Decisões anteriores preservadas. |
| 0.12.0 | 28/11/2026 | Consolidação de 13 decisões de atributos secundários e fundamentos matemáticos (D-157 a D-169); revisão da seção 9, inclusão da seção 9.10 com proposta de 12 secundários ainda pendente, fórmulas experimentais, verificação numérica simplificada, riscos e roadmap. Preservados os 156 registros anteriores. |
| 0.13.0 | 28/11/2026 | Consolidação de 13 decisões de habilidades e especializações (D-170 a D-182); seção 8.6, catálogo de referência com 72 candidatas e 18 alternativas, aprovação dos 12 secundários, revisão de pendências e roadmap para simulações. Preservados os 169 registros anteriores. |
| 0.14.0 | 28/11/2026 | Consolidação das 12 diretrizes de simulação e balanceamento (D-183 a D-194); seção 14A, arquitetura headless, plano de experimentos, metas não definitivas e roadmap. Preservados os 182 registros anteriores. Monetização permanece em discussão. |
| 0.15.0 | 28/11/2026 | Registro das 14 decisões de monetização (D-195 a D-208), seção 14B; acesso gratuito, ausência de vantagens pagas, planejamento comercial fora do foco atual, passe cosmético futuro e roadmap para UI/UX. Preservados os 194 registros anteriores. |
| 0.16.0 | 28/11/2026 | Consolidação das 20 diretrizes de UI/UX e identidade visual (D-209 a D-228), seção 14C; experiência desktop/mobile, gestão de equipe, renovação manual coletiva, interfaces, direção artística e separação Vue/Phaser. Protótipos e especificações de assets continuam em aberto. Roadmap para escopo do MVP. Preservados os 208 registros anteriores. |

| 0.17.0 | 28/11/2026 | Consolidação das 19 decisões do MVP (D-229 a D-247), seção 14D; 60 habilidades no lançamento, temporadas postergadas, recorte de conteúdo e cinco marcos de desenvolvimento. Preservados os 228 registros anteriores. Próxima etapa: modelagem de dados e módulos. |

| 0.18.0 | 28/11/2026 | Consolidação das 20 decisões de modelagem e arquitetura (D-248 a D-267), seção 14E; entidades candidatas, reconciliação e reservas, auditoria, custódia, arena, versões e concorrência. Preservados os 247 registros anteriores. Próxima etapa: contratos e interfaces TypeScript. |

| 0.19.0 | 28/11/2026 | Consolidação das 18 diretrizes dos contratos TypeScript (D-268 a D-285), seção 14F; fronteiras, tipos, efeitos, determinismo, checkpoints e versionamento. Preservados os 267 registros anteriores. Planejamento estrutural encerrado; próximo marco: Game Engine. |

| 0.20.0 | 28/11/2026 | D-286 define o corte de encontros PvE incompletos na expiração ou na mudança de build e a renovação manual após liquidação. |

| 0.21.0 | 28/11/2026 | D-287 registra os parâmetros experimentais da primeira localidade, da recuperação entre encontros, dos consumíveis, da curva de XP e das recompensas do Vertical Slice. |
| 0.22.0 | 29/11/2026 | D-288 estabelece presença por conta, limite por ausência e condições de encerramento para novas expedições solo. |
| 0.23.0 | 29/11/2026 | D-289 aprova a distribuição e a seleção das 60 habilidades do MVP após a M3.01. |
| 0.24.0 | 30/11/2026 | D-290 restringe a XP de combate às expedições solo e dedica o trio às dungeons. D-291 define ciclo, recompensas, recuperação e derrota da dungeon Normal. |
| 0.25.0 | 30/11/2026 | D-292 define a meta de retorno da dungeon em relação às expedições solo. |
| 0.26.0 | 30/11/2026 | D-293 restringe a arena de treinamento a trios de referência, sem treinamento contra outras contas. |
| 0.27.0 | 30/11/2026 | D-294 concede e equipa a arma inicial da classe a cada personagem. |
| 0.28.0 | 30/11/2026 | D-295 elimina armas de duas mãos e define mãos secundárias por família. D-296 restringe habilidades por família de arma. D-297 associa a raridade à instância. |
| 0.29.0 | 30/11/2026 | D-298 define a bolsa de venenos do Ladino. D-299 aprova o sorteio experimental de raridade por fonte e o bônus de 15% por nível. |
| 0.30.0 | 30/11/2026 | D-300 elimina o descanso automático após vitórias na dungeon Normal e mantém os recursos do fim do combate entre ondas. |
| 0.31.0 | 30/11/2026 | D-301 restaura HP e MP do trio ao concluir ou fracassar uma run de dungeon. |
| 0.32.0 | 30/11/2026 | D-302 define a direção de arte dos combatentes. |
| 0.33.0 | 01/12/2026 | D-303 define qualificação, empates, divisões e cosméticos permanentes do ranking contínuo da arena. |
| 0.34.0 | 01/12/2026 | D-304 restaura HP e MP na entrada da dungeon e separa seu detalhe da tela de expedição. |
| 0.35.0 | 01/12/2026 | D-305 a D-308 definem fila, consumo, receitas e catálogo do crafting na M4.01. |
| 0.36.0 | 01/12/2026 | D-309 e D-310 definem prazo, efeitos de mudanças de build e encerramento da coleta. |
| 0.37.0 | 01/12/2026 | D-311 faz Mago e Clérigo compartilharem equipamentos. D-312 mantém drops de equipamento sem filtro por classe. |
| 0.38.0 | 03/12/2026 | D-313 a D-319 definem aprimoramento, reciclagem, NPCs da Capital e a migração das armas iniciais na M4.02. |
| 0.39.0 | 03/12/2026 | D-320 a D-327 definem o mercado entre jogadores da M4.03 e o username da conta. |
| 0.40.0 | 03/12/2026 | D-328 concede a arma inicial uma vez por classe por conta. |
| 0.41.0 | 04/12/2026 | D-329 a D-332 definem a faixa da segunda região, o segundo chefe, os equipamentos e as missões introdutórias da M4.06. |
| 0.42.0 | 04/12/2026 | D-333 a D-336 aprovam o catálogo de conteúdo da M4.06. |
| 0.43.0 | 05/12/2026 | D-337 remove a escolha de nome no recrutamento e usa a classe para identificar personagens. |
| 0.44.0 | 05/12/2026 | D-338 remove o descanso entre encontros de expedições solo e preserva recursos e recargas na transição. |
| 0.45.0 | 05/12/2026 | D-339 configura o limiar de poção e aplica o consumo durante o combate PvE. |
| 0.46.0 | 07/12/2026 | D-340 retira a venda de itens do Mercador da Capital. |
| 0.47.0 | 17/12/2026 | D-341 retira a beta convidada e a validação com jogadores externos do plano atual. |
| 0.48.0 | 17/12/2026 | D-342 aceita expedições solo curtas e atribui o idle de longa ausência à dungeon e às profissões. |
| 0.49.0 | 18/12/2026 | D-343 aprova as metas econômicas da calibração (E-01). |
| 0.50.0 | 18/12/2026 | D-344 define o método de medição de D-292 (E-06). |
| 0.51.0 | 18/12/2026 | D-345 define as metas do balanceamento PvE por classe (E-04, E-05 e E-10). |
| 0.52.0 | 31/12/2026 | D-346 leva o combate PvE a um mapa com ondas que se acumulam. |
| 0.53.0 | 31/12/2026 | D-347 a D-350: intervalos de armas, poções iniciais, dungeon em ondas e escolha de ritmo. |
| 0.54.0 | 01/01/2027 | D-351 unifica as ativas e espaça os pontos de habilidade. |
| 0.55.0 | 01/01/2027 | D-352 recalibra o dano de quatro ativas no PvE após a mudança nos pontos. |

## 19. Manutenção deste documento

A cada nova decisão relevante, atualizar a seção temática correspondente, registrar a decisão e incrementar a versão do documento. Diferenciar propostas, decisões consolidadas e funcionalidades adiadas. Não tratar ideias de brainstorm como requisitos até que sejam aceitas. Quando uma decisão for substituída, preservar o histórico e indicar a nova direção.
