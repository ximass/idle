# Habilidades em área: reformulação experimental

Proposta de 01/01/2027, medida só no simulador. Nada foi ligado à API, à interface nem ao jogador. Se for aprovada, vira decisão nova no projeto e substitui a seleção de D-289.

> **Atualização após D-351.** Os resultados e nomes de categorias abaixo registram o experimento anterior. O simulador agora compara o catálogo vigente `.16` com a variante em área `.17` (`mvp-skills-4`), ambos com sete ativas e três passivas por classe e pontos a cada cinco níveis. As medições anteriores precisam ser refeitas antes de decidir sobre a variante.

## Regras pedidas

1. Toda classe tem uma ativa com dano em área.
2. Nenhuma suprema causa dano em área.

Hipóteses adotadas, todas reversíveis:

- Continuam 10 habilidades por classe (quatro ativas, três passivas, três supremas).
- Suprema ofensiva tem sempre um alvo, mesmo quando só controla. Supremas de cura, barreira e bônus para o trio não mudam.
- Equipar a ativa em área é escolha do jogador. Ela está disponível desde o nível 1.
- Toda área tem dano imediato: um efeito só periódico se perde quando o alvo cai antes do fim.

## Habilidades

Percentuais são do ataque (físico ou mágico) por alvo; `r` é o rank.

| Classe | Ativa em área | Dano por alvo | Substitui |
| --- | --- | --- | --- |
| Guerreiro | Redemoinho | 100% + 2r | Nada: não muda |
| Arqueiro | Chuva de Flechas | 3 × (35% + r) | Disparo Duplo |
| Mago | Explosão Flamejante (conjuração de 300 ms) | 60% + 2r, e queimadura de 3 × (7% + 1) | Prisão Glacial |
| Ladino | Nuvem Tóxica | 75% + 2r, veneno de 4 × (10% + 1) e menos cura recebida | Toxina Debilitante |
| Clérigo | Chama Divina | 45% + 2r, e dano periódico de 3 × (5% + 1) | A versão de um alvo |
| Paladino | Martelo Divino | 80% + 3r | A versão de um alvo, com atordoamento |

Recarga de 7 s em todas; mana 7, ou 8 no Mago e no Paladino.

| Suprema em um alvo | Efeito | Antes |
| --- | --- | --- |
| Investida Devastadora | 200% + 6r, interrupção e atordoamento | Dano e interrupção em área |
| Armadilha Mortal | 5 × (55% + 2r) e lentidão | Campo de Armadilhas |
| Meteoro | 200% + 6r e queimadura de 4 × (25% + r); conjuração de 500 ms | Em área, com conjuração de 1 s |
| Zero Absoluto | 160% + 4r e atordoamento de 1,2 a 2,0 s | Nevasca |
| Peçonha Fatal | 6 × (48% + 2r) e forte redução de cura | Epidemia |
| Ira Celestial | 240% + 8r | Em área |
| Julgamento Final | 2 × (100% + 4r) e atordoamento de 0,4 a 0,8 s, vindo do Martelo Divino | 2 × (120% + 4r), já em um alvo |

Duas ativas de um alvo também mudam: a Lança de Gelo passa de 90% para 110% (rendia menos que o ataque básico) e o Golpe Justo, de 120% para 150% (o Paladino ficava atrás no chefe).

Na build de referência do Mago, a Bola de Fogo vem antes da Explosão Flamejante: derrubar um alvo por vez protege melhor o Mago. Nas outras classes, a área vem antes das demais ofensivas.

## Condição `enemies-at-least`

Usar uma habilidade ocupa a janela do ataque básico, que vale 100% do ataque. Uma área de 60% contra um só inimigo rende menos que o básico. A condição `{ kind: "enemies-at-least", count }` libera a ação só com a quantidade mínima de inimigos que podem ser alvo; nas ondas, quem se aproxima não conta.

- Existe só no motor `0.1.0-experimental.9`, que também aceita ondas e a escala de dano da arena. Motores anteriores a recusam e não mudam.
- Os contratos públicos ainda não a aceitam. Por isso o jogador não consegue salvá-la.
- Com 2 inimigos, contra a mesma build com "sempre" (3 h por célula): até +7% de ouro por hora no Mago (Campos Verdes, nível 10), até +5% no Clérigo e no máximo +1,5% nas outras classes.

## Definições

| Item | Onde |
| --- | --- |
| Conteúdo `0.1.0-experimental.15`, catálogo `mvp-skills-2`, regras e builds | `packages/game-content/src/area-skills.ts` |
| Comparação com as habilidades vigentes | `apps/simulator/src/area-skills.ts` |
| Testes | `test/area-skills.test.ts` |

