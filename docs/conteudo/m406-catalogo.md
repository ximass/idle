# M4.06 — Catálogo de conteúdo aprovado (região 2, monstros, receitas, missões)

> **Aprovado em 04/12/2026 (D-333 a D-336).** Este é o catálogo de referência para a implementação da M4.06. Todos os números continuam experimentais e são recalibrados pelo simulador (M4.06.h) e pela M4.07, em versões novas do conteúdo. Ajustes feitos na aprovação:
>
> - O nível mínimo da Clareira do Carvalho Oco (L4) é **20**, igual ao nível do chefe. As medições abaixo usam 19.
> - A raridade Lendária fica com peso 0 em todas as tabelas até a M4.07.
> - A cadeia de missões é linear estrita (D-332).
> - A Q2 passa a "vencer 1 encontro em Campos Verdes" (objetivo `location-victories`), e a Q5 passa a "fabricar 1 unidade" (objetivo `recipe-crafted`). Assim, os objetivos casam com os tipos já implementados em `packages/game-types/src/quests.ts`.

Data-base: 04/12/2026. Respeita D-329 a D-332, D-232, D-117, D-118, D-124, D-133, D-236 e D-113.

**Convenção.** Todo número abaixo é **experimental** e deve ser calibrado pelo simulador (M4.06.h) e pela M4.07. Itens marcados como "recomendação" não são decisão de produto. Os valores de combate, XP, ouro e drops desta proposta foram **testados no motor** (`game-engine` do `dist`) com um conteúdo provisório montado fora do repositório, em `.../scratchpad/calib/` (`content.ts`, `locations.ts`, `final.ts`, `run4.ts` a `run6.ts`, saída em `calib-out.txt`). A medição usa o perfil `planned` do simulador (pontos de atributo e habilidade gastos, **sem equipamento e sem poções**), conteúdo `classGearContent`, regras `classGearRules` e `classGearExpeditionRules` (busca de 4 s, `mvp-gear.ts:100`). Sementes `m406a`. As medições de 12 h reiniciam a atividade após cada morte, no mesmo nível fixo.

---

## 1. Região 2: Bosque de Eldoria

**Tema e nome.** "Bosque de Eldoria": floresta antiga, escura, ao leste dos Campos Verdes, que dá sequência ao Covil das Presas (D-329). O nome reaproveita o "Bosque de Eldoria" de `projeto.md:1465`, que era proposta (faixa 15–30) e passa a valer com a faixa de D-329 (nível 10 a cerca de 20). O código não tem entidade "região" (`world-map.ts:16-19`, mapa plano); o nome aparece só no mapa, no guia e nos rótulos. Nome alternativo se preferir: "Floresta Murmurante".

**Famílias presentes (D-118).** Bestas, Insetoides, Humanoides, Mortos-vivos e Elementais. Um arco narrativo simples: a orla (animais e aranhas), o matagal (salteadores e fogos-fátuos), o vale (mortos-vivos) e a clareira do guardião do bosque.

| # | ID (kebab-case) | Nome exibido | Modo | Nível mínimo | Papel |
| --- | --- | --- | --- | ---: | --- |
| L1 | `eldoria-outskirts` | Orla do Bosque | solo | 10 | Caça: urso, aranha-gigante e a elite Tecelã Venenosa. Entrada da região; nós de coleta de Flor-da-lua. |
| L2 | `whispering-thicket` | Matagal Sussurrante | solo | 14 | Caça: salteador, fogo-fátuo e a elite Capitão Salteador. Nós de coleta de prata e pau-ferro. |
| L3 | `mist-hollow` | Vale das Brumas | solo | 17 | Caça: fogo-fátuo, esqueleto guardião e a elite Alma Penada. |
| L4 | `hollow-oak-clearing` | Clareira do Carvalho Oco | solo | 20 | Localidade dedicada do segundo chefe (D-330): um único encontro de chefe, repetível (D-125), com fragmentos (D-086). |

Níveis mínimos pelo critério "monstros de nível próximo ou abaixo do personagem": no nível mínimo, o personagem sem equipamento e sem poções vence os encontros de caça de L1 a L3 em 99% a 100% das tentativas e o chefe em 96% a 99,7% (seção 2). O desbloqueio é só o nível mínimo por personagem (D-113, `activities.service.ts:465`). Cada mínimo foi elevado depois de uma primeira rodada em que Clérigo e Paladino sem equipamento morriam de 1,3 a 2 vezes por hora nas elites (L2 no nível 13, chefe no nível 18).

**Nota de design (recomendação).** L4 vale a pena como ponto de decisão do jogador: rende menos XP por hora que a caça para as classes lentas e mais para as rápidas, mas dá fragmentos e a chance mais alta de raridades altas.

---

## 2. Monstros: tabela numerada dos 14 (D-232)

### 2.1 Os 5 atuais: classificação proposta (P-03)

| # | ID | Nível | Categoria | Família | Evidência |
| ---: | --- | ---: | --- | --- | --- |
| 1 | `wild-wolf` | 1 | Comum | Besta | `experimental.ts:32-51` |
| 2 | `wild-boar` | 3 | Comum | Besta | `experimental-vertical-slice.ts:15-34` |
| 3 | `den-wolf` | 6 | Comum | Besta | `mvp-dungeon.ts:50-58` |
| 4 | `bristleback-boar` | 7 | **Elite** | Besta | `mvp-dungeon.ts:60-66` (única com habilidade além do básico, `gore`, `:29`) |
| 5 | `ancient-tusk` | 9 | **Chefe** | Besta | `mvp-dungeon.ts:68-82` (duas habilidades) |

### 2.2 Os 9 novos

Legenda de papel: T tanque, DF dano físico, DM dano mágico, C controle. Os atributos secundários seguem o formato `stats()` de `mvp-dungeon.ts:43-48` (`maxMp 0`, `criticalChanceBps 500` por padrão). Armas naturais são perfis novos (`WeaponProfile`, sem família, como `boar-tusk` em `experimental-vertical-slice.ts:46`). Atributos primários servem para exibição e coerência com os atuais; o motor lê os secundários.

| # | ID | Nome exibido | Categoria | Família | Nível | Local | Papel |
| ---: | --- | --- | --- | --- | ---: | --- | --- |
| 6 | `forest-bear` | Urso do Bosque | Comum | Besta | 10 | L1 | T físico, golpe lento e pesado |
| 7 | `giant-spider` | Aranha-gigante | Comum | Insetoide | 12 | L1 | DF veloz e frágil, crítico alto |
| 8 | `bandit-lurker` | Salteador do Bosque | Comum | Humanoide | 14 | L2 | DF crítico e esquivo |
| 9 | `wandering-wisp` | Fogo-fátuo | Comum | Morto-vivo | 16 | L2, L3 | DM; vulnerável a dano físico |
| 10 | `bone-warden` | Esqueleto Guardião | Comum | Morto-vivo | 18 | L3 | T físico; vulnerável a dano mágico |
| 11 | `veiled-weaver` | Tecelã Venenosa | **Elite** | Insetoide | 13 | L1 | DF e C (lentidão e veneno) |
| 12 | `outlaw-captain` | Capitão Salteador | **Elite** | Humanoide | 16 | L2 | DF; autobarreira e bônus |
| 13 | `grieving-banshee` | Alma Penada | **Elite** | Morto-vivo | 19 | L3 | DM; dissipação de benéficos |
| 14 | `hollow-oak-guardian` | Guardião do Carvalho Oco | **Chefe** | Elemental | 20 | L4 | T e DF; atordoamento, área e autocura |

