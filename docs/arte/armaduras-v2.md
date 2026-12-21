# Armaduras v2: materiais e encaixes

As peças visíveis de cabeça, peito, pernas e pés seguem as rampas do [Paladino de referência](personagens-v2.md). Aço e ferro se distinguem pelo reflexo frio/quente, couro pelos tons quentes, linho e marfim pelo contraste das dobras. Os motivos especiais mantêm sua leitura: tecidos musgo, tabardos azuis e carmesins, dourados claros, ameixa arcana e osso da Presa Ancestral. Pigmento não codifica raridade.

- O PNG-base mantém **a máscara alfa, o canvas e o ponto de montagem originais**. O acabamento das peças de cabeça acompanha a silhueta de jogo sem mover o ponto de montagem. São 48 camadas-base, incluindo os pares de botas. O quadro é diferente por corpo quando necessário; a chave da camada não muda.
- Os 26 ícones reaproveitam a arte da peça. O recorte remove a margem transparente e deixa um pixel de respiro. A calça de linho é a exceção: na camada usada em jogo, a túnica cobre tudo menos os punhos, então o ícone completa a forma usando a mesma rampa de linho. Bolsa, ficha, diálogos e mercado mostram o mesmo ícone pelo ID. A camada só aparece sobre o corpo quando equipada.
- O atlas Spine do Mago recebe os mesmos PNGs nas regiões existentes: oito partes de vestuário, quatro pés/calçados e a base de corpo v2. Não há ajuste no JSON, no atlas textual ou no rig. O gerador valida dimensões e mantém todos os pixels fora das regiões.

## Encaixe na silhueta de jogo

O material da peça em `armor-v2/` é a fonte de cor, não um adesivo quadrado sobre o corpo. `gear-game/` guarda o recorte de uso de cada classe, inclusive o par de calçados: a armadura acompanha o contorno do personagem e deixa olhos, punhos e luvas visíveis. Os ícones em Bolsa e os números dos equipamentos não mudam.

Em movimento, só pernas, calçados e a parte baixa da veste acompanham a passada. A malha de pernas do Paladino usa a mesma camada de `gear-game/` em repouso e na passada; a folha de 16 quadros fica apenas como fonte histórica em `fontes/combat/armor-motion/`. Mãos, armas, escudos e roupa superior ficam fora desse recorte. A arma tem escala de uso e pivô no punho; o escudo gira ao redor da própria pega em vez de subir sozinho. `test/armor-art.test.ts` verifica cobertura e transparência por classe; `apps/web/src/content/character-sprite.test.ts` protege os pontos de contato estáticos e em movimento.

## Reproduzir

Execute `node docs/arte/geradores/redesenhar-armaduras-v2.mjs` na raiz com ImageMagick disponível. O gerador lê as formas originais e escreve em `characters/armor-v2` e `characters/armor-icons-v2`. Use `--sync-mage-rig --include-body` apenas depois de sincronizar as armas no atlas, para conservar suas regiões e copiar a base de corpo atual. A [ordem completa](fontes/README.md) gera também os capacetes e o atlas finais.

Após qualquer mudança, revise a leitura das peças em 1×, encaixe e jogo com e sem a armadura. `test/armor-art.test.ts` verifica cobertura do catálogo, dimensões, arte multicolorida e as margens dos ícones. `apps/web/e2e/armor.spec.ts` cobre a troca de peças na ficha.
