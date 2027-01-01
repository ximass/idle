# Personagens e monstros em pixel art

Use a [direção visual de personagens v2](personagens-v2.md) para o elenco: em Heróis, o Paladino orienta a comparação das seis classes. As bases equipáveis usam as rampas de cor v2 com a geometria desta página; a prévia de classe não substitui as camadas do corpo em combate.

Esta folha aprovada em 30/11/2026 orienta o desenho dos combatentes de D-302. As duas linhas mostram a mesma formação em repouso. O paladino, o mago e o clérigo encaram o Lobo do Covil.

![Paladino em aço e azul, mago em ameixa, clérigo em marfim e lobo cinza em guarda](referencia-sprites.png)

## Desenho e leitura em combate

- **Proporções.** Desenhar adultos com cabeça pequena em relação ao tronco, postura firme e peso distribuído entre os pés. Exagerar volumes que comunicam a função, como a ombreira do paladino ou a juba do lobo. Preservar a anatomia ao reduzir o sprite.
- **Perspectiva.** Mostrar corpo inteiro em três quartos, com uma leve vista de cima. A mão que empunha a arma deve se destacar do tronco. Separar os pés e manter a linha do chão entre quadros.
- **Luz e materiais.** Usar massas de cor e sombra legíveis no tamanho nativo. Aço recebe reflexos curtos e claros nas bordas. Couro e lã recebem transições mais largas. Reservar os pontos mais luminosos para o foco de cada unidade.
- **Identidade.** O paladino combina placa, ouro envelhecido e azul. O guerreiro usa ferro e vermelho terroso. O mago veste ameixa e o clérigo usa capuz marfim e faixa castanha. O arqueiro leva manto verde e o ladino usa couro escuro e máscara. A classe deve continuar reconhecível ao desequipar a arma.
- **Criaturas.** Construir o lobo a partir do focinho alongado, da nuca alta e das pernas ágeis. No javali, concentrar peso no peito e destacar as presas claras contra a pelagem castanha. Manter o contorno legível sobre a grama de Campos Verdes.
- **Referências.** A fantasia heroica de World of Warcraft orienta volume e presença. Criar desenhos, emblemas e equipamentos originais para este jogo.

## Elenco no jogo

![Paladino, mago, clérigo e lobo acima. Guerreiro, arqueiro, ladino e javali abaixo.](elenco-atual.png)

A amostra registra a primeira versão das bases com as armas iniciais. Hoje as bases equipáveis usam [as silhuetas e rampas v2](personagens-v2.md). O Lobo do Covil reutiliza a folha animada do lobo; o Javali Cerdas-de-Ferro e a Presa Ancestral têm variantes próprias da base do javali.

## Movimento dos monstros

O gerador [animar-criaturas.mjs](geradores/animar-criaturas.mjs) articula os recortes das bases v2. As coordenadas são locais, com o focinho ou rosto voltado para a esquerda. O quadro tem 20 px de margem superior e de cada lado. O chão continua na última linha. Mantenha a sombra e os efeitos de contato fora da folha.

A sequência é repouso (0), caminhada (1 a 8), ataque (9 a 15, contato em 12), reação (16 a 18) e queda (19 a 22). Os lobos compartilham a folha e conservam os 16 quadros originais. Confira as máscaras sempre que a silhueta da base mudar, em particular as presas, os pés, a arma dos humanoides e os galhos do Guardião. Para regenerar, siga [Fontes de arte](fontes/README.md). Confira o resultado com `apps/web/e2e/monster-motion.spec.ts` e o trio ao vivo em `trio.spec.ts`.

## Preparação para o cliente

Exportar PNG com transparência e contornos limpos. Na prévia, montar cada corpo no quadro lógico de 80 × 64 px. A arma, a mão secundária, as peças de armadura e os pés são camadas de equipamento. Conferir as âncoras em `apps/web/src/content/character-sprite.ts` com a arma equipada e sem ela.