Contagem: comuns 3 + 5 = **8**, elites 1 + 3 = **4**, chefes 1 + 1 = **2**, total **14**. Famílias: 6 Bestas, 2 Insetoides, 2 Humanoides, 3 Mortos-vivos, 1 Elemental. Resistências e vulnerabilidades (`projeto.md:1062`) vêm das defesas diferentes por tipo de dano, sem imunidade absoluta (a menor defesa nunca é zero).

### 2.3 Atributos secundários propostos (experimentais)

| ID | Nív. | HP | Atq. físico | Atq. mágico | Def. fís. | Def. mág. | Vel. atq. (bps) | Esquiva (bps) | Crítico (bps) | Bloqueio (bps) | Cura | Arma natural |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `forest-bear` | 10 | 440 | 15 | 0 | 34 | 12 | 0 | 0 | 500 | 300 | 0 | `bear-claw` físico 8 dano, 2.400 ms |
| `giant-spider` | 12 | 320 | 15 | 0 | 18 | 14 | 1.500 | 400 | 800 | 0 | 0 | `spider-fang` físico 5, 1.500 ms |
| `bandit-lurker` | 14 | 480 | 17 | 0 | 30 | 20 | 500 | 600 | 1.000 | 0 | 0 | `bandit-blade` físico 8, 1.800 ms |
| `wandering-wisp` | 16 | 420 | 0 | 22 | 16 | 44 | 0 | 800 | 500 | 0 | 0 | `wisp-spark` mágico 8, 1.900 ms |
| `bone-warden` | 18 | 700 | 18 | 0 | 58 | 20 | 0 | 0 | 500 | 500 | 0 | `rusted-greatblade` físico 12, 2.600 ms |
| `veiled-weaver` | 13 | 630 | 14 | 0 | 26 | 18 | 1.000 | 300 | 500 | 0 | 0 | `weaver-fang` físico 6, 1.700 ms |
| `outlaw-captain` | 16 | 815 | 17 | 0 | 40 | 28 | 0 | 0 | 1.200 | 800 | 0 | `captain-sabre` físico 10, 2.000 ms |
| `grieving-banshee` | 19 | 685 | 0 | 22 | 20 | 56 | 0 | 1.000 | 500 | 0 | 0 | `banshee-touch` mágico 10, 2.100 ms |
| `hollow-oak-guardian` | 20 | 2.340 | 24 | 0 | 62 | 50 | 0 | 0 | 500 | 500 | 40 | `oak-slam` físico 16, 2.800 ms |

Atributos primários (exibição): urso 22/0/24/6/2; aranha 16/0/14/22/2; salteador 24/0/20/20/4; fogo-fátuo 0/30/14/18/18; esqueleto 34/0/36/6/4; tecelã 18/0/24/26/4; capitão 30/0/30/22/6; alma penada 0/38/22/24/26; guardião 44/0/56/8/10 (ordem: força, inteligência, vitalidade, agilidade, espírito).

### 2.4 Habilidades de monstro (só elites e chefe)

Todas no formato de `monsterSkill()` (`mvp-dungeon.ts:17-27`: `owner: monster`, ranks 1 a 5 com os mesmos efeitos por rank, custo de mana zero). Valores de rank 1 abaixo. Só usam tipos de efeito que o motor já executa (`combat-content.ts:60-101`): nenhuma mudança de motor.

| Monstro | ID da habilidade | Alvo | Recarga | Conjuração | Efeitos (rank 1) |
| --- | --- | --- | ---: | ---: | --- |
| Tecelã Venenosa | `weaver-web` "Teia Peçonhenta" | inimigo | 10 s | 0,5 s | Modificador nocivo: velocidade de ataque −3.000 bps por 6 s. Periódico: dano físico (veneno), tick 1 s por 5,1 s, fixo 2 + 13,75% do ataque. |
| Capitão Salteador | `captain-rally` "Brado de Comando" | si | 14 s | 0,5 s | Barreira de 35 por 10 s. Modificador benéfico: ataque físico +15% por 8 s (alvo de dissipação dos jogadores). |
| Alma Penada | `banshee-wail` "Lamento Sepulcral" | inimigo | 11 s | 1,5 s | Dano mágico fixo 6 + 49,5% do ataque mágico. Dissipação: remove 1 efeito benéfico (barreira ou bônus) do alvo. |
| Guardião do Carvalho Oco | `guardian-root-lash` "Chicote de Raízes" | inimigo | 9 s | 1,2 s | Dano físico fixo 7 + 49,5% do ataque. Controle: atordoamento de 1,2 s. |
| | `guardian-thorn-rain` "Chuva de Espinhos" | todos os inimigos | 13 s | 1,5 s | Periódico: dano físico, tick 1 s por 4,1 s, fixo 4 + 19,25% do ataque. |
| | `guardian-ancient-sap` "Seiva Antiga" | si | 20 s | 1,5 s | Cura fixa 80 + 50% do poder de cura. Barreira de 65 por 8 s. Condição `self-hp-below` 5.000 bps; é interrompível por classes com interrupção. |

Ordem de prioridade do chefe: Seiva (HP abaixo de 50%), Chicote, Chuva. Sem fases (D-124): é só a prioridade genérica das ações e a condição de HP que já existe (`SkillCondition`). As elites têm uma habilidade `always`. A Tecelã cobre "controle e periódico"; o Capitão, "barreira e modificador"; a Alma Penada, "dissipação"; o chefe, "controle, periódico, cura, barreira". "Interrupção" já existe nas habilidades de classe e entra como contrajogo da Seiva.

### 2.5 Critério dos números

**Âncoras no nível 10.** `den-wolf` (nível 6): HP 130, ataque 15, def. física 14, def. mágica 8. `bristleback-boar` (nível 7): HP 260, ataque 17, def. física 26, def. mágica 12. `ancient-tusk` (nível 9): HP 810, ataque 15, def. física 32, def. mágica 18, bloqueio 500. O Urso (nível 10) fica na mesma escala **de dano** (ataque 15, def. mágica 12, bloqueio 300) e com mais **duração** (HP 440 contra 260, def. física 34 contra 26). O ataque de combate dos monstros comuns varia de 14 a 18 do nível 10 ao 19: o que escala é a defesa e o HP, porque o HP do personagem quase não cresce (medido: nível 10 de 193 a 283; nível 20 de 193 a 367, perfil `planned`, sem equipamento) e o ataque dele cresce de 80–84 para 136–140.