## Medição

Perfil `equipped`, três variantes de suprema e passivas, 10 poções, 3 h por célula, 2 partidas por par ordenado na arena. Sementes `area-calibracao` e `area-validacao`. Só o conteúdo de combate e o motor mudam. As partes podem rodar em paralelo:

```bash
node apps/simulator/dist/cli.js --activity area-skills --hours 3 --runs 2 --seed area-calibracao --parts solo
node apps/simulator/dist/cli.js --activity area-skills --hours 3 --runs 2 --seed area-calibracao --parts dungeon
node apps/simulator/dist/cli.js --activity area-skills --hours 3 --runs 2 --seed area-calibracao --parts arena
```

Razão entre a melhor e a pior classe em ouro por hora (meta de D-345: até 1,4) e ouro médio contra o vigente, como faixa das três variantes e das duas sementes:

| Localidade e nível | Razão vigente | Razão nova | Ouro por hora |
| --- | --- | --- | --- |
| Campos Verdes 5, normal | 1,38 a 1,45 | 1,27 a 1,35 | +4% a +5% |
| Campos Verdes 10, normal | 1,13 a 1,16 | 1,19 a 1,24 | +3% a +4% |
| Campos Verdes 10, agressivo | 1,17 a 1,20 | 1,17 a 1,22 | +3% a +4% |
| Orla 12, normal | 1,15 a 1,19 | 1,17 a 1,23 | +5% a +6% |
| Matagal 16, normal | 1,15 a 1,19 | 1,23 a 1,30 | +4% a +7% |
| Vale 22, normal | 1,12 a 1,30 | 1,21 a 1,26 | +4% a +7% |
| Vale 22, agressivo | 1,21 a 1,33 | 1,21 a 1,31 | +7% a +9% |
| Clareira 20 (chefe) | 1,30 a 1,48 | 1,34 a 1,42 | +1% a +2% |

- **Mago no agressivo.** Em Campos Verdes 10, rende de 10% a 12% mais ouro e morre de 1,7 a 3,0 vezes por hora, contra 4,3 a 6,0.
- **Covil.** O trio vence todas as salas, como antes. O ouro por hora sobe de 4% a 8% no nível 8 e de 7% a 13% no nível 15.

Pontuação média na arena, em %, média das duas sementes (Guerreiro / Arqueiro / Mago / Ladino / Clérigo / Paladino):

| Arena, nível e variante | Vigente | Nova |
| --- | --- | --- |
| Ranqueada 10, 1 | 54 / 42 / 57 / 31 / 55 / 61 | 55 / 40 / 54 / 34 / 54 / 63 |
| Ranqueada 10, 2 | 55 / 37 / 56 / 39 / 48 / 65 | 59 / 43 / 51 / 43 / 41 / 64 |
| Ranqueada 20, 1 | 59 / 45 / 61 / 30 / 51 / 54 | 62 / 44 / 56 / 36 / 51 / 52 |
| Ranqueada 20, 2 | 58 / 40 / 57 / 38 / 48 / 59 | 63 / 45 / 51 / 44 / 44 / 53 |
| Treinamento 10, 1 | 41 / 52 / 63 / 39 / 54 / 52 | 55 / 46 / 45 / 42 / 56 / 56 |
| Treinamento 20, 1 | 46 / 54 / 62 / 38 / 52 / 48 | 57 / 49 / 41 / 47 / 59 / 48 |

## O que não atende

- **Clareira com a terceira suprema.** 1,42 e 1,41, um pouco acima da meta; o vigente chega a 1,48.
- **Mago à frente na caça.** É a classe que mais ganha no Matagal e na Orla (de 10% a 19%). A razão sobe, mas fica abaixo de 1,4.
- **Arena.** Guerreiro à frente e Ladino com a primeira suprema atrás, como hoje. O Mago com Sobrecarga Arcana cai para cerca de 31% no treinamento. O ajuste cabe à M4.07.f.
- **Habilidades defensivas.** Equipar uma delas reduz o ouro em todas as classes. Ver a próxima seção.

## Habilidades defensivas e a janela do ataque básico

Medição avulsa de 01/01/2027, com script que não ficou no repositório. Perfil `equipped`, 10 poções, 4 h por célula, duas sementes, em cinco expedições de caça (Campos Verdes 5, Campos Verdes agressivo 10, Orla 12, Matagal 14 e Vale agressivo 22) e no chefe da Clareira (20). A defesa troca de lugar com outra ofensiva, com a suprema e as passivas da primeira variante.

