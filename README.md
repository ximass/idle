# RPG Idle Medieval

## Executar localmente

Use o Node.js 26 LTS (`26.13.1` no `.nvmrc`) e o pnpm `11.25.0`. Se precisar instalar o pnpm, rode `npm install --global pnpm@11.25.0` com o Node já configurado. Na raiz do projeto, execute os comandos abaixo.

```sh
pnpm install --frozen-lockfile
pnpm run build
pnpm --filter @medieval-rpg/simulator start
```

O CLI confirma a inicialização do workspace. Os cenários e relatórios estão previstos na tarefa M1.08 do plano.

## Verificações

```sh
pnpm run typecheck
pnpm run test
pnpm run lint
```

O projeto usa TypeScript estrito com ESM e resolução `NodeNext`. Use a extensão `.js` nos imports relativos entre fontes TypeScript e o nome do pacote nos imports entre workspaces. O build emite JavaScript e declarações em `dist/` na ordem das dependências. O Vitest roda em Node.js e o teste smoke executa o CLI após o build.

Consulte o [plano de implementação](docs/implementation-plan.md) para acompanhar o Marco 1.