**Regra de escalonamento (hipótese).** HP de tanque cerca de 39 a 44 por nível (Urso 440 no 10, Esqueleto 700 no 18); HP de dano físico ou mágico de 26 a 34 por nível; elite cerca de 1,5 vez o comum do mesmo papel; chefe 2.340 (cerca de 2,9 vez o `ancient-tusk` de 810, com nível 20 contra 9). Defesa dos tanques cresce de 34 a 58. A defesa mágica dos conjuradores sobe de 44 a 56. Meta de duração do comum: 5 a 20 s (`investigationThresholds.commonEncounterMs`, `six-classes.ts:26`). Resultado: Guerreiro de 8 a 19 s, classes rápidas de 3 a 11 s, Clérigo e Paladino de 13 a 31 s nas elites e comuns mais duros.

**Medições no motor (60 encontros, perfil `planned`, sem equipamento nem poções, HP e MP cheios).** Valores no **nível do monstro** (e no nível mínimo da localidade quando diferente); mediana p50 de duração e perda média de HP. Âncoras dos atuais no nível 10 (mesma ferramenta): `den-wolf` de 1,2 s (Ladino) a 5,9 s (Clérigo e Paladino), Guerreiro 4,8 s; `bristleback-boar` de 3,1 s (Arqueiro) a 11,9 s (Paladino), Guerreiro 6,4 s; `ancient-tusk` de 13 s a 37 s com perda de 31% a 48% do HP.

| Monstro (nível do personagem) | Guerreiro | Arqueiro | Mago | Ladino | Clérigo | Paladino |
| --- | --- | --- | --- | --- | --- | --- |
| Urso (10) | 11 s, −27% | 6 s, −17% | 8 s, −23% | 7 s, −26% | 20 s, −22% | 20 s, −35% |
| Aranha (10) | 8 s, −36% | 5 s, −24% | 6 s, −30% | 5 s, −32% | 13 s, −30% | 16 s, −47% |
| Tecelã (10) | 19 s, −53% | 10 s, −40% | 11 s, −37% | 10 s, −48% | 25 s, −49% | 24 s, −53% |
| Salteador (14) | 11 s, −36% | 6 s, −23% | 6 s, −27% | 5 s, −29% | 19 s, −41% | 20 s, −44% |
| Fogo-fátuo (14) | 8 s, −40% | 4 s, −26% | 6 s, −32% | 5 s, −29% | 17 s, −29% | 18 s, −50% |
| Capitão (14) | 16 s, −35% | 9 s, −28% | 11 s, −35% | 9 s, −35% | 31 s, −50% | 30 s, −55% |
| Esqueleto (17) | 12 s, −26% | 7 s, −17% | 8 s, −22% | 8 s, −34% | 22 s, −29% | 22 s, −36% |
| Fogo-fátuo (17) | 8 s, −36% | 4 s, −20% | 6 s, −29% | 3 s, −22% | 16 s, −18% | 14 s, −37% |
| Alma Penada (17) | 14 s, −38% | 6 s, −20% | 8 s, −28% | 7 s, −27% | 26 s, −32% | 22 s, −48% |
| Chefe (19; limite 180 s) | 40 s, −51% | 29 s, −51% | 26 s, −39% | 22 s, −43% | 95 s, −68% | 91 s, −75% |

Vitórias: 100% em todas as células, exceto Clérigo contra o chefe no nível 19 (98%). Chefe no nível 22: 18 a 80 s, vitórias 100%. Os p95 do chefe chegam a 104 s (Clérigo, nível 19), por isso a duração máxima proposta de 180 s (seção 3.5). A leitura vale para o personagem **sem equipamento**: equipamento e poções melhoram o resultado.

**Resultado de 12 h em cada localidade** (mesmo perfil, classes de Guerreiro a Paladino; faixa entre as seis classes):

| Localidade (nível testado) | Encontros/h | XP/h | Ouro/h | Equip./h | Mortes/h |
| --- | --- | --- | --- | --- | --- |
| L1 (10) | 77 a 136 | 2.283 a 4.041 | 629 a 1.124 | 0,4 a 1,8 | 0,0 a 0,4 |
| L1 (13) | 90 a 156 | 2.648 a 4.650 | 742 a 1.303 | 0,8 a 2,1 | 0,0 a 0,1 |
| L2 (14) | 76 a 135 | 2.918 a 5.278 | 852 a 1.534 | 0,8 a 1,3 | 0,0 a 0,4 |
| L2 (16) | 85 a 146 | 3.348 a 5.778 | 980 a 1.682 | 0,8 a 1,8 | 0,0 |
| L3 (17) | 80 a 149 | 3.673 a 6.838 | 1.099 a 2.041 | 0,5 a 1,3 | 0,0 |
| L3 (20) | 90 a 172 | 4.185 a 7.958 | 1.251 a 2.375 | 0,5 a 1,8 | 0,0 |
| L4 chefe (19) | 24 a 68 | 2.078 a 6.135 | 628 a 1.841 | 0,7 a 2,1 | 0,0 a 0,9 |
| L4 chefe (21) | 26 a 77 | 2.288 a 6.960 | 689 a 2.103 | 0,7 a 2,2 | 0,0 a 0,3 |

Referência de Campos Verdes no nível 10 (mesma ferramenta, `greenFieldsGear`): 128 a 207 encontros/h, 1.519 a 2.421 XP/h, 318 a 509 ouro/h, 0,3 a 1,3 equipamento/h. A região 2 rende de 1,4 a 1,9 vez o XP, de 1,8 a 2,3 vezes o ouro e cerca de 1 equipamento/h, como a expedição atual (`implementation-plan.md:788`: 0,99).

**Horas por nível (estimativa pela mediana das classes, nível = XP da curva 50·L², `experimental-vertical-slice.ts:53`).** Nível 10 a 11: cerca de 1,8 h (5.000 XP a 2.850 XP/h). Nível 13 a 14: cerca de 2,6 h. Nível 16 a 17: cerca de 3,0 h. Nível 19 a 20: cerca de 4 h. Do nível 10 ao 20: cerca de 28 h em caça, sem contar poções e equipamento. Experimental, só uma ordem de grandeza.

---

## 3. Encontros e drops por localidade

### 3.1 Curva de XP e ouro

- **XP.** Comum: 2,4 por nível do monstro (arredondado). Elite: 2 vezes o comum do mesmo nível. Âncora de Campos Verdes: lobo (nível 1) 10 XP e javali (nível 3) 16 XP, `experimental-vertical-slice.ts:77,86`. A curva de XP do personagem é 50·L² (`:53`); o XP é fixo por encontro (D-133, sem escalonamento).
- **Ouro.** Âncora: lobo 1 a 3, javali 2 a 5 (`:77,86`); Covil: 16 a 27, 21 a 37, 27 a 43 por etapa e 80 a 134 no chefe (`mvp-dungeon.ts:111,116,125,136`). Região 2: comum cerca de 0,7 por nível do monstro (média), elite cerca de 2 vezes o comum do mesmo nível, chefe cerca de 2 vezes o Esqueleto Guardião.
- Pacing: busca de 4 s (`mvp-gear.ts:100`), regras `classGearExpeditionRules`, sem alteração. Chefe com `maxDurationMs` próprio (seção 3.5).