Cada peça de cabeça, peito ou pernas tem uma camada por corpo, em `characters/gear-game/<item>--<classe>.png`, ajustada da peça v2 às âncoras do quadro aprovado. A camada tem o tamanho do corpo e é desenhada na mesma origem. Ela só cobre a roupa pintada, não a apaga, então a peça deve cobrir por inteiro o que substitui. A ordem de desenho é corpo, pernas, pés, peito e cabeça. A mesma peça precisa parecer o mesmo item em todos os corpos, e as peças de classe devem ser mais elaboradas que as do patamar 1. Os pés usam um par genérico (`<item>.png` e `<item>-far.png`) nas âncoras dos pés, como as botas de treino. As pernas e calçados usam o mesmo movimento do corpo já equipado; o braço da arma é separado nos quadros de ataque.

Os heróis olham para a direita e as bases de monstros para a esquerda. O replay espelha a textura conforme o movimento. Para o lobo, a [fonte Aseprite](fontes/README.md) conserva 16 quadros em linha com as dimensões e cadência de `sprite-motion.ts`. Para os heróis, manter as posições de mãos, pés e armaduras em `hero-art-layout.json`. O Spine do Mago é uma bancada antiga e opt-in, independente da arte usada pelo jogo.

Verificar a leitura no tamanho real da prévia e no campo de batalha, especialmente em 320 px. Conferir a distinção entre as classes, a orientação dos inimigos, o contato dos pés com o chão e a empunhadura no instante de impacto.

## Monstros estáticos e cenário por localidade (M4.06)

- **Monstros.** Cada monstro novo é um PNG estático com transparência, em `apps/web/src/assets/combat/creatures-v2/<id-do-monstro>.png`, olhando para a esquerda como `wild-wolf` e `wild-boar`, com o pé encostado na borda inferior (o replay ancora o sprite no centro da base). Registrar o arquivo em `monsterTextures` (`replay/sprites.ts`). Monstro sem arte própria declara o alias em `monsterTextureAliases`, nunca cai no Guerreiro. Escala: comuns próximos de 64 px de largura, humanoides com cerca de 56 px de altura como os heróis (42 × 56), elites de 10 a 25% maiores e o chefe com cerca de duas vezes o tamanho das bases. As criaturas que flutuam (fogo-fátuo e alma penada) levam 5 a 6 px transparentes sob o corpo para a sombra ficar no chão. Translucidez usa pontilhado, sem alfa parcial.
- **Cenários.** Cada localidade de combate tem um fundo de 512 × 288 em `assets/combat/battlefield-<id-da-localidade>.png`, no estilo de `green-fields.png`: horizonte e copas nos 90 a 110 px superiores, chão calmo e de baixo contraste na faixa onde as formações ficam (cerca de y 120 a 235) e detalhes fortes só nas bordas. `locationBattlefields` mapeia o ID da localidade para o fundo; `green-fields` usa `green-fields.png`; o Covil usa `battlefield-fang-den.png`. Localidade ausente ou desconhecida sem monstro mapeado cai em Campos Verdes. O replay recebe a localidade pela propriedade `locationId` do `ReplayStage`; enquanto uma tela não a informa, o monstro indica o cenário (`battlefieldForMonsters`).
- **Revisão.** Conferir cada sprite em 4× e em 1× ao lado de lobo, javali e guerreiro, e cada cenário com a formação em campo. Os sprites e cenários desta etapa foram desenhados pixel a pixel por script (elipsoides sombreados com luz no alto à esquerda, rampas de 5 a 7 cores, pontilhado ordenado, sem filtros ou redimensionamento).

### Movimento de ambiente

Manter o chão e a câmera fixos. A luz, as sombras e as partículas distantes ficam atrás dos combatentes; folhas próximas e recortes da arte se movem só nas bordas inferiores, atrás das barras de vida e dos números de dano. As cores acompanham a região: pólen e folhas nos campos e no bosque, névoa fria no Vale, motes dourados na Clareira. Reutilizar as mesmas camadas em combate e replay. Evitar tremores, cortes e partículas brilhantes no centro do campo.

