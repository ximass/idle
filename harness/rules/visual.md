# Regra visual do RPG Idle

Antes de criar ou redesenhar personagens, NPCs, monstros, ferramentas, cenários ou telas, consulte a direção do domínio. Para personagens novos e refatorados, o primeiro Paladino é a referência v2: leia [o guia e o prompt mestre](../../docs/arte/personagens-v2.md) e confira a arte integrada em Heróis. Para cenários, ofícios e elenco ainda não migrados, preserve a [direção de Eldoria e os encaixes existentes](../../docs/arte/direcao-dos-sprites.md). Não misture estilos por conveniência nem substitua o elenco em lote.

## Checklist antes de entregar

- **Quadro e leitura:** para personagens v2, 64 × 64 px, alfa real, escala inteira, sem antialiasing; corpo compacto adulto em 3/4 frontal, olhando à direita, luz alta à esquerda, contornos escuros e silhueta própria. Compare com o Paladino em 1× e lado a lado, não só em arte ampliada.
- **Movimento:** pés e escala estáveis, passos e impactos legíveis, sombra e efeitos separados. Respeite movimento reduzido. No replay o motor determina o resultado e o tempo de contato; a animação só apresenta.
- **Arte em jogo:** confira também a dungeon ao vivo e o replay, não só a prévia de Heróis. Use as mesmas bases equipáveis no Phaser, na ficha, no Acampamento, na Arena e nas profissões; o Mago normal deve usar a mesma base da ficha. A bancada Spine só entra com a opção explícita `VITE_SPINE_EVALUATION=1`. Fontes ficam em `docs/arte/fontes/`, fora do cliente.
- **Encaixe:** use a silhueta de cada classe como máscara, deixando rosto e punhos livres. Não mova a mão na camada das pernas. Verifique mão principal, secundária e os pés com equipamento equipado e removido, no repouso, na caminhada e no golpe.
- **Equipamento:** siga a [direção visual dos itens v2](../../docs/arte/equipamentos-v2.md). Fora de arte de classe identificada como tal, monte as peças reais em camadas. Não pinte arma, escudo ou armadura fixa no corpo equipado. Reutilize a textura por ID nos ícones, preserve a raridade no texto/moldura e verifique roupa, mãos, pés e pivôs equipado e desequipado.
- **Interface:** preserve a linguagem de RPG, com cena e ações no mundo quando fizer sentido. Não transforme a tela em painel genérico. Verifique no navegador em 320 px e desktop, em contexto real, e registre as evidências e o que não foi migrado.