### 3.2 Encontros

Pesos em BPS (10.000 = 100%). Todos os encontros são de um só monstro (modo solo).

| Localidade | Monstro | Peso | XP | Ouro (mín.–máx.) |
| --- | --- | ---: | ---: | --- |
| L1 `eldoria-outskirts` | `forest-bear` | 5.500 | 24 | 5–9 |
| | `giant-spider` | 3.500 | 29 | 6–10 |
| | `veiled-weaver` (elite) | 1.000 | 62 | 12–20 |
| L2 `whispering-thicket` | `bandit-lurker` | 6.000 | 34 | 7–13 |
| | `wandering-wisp` | 3.000 | 38 | 8–14 |
| | `outlaw-captain` (elite) | 1.000 | 77 | 17–27 |
| L3 `mist-hollow` | `wandering-wisp` | 3.000 | 38 | 8–14 |
| | `bone-warden` | 6.000 | 43 | 10–16 |
| | `grieving-banshee` (elite) | 1.000 | 91 | 21–33 |
| L4 `hollow-oak-clearing` | `hollow-oak-guardian` (chefe) | 10.000 | 90 | 20–34 |

O XP do chefe (90, cerca de 2 vezes o Esqueleto Guardião) foi reduzido de 160 depois que o Mago rendia mais XP por hora no chefe (11.573 contra cerca de 6.500 na caça); com 90, o chefe fica abaixo ou igual à caça para todas as classes (2.078 a 6.135 contra 3.673 a 6.838).

### 3.3 Drops de materiais e poções

| Monstro | Material novo ou existente | Chance (bps) | Qtd. | Poção menor (bps) |
| --- | --- | ---: | ---: | ---: |
| `forest-bear` | `bear-hide` (novo) | 3.000 | 1 | 600 |
| `giant-spider` | `spider-silk` (novo) | 3.000 | 1 | 600 |
| `veiled-weaver` | `spider-silk` | 8.000 | 2 | 2.500 |
| `bandit-lurker` | `iron-ore` (existente) | 1.500 | 2 | 1.200 |
| `wandering-wisp` | `moonbloom` (novo) | 1.500 | 1 | 800 |
| `outlaw-captain` | `iron-ore` | 5.000 | 3 | 3.000 |
| `bone-warden` | `iron-ore` | 2.500 | 2 | 1.000 |
| `grieving-banshee` | `moonbloom` | 5.000 | 3 | 3.000 |
| `hollow-oak-guardian` | `hollow-oak-fragment` (novo) | 10.000 | 1 | 3.000 (proposta; a medição usou 5.000) |

### 3.4 Drops de equipamentos (IDs reais do catálogo `inventory-0.1.0-experimental.7`)

D-331: nenhum equipamento-base novo além dos acessórios; as raridades altas ficam mais prováveis. Três tabelas de pesos de raridade, na ordem Comum, Incomum, Raro, Épico, Lendário (a de Campos Verdes é `[8.500, 1.300, 200, 0, 0]`, `mvp-gear.ts:128`; a do chefe do Covil é `[6.000, 2.800, 1.000, 200, 0]`, `:130`):

| Fonte | Pesos propostos | Observação |
| --- | --- | --- |
| Comum da região 2 | `[7.000, 2.400, 550, 50, 0]` | Épico 0,5%. |
| Elite da região 2 | `[4.500, 3.500, 1.700, 300, 0]` | |
| Chefe da região 2 | `[3.000, 3.300, 2.800, 900, 0]` | Lendário continua 0 até a M4.07 decidir os itens Lendários (`implementation-plan.md:815`). |

Itens por fonte (chance **por item**, em bps, por encontro):

| Grupo | Itens | Comuns | Elites | Chefe |
| --- | --- | ---: | ---: | ---: |
| Armaduras de classe (nível 7 e 8) | `battle-helm`, `battle-cuirass`, `consecrated-helm`, `consecrated-mail`, `scout-hood`, `scout-jerkin`, `shadow-mask`, `shadow-vest`, `arcane-hat`, `arcane-robe`, `devout-mitre`, `devout-vestments` (12, `classArmorIds`) | 2 | 16 | 7 |
| Armas de classe (nível 10) | `tuskbreaker-axe`, `oathkeeper-mace`, `oakheart-longbow`, `fang-stiletto`, `emberheart-staff`, `pilgrim-staff` (6, `classWeaponIds`) | 2 | 16 | 12 |
| Mãos secundárias (nível 6) | `wooden-shield`, `leather-quiver`, `enchanted-grimoire`, `poison-pouch` | 2 | 10 | 9 |
| Armas de patamar 2 (nível 6) | `iron-axe`, `iron-longsword`, `hunter-bow`, `runed-staff`, `steel-dagger`, `iron-mace` | 1 | 0 | 0 |

Acessórios novos (seção 4), chance por item em bps:

| Fonte | Acessório | Comum | Elite | Chefe |
| --- | --- | ---: | ---: | ---: |
| L1 comuns (urso, aranha) | `thornwood-ring` | 8 | | |
| L1 elite (tecelã) | `bramble-necklace`, `thornwood-ring` | | 150 cada | |
| L2 comuns (salteador) | `outlaw-signet` | 6 | | |
| L2 comuns (fogo-fátuo) e L3 comuns | `moonlit-pendant` | 6 | | |
| L2 elite (capitão) | `outlaw-signet` | | 150 | |
| L3 elite (alma penada) | `moonlit-pendant` | | 150 | |
| L4 chefe | `heartwood-amulet`, `heartwood-ring` | | | 60 cada |

Medido: 0,3 a 2,1 equipamentos por hora na caça (média cerca de 1,1), 0,7 a 2,2 no chefe (12 h, seis classes). A caça segue a taxa de Campos Verdes (0,99 por hora) e deve ser recalibrada na M4.07 (a razão de D-292 não vale para solo contra solo).

### 3.5 Segundo chefe: fragmentos (D-086) e duração

