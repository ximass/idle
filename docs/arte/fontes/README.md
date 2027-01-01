# Fontes de arte do RPG Idle

Esta pasta não é carregada pelo jogo. Ela conserva fontes editáveis, desenhos-base e o atlas intermediário necessários para regenerar os visuais. PNGs antigos de armas já substituídas, que nenhum gerador consumia, não foram mantidos em duplicata.

Para regenerar as imagens que o cliente carrega, rode na raiz com Node e ImageMagick:

```sh
node docs/arte/geradores/rematerializar-corpos-v2.mjs
node docs/arte/geradores/desenhar-equipamentos-v2.mjs --sync-mage-rig
node docs/arte/geradores/redesenhar-armaduras-v2.mjs --sync-mage-rig --include-body
node docs/arte/geradores/integrar-silhuetas-v2.mjs
node docs/arte/geradores/animar-criaturas.mjs
node docs/arte/geradores/recortar-elenco-aprovado.mjs
node docs/arte/geradores/desenhar-costas-v2.mjs
```

O quarto passo gera as bases das criaturas, a iluminação do Covil e o atlas da avaliação Spine. O quinto monta as folhas de movimento em `combat/creatures-v2/motion/` e o arquivo de dimensões `frames.json`. O sexto recorta os personagens aprovados e ajusta as armaduras em `apps/web/src/assets/`. O último desenha a vista de costas das seis classes, de suas peças e de todos os monstros. Use `node docs/arte/geradores/desenhar-costas-v2.mjs monsters` para gerar só as 13 folhas de costas ou passe os IDs desejados, por exemplo `mage wild-boar forest-bear`. Os dois lobos usam `wild-wolf` (também aceita `wolf`). Não se deve importar daqui nem copiar arte de classe com arma ou armadura pintada para o corpo equipável.

Os NPCs frontais da Capital são independentes do elenco jogável; para recriar suas imagens, use Python 3 (só biblioteca padrão):

```sh
python3 docs/arte/geradores/m406/capital_smith_front.py
python3 docs/arte/geradores/m406/capital_merchant_front.py
python3 docs/arte/geradores/m406/capital_recipes_front.py
```

O antigo `capital_npcs.py` é uma referência das versões em perfil. Não integra as imagens da Praça dos Ofícios atual.
