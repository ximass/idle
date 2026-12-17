# Equipamentos v2

A [referência visual dos personagens](personagens-v2.md) também vale para o que eles vestem ou seguram. Separe a cor do material da raridade: madeira quente, aço frio, couro e pedras com reflexos discretos; a raridade permanece no texto e na moldura. Mantenha fundo transparente, contorno de um pixel e leitura também no ícone pequeno. Não adicione luz difusa nem efeitos ao próprio desenho.

## Recorte entregue

- As 18 armas (seis iniciais, seis de patamar 2 e seis de classe) e as quatro mãos secundárias têm sprites próprios, com quadros e pivôs preservados. As armas de classe mantêm suas marcas: presa na lâmina do guerreiro, azul e aço dourado na maça do paladino, pontas de marfim no arco de cerne, gema verde no estilete, brasa no cajado arcano e disco solar no cajado do peregrino.
- As dez joias do catálogo têm gravuras próprias de 20 × 20 px, sem criar encaixes corporais que ainda não existem para anéis e colares.
- Cabeça, peito, pernas e pés têm ícones próprios e camadas por corpo quando necessário. Consulte [Armaduras v2](armaduras-v2.md) para o recorte e a validação das máscaras.
- Bolsa, ficha, diálogos, Mercado, Ferreiro e drops usam a arte correspondente ao ID da peça; a forma e a cor não mudam com a raridade. Espaços vazios e itens sem arte individual conservam os ícones funcionais.
- Os sprites das mãos entram nas camadas equipáveis e nos replays. As sete regiões correspondentes no atlas experimental do Mago usam os mesmos pixels, sem alterar o rig. A arte fixa da prévia de classe não representa o que a conta equipou.

## Reproduzir e conferir

Na raiz, execute `node docs/arte/geradores/desenhar-equipamentos-v2.mjs`. O gerador escreve os PNGs em `apps/web/src/assets/characters/equipment-v2`; não depende das antigas cópias das armas. Com ImageMagick instalado, `--sync-mage-rig` atualiza as sete regiões de equipamentos de mão no atlas intermediário; regenere o atlas final conforme [Fontes de arte](fontes/README.md). O quadro e o pivô seguem `character-sprite.ts`. Confira o retrato equipado e desequipado, e a mesma peça em Bolsa e Equipamento em 320 px e desktop.

Cobertura: `test/equipment-art-v2.test.ts` confere catálogo, transparência, pivôs e pixels compartilhados com o atlas; `apps/web/e2e/equipment-art.spec.ts` confere textura na Bolsa e na ficha, o detalhamento, a remoção e a distinção de armas avançadas e joias.