Os perfis em `apps/web/src/replay/ambience.ts` usam as coordenadas dos PNGs de 512 × 288. Ao trocar uma pintura, confira se os recortes inferiores continuam sobre folhagem. O modo simplificado e a preferência por movimento reduzido não exibem efeitos de ambiente. A fogueira do Acampamento também respeita a preferência do sistema.

No Covil, concentre o brilho azul na estátua. No Vale, deixe a névoa passar sobre as lápides e mantenha o brilho violeta à entrada da cripta. Na Clareira, alinhe as fagulhas âmbar à cavidade no tronco. Em Campos Verdes, na Orla e no Matagal, use feixes suaves sob as copas. O Vale não tem folhagem nas bordas inferiores.

As luzes de habilidade acompanham a preparação, o projétil e o impacto. Mantenha até três focos separados no chão e uma única sombra projetada por combatente, a partir do quadro equipado. As rajadas chegam primeiro à borda próxima ao impacto. Direção, intensidade e duração são ajustes visuais experimentais em `replay/field-light.ts`.

### Passadas no campo

O relógio da cena determina a posição, e a distância percorrida determina a fase da passada. Na aproximação, busca e deslocamento corpo a corpo, os seis heróis articulam a textura do corpo já vestido, em oito poses guardadas por aparência. Os monstros usam suas folhas animadas. O Mago só troca a base normal pelo rig na avaliação explícita com `VITE_SPINE_EVALUATION=1`. Sem deslocamento, os pés ficam no chão, sem oscilação lateral da formação.

**Corpo inteiro.** Tronco, braços, arma, mão secundária e panos seguem o mesmo passo das pernas, em `replay/walk-body.ts`: o corpo desce 1 px quando os pés se afastam e sobe quando se cruzam, o braço balança em oposição à perna, e arma, capa, penacho e capuz atrasam um passo. Tudo se desloca em pixels inteiros; girar o tronco um ou dois graus serrilharia o contorno, e girar o arco faria a corda cintilar. Nos monstros, `animar-criaturas.mjs` faz o mesmo nos quadros 1 a 8. Com movimento reduzido, só as pernas dos heróis andam.

**Virada.** Ao trocar de lado, o ator estreita e abre de novo em cerca de 120 ms (220 ms nos chefes), em `replay/turn-motion.ts`. A virada não ocorre perto do contato de um golpe nem com movimento reduzido, e não muda o lado lógico usado pelo combate.

**Vista de costas.** Em mapa, quem sobe a mais de 24° da horizontal aparece de costas em três quartos; quem espera a vez abaixo do herói, a mais de 30°, também. A vista só vale para andar e esperar: golpe, reação, queda e conjuração continuam de frente. As seis classes e todos os monstros têm arte de costas. As 13 folhas dos monstros cobrem o repouso e oito passos, nas dimensões da vista frontal. Os dois lobos compartilham a mesma folha. A arte fica em `characters/hero-back/`, `characters/gear-back/` e `combat/creatures-v2/motion-back/`, gerada por `desenhar-costas-v2.mjs`. Cada classe tem um módulo em `geradores/costas/`, com o corpo, as âncoras das mãos e as partes que cada armadura recolore com a paleta da peça frontal; `hero-back-layout.json` é gerado, e os panos e braços que se mexem ficam em `walk-body.ts`. A mão da arma troca de lado na tela, e arma e mão secundária ficam atrás do corpo, menos a aljava. Como a peça só recolore o corpo, a forma de um elmo de costas é a da cabeça da classe. Confira a silhueta em 1× na cena, ao lado do ator de frente: a folha ampliada engana.

### Animações de combate