- **Referência atual.** O `ancient-tusk` derruba `ancient-tusk-fragment` com 100% de chance, 2 por chefe (`mvp-dungeon.ts:138`). Seis receitas de armas de classe custam 60 fragmentos cada (`professions.ts:157`), cerca de 2 h de trio no Covil (comentário em `professions.ts:164-165`).
- **Proposta.** `hollow-oak-fragment` ("Fragmento do Carvalho Oco"), 100% de chance, 1 por chefe derrotado. Os fragmentos fabricam os dois acessórios de cerne (seção 6, receitas R08 e R09), 80 fragmentos cada, com raridade Rara garantida (proteção contra azar frente ao drop de 0,6% por acessório). Ritmo medido de 24 a 68 abates por hora (nível 19, perfil sem equipamento): de 80 fragmentos em cerca de 1,2 h (Mago) a 3,3 h (Clérigo). Alvo: de 2 a 3 h por receita; ajuste final pelo simulador.
- **Duração máxima.** `maxDurationMs: 180_000` (180 s) no encontro do chefe. Justificativa: p95 medido de 24 a 104 s; a meta de pacing do plano é 30–120 s para chefe; o limite de 60 s das regras atuais (`encounterMaxMs`, `experimental-vertical-slice.ts:55`) encerraria o combate sem vitória para Clérigo e Paladino (p50 de 91 a 95 s). A dungeon usa 120 s para o chefe do Covil (`mvp-dungeon.ts:135`). A proposta pede um `maxDurationMs?` opcional em `LocationEncounter` (hoje só `DungeonStage` tem, `game-types/src/activity.ts:57-58`), aditivo, com regressão dos executores históricos.
- **Risco (D-288).** A primeira derrota encerra a expedição. No nível 19 sem equipamento e sem poções, Clérigo e Paladino perdem de 0,1 a 0,9 vez por hora no chefe (vitória de 96% a 99,7%). Por isso o nível mínimo do chefe é 19, não 20.

---

## 4. Acessórios novos (6; de 0 a 8)

Total de equipamentos-base: 52 + 6 = **58**, dentro do teto de D-235 (60). Todos servem a todas as classes, como `copper-ring` e `silver-ring` (`experimental-inventory.ts:143,145`). Nível mínimo entre 10 e 19: ficam no **patamar 3** (nível mínimo 10 em diante, `equipmentTierMinimumLevels`, `enhancement.ts:13`), então aprimoramento, reciclagem e preço de NPC existentes valem **sem novo patamar**. Exigem catálogo `inventory-0.1.0-experimental.8`. Referências de orçamento: `fang-amulet` nível 6 (vida 30, defesas 3+3, `experimental-inventory.ts:65-75`), `boar-tusk-pendant` nível 4 (vida 15, ataque 2, `:144`), `copper-ring` nível 3 (crítico 150, `:143`), `silver-ring` revisado (vida 15, def. mágica 7, `:197`), armas de classe nível 10 (ataque 8, `:240-245`). Raridade soma +15% por nível (`:112`).

| # | ID | Nome | Espaço | Nível mín. | Atributos (Comum) | Fonte |
| ---: | --- | --- | --- | ---: | --- | --- |
| A1 | `thornwood-ring` | Anel de Espinheira | ring | 12 | crítico +200 bps, ataque físico +3 | Drop L1; receita R04 (Incomum) |
| A2 | `bramble-necklace` | Colar de Espinheira | neck | 12 | vida +36, def. física +5, ataque físico +3 | Drop da elite de L1; receita R05 (Incomum) |
| A3 | `outlaw-signet` | Sinete do Salteador | ring | 15 | crítico +250 bps, esquiva +150 bps, vel. de ataque +150 bps | Drop L2; receita R06 (Rara) |
| A4 | `moonlit-pendant` | Pendente do Luar | neck | 16 | mana máx. +25, ataque mágico +5, def. mágica +6, poder de cura +4 | Drop L2 e L3; receita R07 (Rara) |
| A5 | `heartwood-amulet` | Amuleto de Cerne | neck | 19 | vida +50, def. física +5, def. mágica +5 | Chefe L4 (drop 0,6% e fragmentos, R08, Rara) |
| A6 | `heartwood-ring` | Anel de Cerne | ring | 19 | ataque físico +4, ataque mágico +4, vida +25 | Chefe L4 (drop 0,6% e fragmentos, R09, Rara) |

Colares passam de 2 para 5 e anéis de 2 para 5 (`classGearInventoryContent`: pescoço `fang-amulet`, `boar-tusk-pendant`; anel `copper-ring`, `silver-ring`). Sobram 2 vagas sob o teto de 60.

---

## 5. Materiais e coleta

### 5.1 Materiais novos (10) e ícones existentes

| # | ID | Nome | Tipo | Origem | Ícone existente (`labels.ts:107-125`) |
| ---: | --- | --- | --- | --- | --- |
| 1 | `silver-ore` | Minério de prata | matéria-prima (mineração) | nó de coleta | `ore` |
| 2 | `silver-ingot` | Barra de prata | refino (Ferraria) | R10 | `ingot` |
| 3 | `ironwood-log` | Tora de pau-ferro | matéria-prima (lenhador) | nó de coleta | `log` |
| 4 | `ironwood-plank` | Tábua de pau-ferro | refino (Marcenaria) | R12 | `plank` |
| 5 | `moonbloom` | Flor-da-lua | matéria-prima (herbalismo) | nó de coleta e fogo-fátuo | `leaf` |
| 6 | `moonbloom-essence` | Essência de flor-da-lua | refino (Alquimia) | R01 | `spark` |
| 7 | `spider-silk` | Seda de aranha | drop de combate | aranha e tecelã | `fiber` |
| 8 | `silk-cloth` | Tecido de seda | refino (Costura) | R14 | `cloth` |
| 9 | `bear-hide` | Pelego de urso | drop de combate | urso | `hide` |
| 10 | `hollow-oak-fragment` | Fragmento do Carvalho Oco | fragmento de chefe | chefe L4 | `tusk` (como o fragmento atual) |

Nenhum é Pó de aprimoramento (D-315). Os 9 primeiros entram em `stackIds` do catálogo `.8`; o fragmento também.

### 5.2 Nós de coleta (3 novos; um por profissão de coleta, material de terceiro patamar)

Curva profissional: XP do nível L ao seguinte = 50 + 25·L + 10·L² (`professions.ts:136-138`; nível 8 com 2.450 XP acumulados, nível 10 com 4.425). Nós atuais: nível 1 e 5, ciclos de 30 e 45 s, XP 4 e 8 (`professions.ts:17-45`).

| ID do nó | Local | Profissão | Nível prof. | Ciclo | Rendimento | XP/ciclo | Adicional |
| --- | --- | --- | ---: | ---: | --- | ---: | --- |
| `eldoria-outskirts:moonbloom-glade` | L1 | herbalism | 6 | 45 s | `moonbloom` ×1 | 10 | +1 a 10% |
| `whispering-thicket:silver-seam` | L2 | mining | 8 | 60 s | `silver-ore` ×1 | 14 | +1 a 15% |
| `whispering-thicket:ironwood-copse` | L2 | woodcutting | 8 | 60 s | `ironwood-log` ×1 | 14 | +1 a 15% |

Os nós apontam para localidades de caça só como rótulo, como os atuais apontam para `green-fields` (a coleta é atividade de profissão, independente do combate, D-115; `professions.service.ts:99`).

### 5.3 Preços de NPC sugeridos (Mercador)