Ouro por hora da build só ofensiva contra a build com defesa:

| Classe | Defesa trocada | Caça | Chefe |
| --- | --- | --- | --- |
| Guerreiro | Desafio | +1% a +3% | +3% |
| Arqueiro | Armadilha Enredante | +1% a +3% | 0% |
| Mago | Barreira Arcana | +12% a +15% | +17% a +19% |
| Ladino | Bomba de Fumaça | +2% a +6% | +11% a +12% |
| Clérigo | Cura | 0% a +7% | +6% |
| Paladino | Escudo Sagrado | +1% a +13% | +14% |

No Clérigo, a build ofensiva só tem duas ativas, porque a classe não tem outra de ataque. No Paladino também.

Efeito de ter a habilidade contra deixar o slot vazio, com os mesmos ranks nas demais (ouro por hora, faixa de todas as células):

| Habilidade | Caça | Chefe |
| --- | --- | --- |
| Barreira Arcana | −15% a −9% | −18% a −17% |
| Desafio | −12% a −7% | −11% |
| Quebrar Guarda | −9% a −5% | −9% |
| Escudo Sagrado | −9% a 0% | −9% a −8% |
| Bomba de Fumaça | −7% a −2% | −11% a −10% |
| Lâmina Envenenada | −6% a −2% | +6% |
| Armadilha Enredante | −4% a −1% | 0% |
| Cura | −2% a 0% | 0% |
| Lança de Gelo | −5% a +3% | −3% |
| Disparo Preciso, Flecha Perfurante, Golpe Brutal e Ataque Furtivo | −4% a +1% | −1% a 0% |
| Golpe Justo | 0% a +6% | +13% a +14% |
| Julgamento Sagrado | +5% a +15% | +22% a +23% |

Causas:

1. **A habilidade ocupa a janela do ataque básico.** Quem não causa dano abre mão de um golpe inteiro, e quem causa de 105% a 130% ganha quase nada sobre o básico. Julgamento Sagrado e Golpe Justo compensam porque o básico dessas classes é fraco ou porque o coeficiente é alto.
2. **Aumentar a defesa não resolve.** Com o valor da barreira, da cura ou da esquiva dobrado, o ouro não muda além de 1 ponto percentual. As mortes caem pouco no Mago e não mudam de forma consistente nas outras classes.
3. **Limiar menor ajuda, mas não basta.** Barreira só abaixo de 35% do HP fica entre −4% e +1% na caça, contra um Mago sem ela e com os pontos redistribuídos.
4. **A lentidão não funciona contra a maioria dos monstros.** O bônus de velocidade de ataque tem piso zero em `packages/game-engine/src/attributes.ts`. A lentidão só anula um bônus; nunca deixa o alvo abaixo da velocidade-base, e vários monstros têm bônus zero. Atinge Armadilha Enredante, Armadilha Mortal e Lança de Gelo, inclusive nas versões vigentes.

Nos trios, com uma semente:

- **Covil (níveis 6 e 8).** As duas builds vencem todas as salas. Só Guerreiro e Arqueiro rendem mais sem defesa (de 3% a 8%); nas demais, a diferença fica abaixo de 1%.
- **Arena de treinamento.** A build ofensiva pontua mais nas seis classes, de 4 a 26 pontos percentuais; o Guerreiro é o extremo (63% contra 37% no nível 10).
- **Arena ranqueada.** A defesa compensa para o Ladino (cerca de 7 pontos) e o Paladino (cerca de 4), e fica de 1 a 4 pontos à frente no Clérigo. Perde no Guerreiro, no Arqueiro e no Mago.

Caminho sugerido, ainda sem medição: habilidades instantâneas sem dano não gastam a janela do básico, e a lentidão passa a aumentar o intervalo de ataque do alvo. As duas mudanças exigem motor novo.

## Antes de ligar ao jogo

1. Aprovar a seleção como decisão nova.
2. Decidir se habilidades sem dano gastam a janela do básico e corrigir a lentidão.
3. Aceitar a condição nos contratos, na API e no editor de habilidades.
4. Dar nome, ícone, descrição e efeito visual às habilidades novas e atualizar o Guia do jogo.
5. Criar versões novas de atividade e de arena e rever a recompensa do Covil (D-292).
6. Trocar os ranks aprendidos das seis habilidades que saem, ou recriar os dados de desenvolvimento.