- **Contato.** Use o instante confirmado do replay. O alvo reage no sentido do golpe. Machado pesado, adaga e flecha têm recuos visuais de até 12, 4 e 8 px, respectivamente. Bloqueio ou troca simultânea limita o recuo a 2 px; o crítico sustenta o pico da pose por 48 ms sem pausar o combate. Esquiva, barreira, cura e dano periódico preservam sinais próprios. Se vários golpes chegam juntos, aplique uma reação por alvo: primeiro o crítico, depois o recuo mais forte. Tempos e distâncias são experimentais e ficam em `battle-feedback.ts`.
- **Formação e engajamento.** A formação visual serve à entrada do encontro; não é o destino após cada golpe. Lutadores corpo a corpo avançam uma vez, conservam o espaço perto do alvo e partem da posição atual quando precisam mudar de alvo. Aliados que convergem usam corredores distintos. Arqueiros e conjuradores não precisam encostar no inimigo para atacar; uma cura ou conjuração não deve apagar o avanço anterior. As botas acompanham o deslocamento, inclusive sob a estocada do Ladino, e firmam no contato. Um pequeno recuo de reação não troca a posição de engajamento. A cena ao vivo reserva tempo de antecipação em parciais e libera o resultado e a onda seguinte no desfecho. O trace e a formação salva continuam determinando as regras.
- **Habilidades.** As 18 supremas e as 24 ativas comuns têm marcas, trajetos e duração próprios, em `ultimate-effects.ts` e nos catálogos `active-*-art.ts`. Preserve uma silhueta distinguível sem cor e uma marca estática com movimento reduzido. Alvos atingidos, curados, afetados ou protegidos só recebem esse sinal quando o trace permite. Um efeito sem confirmação granular pode mostrar a conjuração ou a mira, sem inventar dano, remoção, alcance ou indicador de estado persistente. Passivas não ganham lançamento.
- **Gravuras da ficha.** `SkillArtIcon` usa uma grade transparente de 24 × 24 px, com contorno escuro e luz alta à esquerda. As ativas e supremas compartilham a silhueta e a cor do efeito de combate; a fonte das supremas fica em `ultimate-motifs.ts`. As passivas têm desenhos próprios em `content/skill-art.ts`, sem acrescentar efeitos ao combate. Ao incluir uma habilidade, confira sua leitura ao lado das demais a 24 px; `test/skill-art.test.ts` verifica a cobertura do catálogo e proíbe silhuetas repetidas.
- **Repouso e derrota.** O repouso varia por classe, criatura e combatente, sem deslocar apoios, sombras ou empunhaduras. A derrota preserva a posição do nocaute, inclusive ao saltar no replay. Feras desabam, aranhas recolhem as pernas, humanoides tombam e espíritos se dissipam. A poeira acompanha o terreno e termina antes da próxima onda. Use o quadro final estático com movimento reduzido.
- **Ambiente.** Até três focos luminosos e dois impulsos no chão por quadro. O terreno responde aos golpes diretos confirmados, abaixo dos atores e do HUD. Os efeitos devem produzir o mesmo quadro no mesmo instante do replay e respeitar pausa e movimento reduzido.

Use `hit-reaction.spec.ts`, `trio-routes.spec.ts`, `rogue-footwork.spec.ts`, `active-identity.spec.ts`, `ultimate-identity.spec.ts`, `combat-rest.spec.ts`, `defeat-motion.spec.ts` e `terrain-response.spec.ts` nas cinco larguras de referência. Registre as verificações no [plano geral](../implementation-plan.md). Nenhuma animação muda as regras do combate.

## Praça dos Ofícios


A Capital segue a escala dos heróis, não a estética de mapa ou de ícones. As três figuras são NPCs originais de frente, com os dois olhos voltados ao jogador. O Ferreiro veste couro e segura o malho; o Mercador traz casaco de musgo e balança; a Escriba (Vendedor de receitas na interface) usa manto vinho e segura o livro aberto. Exportar PNGs 60 × 64 com transparência binária e as botas entre as linhas 60 e 62. Não recortar as silhuetas de combate. Os geradores `geradores/m406/capital_*_front.py` compilam as três artes separadamente.

O cenário é uma pintura raster de 512 × 256, com a mesma linguagem de luz, material e detalhe do Bosque de Eldoria: alvenaria envelhecida, madeira, verde apagado e o foco quente da forja. A faixa inferior de pedra recebe as sombras, os NPCs e as placas alinhadas. Em `CapitalNpcStation.vue`, bigorna, caixa de moedas, livros e vela são camadas da praça, não do corpo. Seleção ilumina o posto; seleção, foco e ponteiro animam as faíscas, o brilho das moedas ou o papel e a chama. Movimento reduzido mantém os objetos estáticos e o estado selecionado legível. Ao trocar a pintura, revise a composição e o contraste da praça com os sprites no desktop e em 320 px.

