# Personagens v2: Paladino e elenco

Referência principal: o primeiro Paladino do chat [Exemplos de sprites de paladino](https://chatgpt.com/c/6b1c555f-e110-83e8-a827-d84310253b5d), aprovado no piloto de Heróis. A folha é referência de arte, não um atlas pronto nem uma medição do sprite final. A arte de classe não substitui [D-302](direcao-dos-sprites.md) no combate.

| Elemento | Padrão para o elenco |
| --- | --- |
| Estilo | Fantasia medieval 16-bit, pixel art sem antialiasing, contornos escuros de 1–2 px. |
| Corpo | Compacto, adulto e robusto, proporção cabeça/corpo aproximada de 1:3. Manter escala entre classes e poses. |
| Perspectiva | Corpo inteiro em 3/4 frontal, olhando à direita, com leve vista superior. |
| Materiais | Luz superior esquerda, 3–4 tons por material e 16–32 cores por personagem. Conferir a silhueta em 1× sem depender de cor ou legenda. |
| Exportação | Quadro lógico 64 × 64 px, PNG transparente, pés junto ao centro da base, escala inteira sem filtro, sombra e efeitos separados. |
| Movimento | Começar por repouso e caminhada; golpes precisam de preparação, impacto e recuperação. Em combate, o tempo do replay determina o contato e nunca o contrário. |

**Silhuetas:** Paladino com escudo alto, martelo e capa azul; Guerreiro com ombros largos e arma pesada; Arqueiro com arco e aljava; Mago com manto e cajado arcano; Ladino com capuz baixo e duas adagas; Clérigo com vestes marfim e cajado sagrado.

## O que está no jogo

![Atlas do piloto: repouso, caminhada, ataque e defesa, em quatro linhas](../../apps/web/src/assets/characters/paladin-v2.png)

- `apps/web/src/assets/characters/*-v2.png`: seis atlas de 256 × 256 px. Quatro quadros de 64 px por linha; ordem das linhas: repouso, caminhada, ataque, defesa. O primeiro quadro de cada linha é o repouso compartilhado. Nas cinco novas classes o repouso é estático; a caminhada alterna os pés, o ataque tem preparação/contato/recuperação e a defesa mostra a guarda.
- Em **Heróis**, os cartões usam a imagem de repouso como arte de classe. **Prévia das classes** mostra o elenco em 1× e permite comparar as poses a 2×, mesmo sem ter as classes na equipe. Selecionar outra classe conserva a pose em análise. Movimento reduzido mostra a pose informativa estática. Ataque/defesa tocam uma vez; caminhada e repouso animado do Paladino param após quatro ciclos.
- Ficha, Acampamento, Arena, profissões e Phaser usam `assets/characters/hero-game/`. Os corpos vêm diretamente do primeiro quadro aprovado por classe: mãos reconstruídas, armas e escudo ilustrativos removidos, silhuetas originais mantidas. Equipamentos reais são camadas separadas; as armaduras são ajustadas às novas âncoras em `gear-game/`. O corpo de 64 × 64 px é composto no quadro de 80 × 64 px existente. Braço e arma seguem o tempo do ataque; na caminhada, o corpo inteiro ganha poses conforme a distância percorrida. As seis classes têm também uma [vista de costas](direcao-dos-sprites.md#passadas-no-campo), usada ao subir nos mapas. Os NPCs reutilizam as mesmas silhuetas com objetos próprios.
- NPCs da Capital e criaturas foram adaptados ao contraste do elenco, sem alterar serviços ou regras. No Covil das Presas, o campo tem luz fria própria e a Presa Ancestral deixa de usar o mesmo sprite do javali comum. O mapa e as pinturas individuais das profissões mantêm a direção de Eldoria.
- Em combate, arma, mão secundária, cabeça, peito, pernas e pés continuam vindo do equipamento real. Uma futura troca de silhueta ou proporções exige validar as âncoras em `hero-art-layout.json` e os recortes de profissão, equipado, desequipado e espelhado. O Spine antigo só pode aparecer com `VITE_SPINE_EVALUATION=1`; não substitui o Mago de produção em desenvolvimento.
- Para desenhar itens ou adaptar suas texturas equipadas, siga a [direção de equipamentos v2](equipamentos-v2.md), que preserva os pivôs atuais e reaproveita a arte nas telas de inventário.

## Prompt mestre

> Use o primeiro Paladino anexado como referência de escala, densidade dos pixels, contornos e luz. Desenhe **[CLASSE]** usando **[POSTURA]**, **[SILHUETA]**, **[VESTE]** e **[PALETA]**, em fantasia medieval 16-bit: corpo compacto adulto em 3/4, olhando à direita, iluminado do alto à esquerda. Preserve posição dos pés e escala entre quadros. Gere apenas **[ANIMAÇÃO]**, **[N]** quadros separados em uma linha, com alfa real, sem texto, grade, sombra, efeitos, antialiasing ou elementos cortados. Para a arte de jogo final, entregue corpo e equipamentos separados; para uma prévia fixa, o equipamento ilustrativo pode vir na imagem.

O piloto foi gerado com ImageGen a partir da referência enviada, em duas fontes de 2172 × 724 px: repouso/passo A/passo B/defesa e repouso/preparação/impacto/recuperação. `geradores/empacotar-paladino-v2.sh` documenta o recorte do piloto. Para as outras classes, o ImageGen usou o atlas aprovado como referência, em folhas de 1536 × 1024 px de seis poses (3 × 2). Cada faixa normalizada usa uma escala única por classe, amostragem sem interpolação, alfa binário, chão em y=60 e margem para armas e capas. `geradores/empacotar-classe-v2.sh` monta quatro linhas com a mesma estrutura do piloto e limita a paleta do PNG final.

Para reproduzir a passagem completa, siga a ordem em [Fontes de arte](fontes/README.md). As fontes não são arquivos de execução. `test/body-art-v2.test.ts` verifica pixels reaproveitados da referência e recorte dos acessórios. `e2e/trio.spec.ts` confirma quais corpos o canvas desenha na própria dungeon, além das poses de caminhada.

Cadência proposta para a produção futura, distinta dos quatro quadros do piloto: repouso 4 a 4 FPS, caminhada 6 a 10 FPS, ataque 6 a 12 FPS, magia 6 a 10 FPS, defesa 4 a 8 FPS, reação ao impacto 3 a 10 FPS, queda e vitória 6 a 8 FPS cada, coleta e fabricação 6 a 8 FPS cada. Começar em uma direção, com loops só para repouso, caminhada e trabalho; ajustar a cadência no jogo antes de multiplicar o volume por classe ou por direção.