O Mercador **não passa a vender** nenhum material novo: a validação de arbitragem (`npc-catalog.ts:138-170`) só avalia receitas cujos insumos o Mercador fornece, e todas as receitas novas usam algum insumo da região 2; o piso de venda continua o dos materiais do patamar 1 (`npc.ts:44-50`). O Mercador **compra** (`stackPurchases`), no padrão de `npc.ts:51-69`: matéria-prima do patamar seguinte e drops a 3 de ouro, refinos de 1,33 a 1,67 vez o custo de comprar os insumos (`iron-ingot` 15 de 3 minérios a 3; `oak-plank` 8 de 2 toras a 3).

| Item | Compra pelo Mercador | Cálculo |
| --- | ---: | --- |
| `silver-ore` | 5 | acima do ferro (3) |
| `silver-ingot` | 25 | 3 × 5 × 1,67 |
| `ironwood-log` | 5 | acima do carvalho (3) |
| `ironwood-plank` | 13 | 2 × 5 × 1,33 |
| `moonbloom` | 4 | acima da folha-de-prata (1, `:55`) |
| `moonbloom-essence` | 16 | 3 × 4 × 1,33 |
| `spider-silk` | 4 | drop, como `boar-tusk` e `wolf-pelt` (3) |
| `silk-cloth` | 16 | 3 × 4 × 1,33 |
| `bear-hide` | 4 | drop |
| `hollow-oak-fragment` | não comprado | como `ancient-tusk-fragment` (`npc.ts` não o lista) |

Renda de coleta pura: cerca de 350 ouro por hora por nó (5 por ciclo de 60 s mais 15% de bônus ≈ 69 itens/h × 5), contra 120 (cobre) e 276 (ferro) hoje e 630 a 2.375 na caça.

Checagem do preço de revenda: o preço de NPC de equipamento é `tierOnePrices × 1, 3 ou 6` (`npc.ts:14-15`); acessórios de nível 12 a 19 são do patamar 3 (×6): Comum 36, Incomum 90, Rara 240, Épica 600. Cada receita da seção 6 custa em insumos (preço de compra do Mercador) mais ouro **mais** que o produto vale revendido ao Mercador (R04 103 contra 90; R05 127 contra 90; R06 296 contra 240; R07 252 contra 240; R08 e R09 251 contra 240; R11 200 contra 120; R13 169 contra 120; R15 87 contra 40). Fabricar para revender ao Mercador nunca dá lucro, mesmo se a validação estrita não alcançar essas receitas.

---

## 6. Receitas novas (15; total 39 de 20–40, D-236)

Hoje 24: Ferraria 8, Marcenaria 7, Costura 6, Joalheria 2, Alquimia 1 (`professions.ts:53-137,167-186,193-226`). Proposta: Alquimia +3 (total 4), Joalheria +6 (total 8), Ferraria +2 (10), Marcenaria +2 (9), Costura +2 (8). Todas por nível (`unlockLevel` igual ao `minimumLevel`, D-101/D-307); nenhuma por loot nem NPC. Raridade fixa na receita (D-099). `rejectDependencyCycles`: sem ciclos. Nenhum produto é o pó.

| # | ID | Profissão | Nível | Insumos | Ouro | Produto | Duração | XP |
| ---: | --- | --- | ---: | --- | ---: | --- | ---: | ---: |
| R01 | `distill-moonbloom-essence` | alchemy | 5 | `moonbloom` ×3 | 0 | `moonbloom-essence` ×1 | 40 s | 12 |
| R02 | `brew-concentrated-potion` | alchemy | 7 | `silverleaf` ×4, `moonbloom-essence` ×1 | 6 | `minor-health-potion` ×6 | 60 s | 30 |
| R03 | `brew-potion-reserve` | alchemy | 9 | `silverleaf` ×6, `moonbloom-essence` ×2 | 12 | `minor-health-potion` ×10 | 120 s | 45 |
| R04 | `cast-thornwood-ring` | jewelcrafting | 7 | `silver-ingot` ×2, `ironwood-plank` ×1 | 40 | `thornwood-ring` Incomum | 75 s | 40 |
| R05 | `carve-bramble-necklace` | jewelcrafting | 8 | `ironwood-plank` ×2, `silk-cloth` ×1, `silver-ingot` ×1 | 60 | `bramble-necklace` Incomum | 100 s | 55 |
| R06 | `cast-outlaw-signet` | jewelcrafting | 9 | `silver-ingot` ×4, `silk-cloth` ×1, `iron-ingot` ×2 | 150 | `outlaw-signet` Rara | 120 s | 80 |
| R07 | `cut-moonlit-pendant` | jewelcrafting | 10 | `silver-ingot` ×2, `moonbloom-essence` ×3, `linen-cloth` ×1 | 150 | `moonlit-pendant` Rara | 120 s | 100 |
| R08 | `forge-heartwood-amulet` | jewelcrafting | 10 | `hollow-oak-fragment` ×80, `silver-ingot` ×3, `ironwood-plank` ×2 | 150 | `heartwood-amulet` Rara | 180 s | 100 |
| R09 | `forge-heartwood-ring` | jewelcrafting | 10 | `hollow-oak-fragment` ×80, `silver-ingot` ×3, `ironwood-plank` ×2 | 150 | `heartwood-ring` Rara | 180 s | 100 |
| R10 | `smelt-silver-ingot` | blacksmithing | 8 | `silver-ore` ×3 | 10 | `silver-ingot` ×1 | 40 s | 18 |
| R11 | `forge-iron-longsword` | blacksmithing | 9 | `iron-ingot` ×4, `silver-ingot` ×2 | 90 | `iron-longsword` Rara | 150 s | 70 |
| R12 | `saw-ironwood-plank` | carpentry | 8 | `ironwood-log` ×2 | 0 | `ironwood-plank` ×1 | 40 s | 18 |
| R13 | `craft-enchanted-grimoire` | carpentry | 9 | `ironwood-plank` ×3, `moonbloom-essence` ×2, `linen-cloth` ×2 | 90 | `enchanted-grimoire` Rara | 140 s | 65 |
| R14 | `weave-silk-cloth` | tailoring | 7 | `spider-silk` ×3 | 0 | `silk-cloth` ×1 | 40 s | 16 |
| R15 | `sew-leather-jerkin` | tailoring | 9 | `bear-hide` ×4, `silk-cloth` ×2, `tanned-leather` ×1 | 30 | `leather-jerkin` Rara | 120 s | 60 |

Os produtos existentes (`iron-longsword`, `enchanted-grimoire`, `leather-jerkin`) são equipamentos-base já no catálogo (nível 6, 6 e 4): receitas dão as **raridades melhores** que o D-331 pede. O vendedor de receitas da Capital não muda. A cadeia entre profissões: herbalismo (Flor-da-lua) → Alquimia (essência) → Joalheria, Marcenaria; mineração e lenhador → Ferraria e Marcenaria → Joalheria; combate (seda, pelego) → Costura.

---

## 7. Missões (10, cadeia linear; D-332)