## Cenas das profissões

Cada ofício seleciona uma pintura própria em `apps/web/src/assets/professions/`. Mineração é subterrânea, com trilhos, galerias e lamparinas; Lenhador trabalha na área de corte e Herbologia no horto. As cinco oficinas usam objetos e materiais distintos. Os fundos não trazem personagens, e o chão frontal deve permanecer livre para a camada de trabalho. As pinturas são reproduzíveis com os scripts `profession_mine.py`, `profession_groves.py` e `profession_workshops.py` em `geradores/m406/`.

`ProfessionWorkRig.vue` reaproveita a textura equipada da classe, recorta o braço de trabalho e desenha a ferramenta na mesma transformação, atrás da mão. Os gestos têm ângulos e ritmos por ofício; serrar e verter usam ciclos próprios. Pinte a ferramenta com a empunhadura na origem do `viewBox` e ajuste o ponto de contato do efeito junto da nova arte. As poses e partículas são decorativas e respeitam movimento reduzido. Nenhum impacto informa produção: os resultados continuam confirmados só pelo servidor.

Na Mineração, as duas pontas da picareta devem aparecer para os lados do encaixe, não como uma lâmina curva única. No Lenhador, o cabo termina no olhal, ao lado da lâmina com barba assimétrica. Confira ambas as silhuetas em repouso e no quadro de contato em escala de jogo.

Picareta e machado têm dois pontos de empunhadura. Em `ProfessionWorkRig.vue`, ambas as mãos seguem o cabo; o braço de apoio liga o ombro à mão traseira por meio de um cotovelo calculado a partir do ângulo da ferramenta. O recorte da pose original retira a mão que ficava na cintura. Confira o alinhamento desde o repouso até o impacto. Ferramentas delicadas preservam seus gestos de uma mão.

## Mapas vistos de cima

