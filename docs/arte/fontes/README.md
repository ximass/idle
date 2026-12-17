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
```

O quarto passo gera as bases das criaturas, a iluminação do Covil e o atlas da avaliação Spine. O quinto monta as folhas de movimento em `combat/creatures-v2/motion/` e o arquivo de dimensões `frames.json`. O último recorta os personagens aprovados, ajusta as armaduras e atualiza os NPCs em `apps/web/src/assets/`. Não se deve importar daqui nem copiar arte de classe com arma ou armadura pintada para o corpo equipável.
