# Materiais e consumíveis v2

As 28 definições de empilháveis do catálogo vigente têm uma arte de 24 × 24 px, RGBA transparente, em `apps/web/src/assets/items/stack-v2/`. O nome do PNG é o ID estável da definição, não o nome traduzido. A silhueta e a textura identificam o material; não dependa apenas da cor para distinguir materiais da mesma família.

- **Drops e consumíveis:** a presa de javali não é o fragmento ancestral, e o fragmento do Carvalho Oco tem forma orgânica de madeira. O pó de aprimoramento não deve parecer a essência em frasco.
- **Metais:** minério bruto e refinado têm formas diferentes por liga; cobre, ferro e prata também se distinguem por perfil e acabamento.
- **Madeira:** toras mostram casca e anéis; tábuas mostram corte e veios. Pinho, carvalho e pau-ferro precisam continuar legíveis lado a lado.
- **Fibras, tecidos e plantas:** separe visualmente o insumo do tecido pronto, a Flor-da-lua de sua essência e a Folha-de-prata dos demais vegetais.

As interfaces com ícones de itens usam `ItemArtIcon`, que prefere a imagem dedicada e preserva o ícone funcional para itens desconhecidos. O rótulo em texto continua obrigatório. A arte não muda atributos, quantidade, valor, raridade ou o funcionamento dos itens.

Reproduza os PNGs com os geradores `docs/arte/geradores/stack-v2-*`. Confira cada sprite em 24 px sobre fundo escuro, a Bolsa paginada em celular e desktop, e a mesma textura em detalhes, drops e Mercado. `test/stack-item-art.test.ts` cobre o catálogo e o formato; `apps/web/e2e/stack-item-art.spec.ts` verifica que as 28 imagens carregam na interface.
