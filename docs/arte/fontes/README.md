# Fontes de arte do RPG Idle

Esta pasta não é carregada pelo jogo. Ela conserva fontes editáveis e desenhos-base necessários para regenerar os visuais. PNGs de versões já substituídas, que nenhum gerador consome, não são mantidos.

Para regenerar as imagens que o cliente carrega, rode na raiz com Node e ImageMagick:

```sh
node docs/arte/geradores/desenhar-equipamentos-v2.mjs
node docs/arte/geradores/redesenhar-armaduras-v2.mjs
node docs/arte/geradores/integrar-silhuetas-v2.mjs
node docs/arte/geradores/animar-criaturas.mjs
node docs/arte/geradores/recortar-elenco-aprovado.mjs
node docs/arte/geradores/desenhar-costas-v2.mjs
```

O terceiro passo gera as bases das criaturas e a iluminação do Covil. O quarto monta as folhas de movimento em `combat/creatures-v2/motion/` e o arquivo de dimensões `frames.json`. O quinto recorta os personagens aprovados e ajusta as armaduras em `apps/web/src/assets/`. O último desenha a vista de costas das seis classes, de suas peças e de todos os monstros. Use `node docs/arte/geradores/desenhar-costas-v2.mjs monsters` para gerar só as 13 folhas de costas ou passe os IDs desejados, por exemplo `mage wild-boar forest-bear`. Os dois lobos usam `wild-wolf` (também aceita `wolf`). Não se deve importar daqui nem copiar arte de classe com arma ou armadura pintada para o corpo equipável.

Os NPCs frontais da Capital são independentes do elenco jogável; para recriar suas imagens, use Python 3 (só biblioteca padrão):

```sh
python3 docs/arte/geradores/m406/capital_smith_front.py
python3 docs/arte/geradores/m406/capital_merchant_front.py
python3 docs/arte/geradores/m406/capital_recipes_front.py
```

Os corpos anteriores ao elenco v2, a folha animada do Paladino, os NPCs em perfil e o rig Spine do Mago saíram do repositório; consulte o histórico do Git se precisar deles.