Cadeia linear, uma recompensa única por conta, só ouro, poção menor e materiais básicos do patamar 1 (todos já no catálogo: `minor-health-potion`, `copper-ore`, `pine-log`, `silverleaf`, `flax-fiber`). Sem equipamento, sem pó (D-315). Total: 950 de ouro, 40 poções e 60 materiais, cerca de 2,4 h de expedição no nível 10 em Campos Verdes (420 de ouro por hora medidos); isso é pequeno frente ao gasto esperado de aprimoramento (~4.000 de ouro no patamar 1, `enhancement.ts:25-27`). A venda dos materiais ao Mercador rende 1 de ouro cada (`npc.ts:53-56`).

Legenda da derivabilidade: **Sim** = coluna ou linha existente; **Sim (jsonb)** = o fato está num `jsonb` e exige consulta por JSON; **Ressalva** = o fato existe, mas com leitura menos direta. Nenhum objetivo é **inderivável hoje**.

| # | ID | Título | Descrição | Objetivo | Recompensa | Onde o fato existe hoje (`apps/api/src/db/schema.ts`) |
| ---: | --- | --- | --- | --- | --- | --- |
| Q1 | `recruit-first-hero` | Primeiro herói | Crie um personagem na Início. | Conta com pelo menos 1 personagem criado | 50 ouro, 5 poções | **Sim.** `game.characters` (linhas por `account_id`; a exclusão é lógica por `deleted_at`, `:60-80`). Contar linhas, incluindo excluídas, para a missão não regredir. |
| Q2 | `first-expedition` | A primeira expedição | Vença um encontro em Campos Verdes. | `location-victories` em `green-fields` ≥ 1 | 60 ouro, 10 `copper-ore` | **Sim (ressalva).** `game.activities.runner_id` com formato `pve-solo:green-fields:<versão>` (`pve-runner.ts:189`); `activities.account_id`, `started_at`. Não há coluna `location_id`: filtrar por prefixo do `runner_id`, ou mapear os executores do conteúdo. |
| Q3 | `spend-attribute-points` | Pontos bem gastos | Distribua pontos livres de atributo. | Algum personagem com pontos alocados (soma de força, inteligência, vitalidade, agilidade e espírito ≥ 1) | 60 ouro, 10 `pine-log` | **Sim.** `game.characters.allocated_strength`, `allocated_intelligence`, `allocated_vitality`, `allocated_agility`, `allocated_spirit`. Pode regredir após a redefinição (`economy_operations.kind = 'character-reset'`); reivindicar recalcula no momento. |
| Q4 | `learn-first-skill` | Primeira habilidade | Aprenda uma habilidade. | Algum personagem com habilidade aprendida | 60 ouro, 5 poções | **Sim.** `game.character_skills` (`character_id`, `skill_id`, `rank`, `:96-103`). |
| Q5 | `first-craft` | Mãos à obra | Fabrique uma unidade em uma profissão de produção. | `recipe-crafted` ≥ 1 (qualquer receita) | 80 ouro, 10 `flax-fiber` | **Sim.** `game.character_professions` (`profession_id`, `experience`, `:594-604`); coleta e produção compartilham a tabela, então filtrar pelo `profession_id` de produção. Alternativa: `activity_settlements.summary -> profession -> completed` (jsonb). |
| Q6 | `merchant-visit` | Negócio na Capital | Compre ou venda algo ao Mercador. | Ao menos 1 operação de Mercador | 60 ouro, 10 `silverleaf` | **Sim.** `game.economy_operations` com `kind in ('npc-buy', 'npc-sell')` (`:200-218`). |
| Q7 | `first-market-listing` | Primeiro anúncio | Anuncie um item no mercado entre jogadores. | Ao menos 1 anúncio criado pela conta | 80 ouro, 5 poções | **Sim.** `game.market_listings.seller_account_id` (`:279-300`) ou `economy_operations.kind = 'market-list'`. A compra também é derivável: `game.market_trades.buyer_account_id` (`:351-362`). |
| Q8 | `clear-fang-den` | Covil das Presas | Conclua uma run completa do Covil das Presas com o trio. | Dungeon com `clears >= 1` | 150 ouro, 10 poções | **Sim (jsonb).** `game.activity_settlements.summary ->> 'clears'` (`activity-results.ts:37`), juntando `activities.runner_id` com prefixo `pve-dungeon:fang-den:` (`pve-runner.ts:189`). Não há coluna própria para runs concluídas. |
| Q9 | `arena-training` | Treino de arena | Faça uma partida de treinamento na arena. | Ao menos 1 treino concluído | 100 ouro, 10 `flax-fiber` | **Sim.** `game.arena_training_matches` (`account_id`, `:503-520`). |
| Q10 | `enter-eldoria` | Rumo ao Bosque de Eldoria | Vença 10 encontros na Orla do Bosque. | 10 vitórias em `eldoria-outskirts` (exige nível 10) | 250 ouro, 10 poções, 10 `pine-log` | **Sim (jsonb).** `activity_settlements.summary -> totals ->> 'victories'` somado por `runner_id` com prefixo `pve-solo:eldoria-outskirts:`; nível mínimo já imposto na API (`activities.service.ts:465`). |

Observações para a M4.06.e1/e2:
- Três fatos vêm de `jsonb` ou de prefixo de `runner_id` (Q2, Q8, Q10). A leitura percorre `activity_settlements` da conta por junção com `activities`. É aceitável para a alternativa A (cálculo sob demanda e na reivindicação), mas deve ter índice se a medição mostrar custo. A alternativa B (contadores) só se justificaria com abates por monstro (fora do escopo).
- Os fatos de Q3 e Q4 podem regredir (redefinição). A cadeia é linear e a reivindicação recalcula tudo sob o lock da conta, então a regressão só adia a missão.
- Q8 vem antes de Q9 e Q10 por exigir o nível 6 e os três personagens; é a missão mais longa. Recomendação: se a validação com jogadores mostrar bloqueio, permitir reivindicar fora de ordem as missões cujas condições já valem (muda D-332, "linear").

---

## 8. Recomendações para as pendências (uma linha cada)

- **P-02.** Manter o nível mínimo por localidade, checado por personagem (D-113, D-115), sem tabela nova; coleta da região 2 por nível profissional (seção 5.2).
- **P-03 (regra de contagem).** Contar o catálogo inteiro, dungeon incluída: 14 = 8 comuns, 4 elites, 2 chefes, com `den-wolf` comum, `bristleback-boar` elite e `ancient-tusk` chefe (seção 2.1); categoria e família ficam em dado de taxonomia em `game-content`, fora de `MonsterDefinition`.
- **P-05.** O Covil das Presas continua sendo a única dungeon; documentar no guia que acima do nível 10 não há conteúdo em trio e deixar a revisão de D-292 em níveis altos para a M4.07.
- **P-07.** Receitas novas só por nível (sem receita por loot), 15 novas até 39 no total, com Alquimia 1 para 4 e Joalheria 2 para 8 (seção 6); fica 1 vaga sob o teto de 40.
- **P-08.** Um nó por profissão de coleta (3 nós), três refinos, três drops de combate e um fragmento (10 materiais novos), com compra pelo Mercador sem venda nova (seção 5).
- **P-11.** Um sprite estático por monstro novo (9) e 4 cenários de combate, sem folha de movimento; os aliases das duas bases só como fallback (seção 9).
- **P-13.** Usar a tabela de XP, ouro e drops desta proposta como parâmetros iniciais isolados em `world-*.ts` e medir no simulador (M4.06.h) nos níveis 10, 15, 20 e 30; calibração final na M4.07.
- **P-14.** Publicar `category` ("common", "elite", "boss") opcional em `LocationEncounter` e nos encontros de `GET /activities/locations`; é dado já definido por D-117 e barato.