As expedições com mapa (D-346, [combate em ondas](../combate-em-ondas.md)) usam uma vista superior oblíqua, sem horizonte nem céu. Os atores ficam em três quartos, de frente ou [de costas](#passadas-no-campo); não há vistas para cima ou para baixo. Campos Verdes é a primeira referência, gerada por [geradores/campos](geradores/campos/green_fields.py) só com a biblioteca padrão do Python:

```sh
python3 docs/arte/geradores/campos/green_fields.py
```

O gerador escreve o chão, o atlas e `apps/web/src/field/maps/green-fields.ts` a partir da mesma lista de objetos, então arte, sombras e obstáculos não se separam. Não edite essas saídas à mão.

- **Camadas.** `ground.png` é opaco e traz relva, trilhas, água, rochas rasas, flores e todas as sombras. `props.png` é um atlas indexado com alfa binário para tudo que pode encobrir um ator ou bloquear passagem. O centro da base de cada objeto é o meio da borda inferior do quadro.
- **Luz e contorno.** Luz no alto à esquerda, sombra para baixo e à direita, contorno escuro de 1 px nos objetos, como no elenco v2. Nada de antialiasing.
- **Contraste.** Onde há luta, poucos tons próximos de relva em manchas grandes e capins pequenos. Detalhe forte, mata fechada, água e pedras ficam nas bordas e no marco central. Sem ruído pixel a pixel e sem pontilhado em área grande; a textura vem de folhas e capins desenhados.
- **Escala.** Com heróis de cerca de 42 × 56 px, árvores medem de 90 a 140 px de altura, moitas de 35 a 45 px e pedras de 30 a 55 px.
- **Volume.** Copas são montadas com cachos de folhas sobre lóbulos sombreados; pedras têm facetas; variantes de uma árvore mudam a semente em vez de espelhar, para a luz não inverter.
- **Jogo.** Cada objeto sólido tem uma elipse de obstáculo na base. As clareiras do percurso ficam com 150 px livres de raio e os pontos de surgimento fora dos obstáculos; `test/field-map.test.ts` confere os dois.
- **Circulação.** `apps/web/src/field/ground.ts` calcula o chão livre a partir dessas elipses: só vale a maior área contínua, então rocha maciça e bolsões fechados não são pisados. Entrada, espera, vaga e investida passam por ele. Toda clareira e todo surgimento novo precisa ficar nesse chão; `apps/web/src/field/footing.test.ts` encena combates reais nos seis mapas e falha se alguém pisar no cenário.
- **Percurso.** Prefira trechos diagonais: nenhum ator tem vista vertical. `apps/web/src/field/path.test.ts` limita, nos quatro mapas em ondas, os trechos mais verticais que horizontais. Cada mapa tem um circuito próprio e assimétrico; não repita o mesmo contorno.
- **Revisão.** Compor o chão, os objetos ordenados por `y` e heróis e monstros reais nas clareiras, e olhar em 1×, 2× e 3×.

**Orla do Bosque** (`eldoria-outskirts`, [gerador](geradores/campos/eldoria_outskirts.py)). Borda de floresta: relva mais escura e fria, árvores de fuste alto fechando o norte e o oeste sobre um chão de folhas secas, estrada antiga de terra com sulcos, marcos de pedra entalhados, muros caídos, um pórtico em ruínas no centro e espinheiros de varas abertas. As seis clareiras ficam na própria estrada, um pouco mais claras que o entorno. As partes comuns aos dois mapas de Eldoria estão em `eldoria_common.py` e `eldoria_props.py`. Os quadros `oak-great`, `oak-broad`, `oak-light`, `pine-tall`, `thicket-wide` e `thicket-small` precisam existir em todo mapa, porque a cena os usa para preencher a mata além das bordas.

**Matagal Sussurrante** (`whispering-thicket`, [gerador](geradores/campos/whispering_thicket.py)). Mata fechada: relva de musgo escuro, árvores retorcidas com raízes abertas e barbas de musgo, a árvore oca no centro, raízes serpenteando, teias, casulos, cogumelos (os azulados clareiam o chão em volta) e um acampamento abandonado de salteadores. As clareiras são manchas estreitas de folhas secas, ligadas por picadas, com luz filtrada: o tom quente separa os atores verdes e o fogo-fátuo do fundo frio.

**Vale das Brumas** (`mist-hollow`, [gerador](geradores/campos/mist_hollow.py)). Vale úmido em verde acinzentado, com capela e cripta de brilho violeta no centro, muros e arco caídos, cemitério, árvores secas, poças rasas e névoa baixa pintada em faixas no chão, sem efeito animado. As seis clareiras ficam calmas e com menos névoa, mais claras que os atores de couro e verde. As bordas usam mata escura com galhos secos. As ferramentas comuns a este mapa, à Clareira e ao Covil estão em `ruins_kit.py`; a verificação é `test/field-map-eldoria-east.test.ts`.

**Clareira do Carvalho Oco** (`hollow-oak-clearing`, [gerador](geradores/campos/hollow_oak_clearing.py)). Uma única clareira de chefe: o carvalho oco com brasa âmbar na borda norte, raízes pelo chão, o antigo círculo de pedras e mata âmbar em volta. O chão da luta é capim seco e terra clara, para o guardião de casca e o herói escuro se destacarem. O percurso tem três âncoras próximas, com 240 × 170 px livres de cada lado.

**Covil das Presas** (`fang-den`, [gerador](geradores/campos/fang_den.py)). Interior de 2.048 × 1.024 px com quatro salas na ordem das etapas, ligadas por túneis retos, inclusive do chefe de volta à entrada. O piso cinzento e claro é a união das salas e túneis, e dele saem o paredão iluminado, o topo de rocha que escurece, as sombras e os obstáculos. Há bocas e tocas junto aos surgimentos, tochas, cogumelos luminosos, ninhos, ossadas e, na sala do chefe, o troféu de presas. Fora das salas a rocha tende ao preto; os seis quadros de preenchimento são massas de rocha apagadas.
