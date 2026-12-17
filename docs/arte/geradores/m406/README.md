# Geradores da arte da M4.06

Scripts em Python 3 com Pillow que desenham pixel a pixel os 9 monstros-fonte em `docs/arte/fontes/combat/` e os 4 cenários do Bosque de Eldoria em `apps/web/src/assets/combat/`. A saída é determinística. Para regenerar a partir da raiz do repositório:

```sh
python3 docs/arte/geradores/m406/build_sprites.py
for cenario in orla matagal vale clareira; do python3 docs/arte/geradores/m406/build_bg.py "$cenario"; done
node docs/arte/geradores/integrar-silhuetas-v2.mjs
```

`review.py` monta as pranchas de revisão no diretório atual. As convenções estão em `docs/arte/direcao-dos-sprites.md`, na seção "Monstros estáticos e cenário por localidade (M4.06)".