**Pontos para decisão do dono (além das pendências).**
1. Nível mínimo do chefe: 19 (proposta) ou 20 (igual ao nível do monstro, mais seguro para Clérigo e Paladino).
2. Peso Lendário: proposta mantém 0 nas três tabelas até a M4.07; se preferir 50 bps no chefe, é só mudar o peso.
3. Custo dos fragmentos: 80 (proposta) para os acessórios de cerne; Covil usa 60.
4. Cadeia linear estrita (D-332) versus reivindicação fora de ordem (seção 7).
5. Dispersão de classe: Clérigo e Paladino sem equipamento e sem poções lideram as mortes e as menores taxas de XP e ouro (por exemplo, L1 nível 10: Clérigo 2.506 XP/h contra Mago 4.041). É a dispersão já registrada na linha 4 da triagem da M3.07 (`implementation-plan.md:762`), não uma regressão desta proposta; a M4.07 deve tratá-la.

---

## 9. Lista de arte

Direção: `docs/arte/direcao-dos-sprites.md` (pixel art em três quartos, monstros olhando para a esquerda, contorno legível sobre o cenário, 320 px). Sprites existentes: `wild-wolf.png` (64×39), `wild-boar.png` (64×46), folha de movimento do lobo e campo de batalha `green-fields.png` (512×288). Monstro sem textura própria aparece como o Guerreiro (`scene.ts:106-108`).

**Sprites de monstro (9 estáticos, PNG com transparência).** Tamanhos sugeridos, a confirmar com o artista:

| # | ID | Descrição | Tamanho sugerido |
| ---: | --- | --- | --- |
| 1 | `forest-bear` | Urso pardo de peito largo, garras visíveis | 72×56 |
| 2 | `giant-spider` | Aranha grande, patas longas, mandíbulas claras | 64×44 |
| 3 | `bandit-lurker` | Humanoide de capuz e capa verde-escura, lâmina curta | 80×64 (quadro lógico dos heróis) |
| 4 | `wandering-wisp` | Chama azul-esverdeada flutuante com rastro | 40×44 |
| 5 | `bone-warden` | Esqueleto de armadura enferrujada e espadão | 80×64 |
| 6 | `veiled-weaver` | Aranha elite maior, com teia e véu de seda | 80×56 |
| 7 | `outlaw-captain` | Humanoide de armadura de couro e sabre, mais alto que o salteador | 80×64 |
| 8 | `grieving-banshee` | Espectro feminino de mortalha, rosto em lamento | 56×64 |
| 9 | `hollow-oak-guardian` | Ente ancestral, tronco oco com olhos de brasa, galhos em garras | 128×112 |

Tamanhos relativos: comuns próximos aos 64 px das bases atuais, elites 10 a 25% maiores, chefe cerca de 2 vezes. Como as bases de monstros olham para a esquerda, desenhar já nessa orientação.

**Cenários de combate (4, 512×288, mesma convenção de `green-fields.png`).** Um por localidade, com horizonte e chão que contrastem com o sprite: Orla do Bosque (árvores jovens e clareira), Matagal Sussurrante (arbustos densos e luz filtrada), Vale das Brumas (névoa, pedras e lápides) e Clareira do Carvalho Oco (círculo de raízes e carvalho enorme ao fundo). `battlefieldTextures` em `sprites.ts` passa a mapear por localidade.

**Mapa mundial.** 4 marcadores em `world-map.ts` (hoje `green-fields` e `fang-den`, `:16-19`), com o terreno da região (tons de copa e tronco já existem em `tone`, `:30`) e 0 a 4 ícones de 16 px novos (`IconName` em `components/icons.ts`); sem ícone novo, reutilizar `leaf`, `hide`, `tusk`, `pelt`.

**Ícones de itens.** Nenhum novo: os 10 materiais usam ícones existentes (seção 5.1) e os 6 acessórios usam o ícone genérico do espaço (`neck`, `ring`), como os atuais. Rótulos em `labels.ts` para todos os IDs novos (itens, monstros, localidades e missões), com teste contra ID sem rótulo, como a arquitetura prevê.

**Fora do escopo desta lista:** animação dos monstros novos (a folha de movimento só existe para o lobo), camadas de equipamento para acessórios e arte própria por item.

---

## 10. Versões e impacto técnico resumido (para a M4.06.b a d)

- Combate `0.1.0-experimental.13` (9 monstros, 9 armas naturais, 6 habilidades de monstro); atividade PvE `pve-activity-0.1.0-experimental.11`, com `LocationEncounter.maxDurationMs?` aditivo; inventário `inventory-0.1.0-experimental.8` (6 acessórios, 10 stacks); profissões `professions-0.1.0-experimental.4` (3 nós, 15 receitas); NPC `npc-0.1.0-experimental.2` (9 compras); missões `quests-0.1.0-experimental.1`.
- Teste `mvp-scope`: 14 monstros (8/4/2), 2 regiões (Campos Verdes mais Eldoria), 1 dungeon, 60 habilidades, 58 equipamentos-base, 39 receitas, 10 missões.
- `validateDustSources`, `validateNpcCatalog` e `validateProfessionContent` devem passar sem alteração de regra (insumos todos no catálogo `.8`, nenhuma fonte de pó).
- Executores novos entram depois dos atuais em `main.ts` (o último registrado por localidade inicia as atividades novas).

## 11. Método e limitações da calibração

- Provisório fora do repositório; o motor, o catálogo e o simulador reais foram usados sem alteração. Os números do conteúdo atual (Campos Verdes, `den-wolf`, `bristleback-boar`, `ancient-tusk`) vêm da mesma ferramenta.
- Perfil `planned` sem equipamento, sem poções e sem reserva (as expedições reais reservam poções); portanto, a leitura de risco é pessimista. Não foi medido o perfil `equipped`, cujo catálogo fixo de equipamentos é o da M3.07 e não inclui armaduras de classe.
- Amostras: 30 a 60 encontros por célula e 12 h por classe e nível. A variação entre sementes não foi medida em duas sementes; M4.06.h deve repetir com duas, como o plano exige.
- Nenhum teste foi executado no repositório (somente leitura).
