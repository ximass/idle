# Personagens e monstros em pixel art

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

A amostra usa os PNGs de produção com as armas iniciais. Na dungeon, o Lobo do Covil usa a base do lobo. O javali da dungeon e o chefe Presa Ancestral compartilham a base do javali.

## Preparação para o cliente

Exportar PNG com transparência e contornos limpos. Na prévia, montar cada corpo no quadro lógico de 80 × 64 px. A arma, a mão secundária, as peças de armadura e os pés são camadas de equipamento. Conferir as âncoras em `apps/web/src/content/character-sprite.ts` com a arma equipada e sem ela.

Cada peça de cabeça, peito ou pernas tem uma camada por corpo, em `characters/armor/<item>--<classe>.png`. A camada tem o tamanho do corpo e é desenhada na mesma origem. Ela só cobre a roupa pintada, não a apaga, então a peça deve cobrir por inteiro o que substitui. A ordem de desenho é corpo, pernas, pés, peito e cabeça. A mesma peça precisa parecer o mesmo item em todos os corpos, e as peças de classe devem ser mais elaboradas que as do patamar 1. Os pés usam um par genérico (`<item>.png` e `<item>-far.png`) nas âncoras dos pés, como as botas de treino. No paladino, gerar a folha de pernas em `combat/armor-motion/` com os 16 quadros, e no mago acrescentar os anexos ao atlas e ao rig.

Os heróis olham para a direita e as bases de monstros para a esquerda. O replay espelha a textura conforme o movimento. Para paladino e lobo, editar os arquivos Aseprite e exportar os 16 quadros em linha, conservando a ordem repouso, caminhada, ataque e as dimensões declaradas em `sprite-motion.ts`. Alinhar as mãos e os pés do paladino por quadro. Ao alterar o mago, sincronizar o corpo e os encaixes no atlas e no rig Spine de avaliação.

Verificar a leitura no tamanho real da prévia e no campo de batalha, especialmente em 320 px. Conferir a distinção entre as classes, a orientação dos inimigos, o contato dos pés com o chão e a empunhadura no instante de impacto.
