# Memória do projeto

- O baseline aprovado v0.19.0 consolida as decisões D-001 a D-285 em `docs/medieval-rpg-projeto.md`. A seção 14F reúne os contratos de referência para o motor e o conteúdo. Consulte a decisão pertinente antes de transformar exemplos ou coeficientes em regras.
- Para retomar a implementação, consulte o Marco 1 em `docs/implementation-plan.md`. O estado e a evidência de cada tarefa ficam no próprio plano.
- O bootstrap M1.01 validou Node.js 26 LTS, pnpm 11.25.0 e ESM com `NodeNext`. O build segue as dependências do workspace e o smoke executa o CLI compilado. Consulte `README.md` para os comandos e a convenção de imports.
- A M1.02 define os contratos em `packages/game-types/src` e o catálogo inicial em `packages/game-content/src/experimental.ts`. Valide o catálogo e as regras injetadas com `validateCombatContent` antes de validar snapshots individuais. Os secundários desses snapshots já incluem equipamento. A evidência está em `test/combat-data.test.ts`.
- A M1.03 deriva atributos a partir das bases, com coeficientes injetados. `resolveDamage` recebe atributos efetivos e rolls externos em 0–9.999, com resíduo em BigInt. `regenerateMana` também devolve resíduo para a retomada. As políticas experimentais ficam no plano e a evidência está em `test/attributes.test.ts` e `test/combat-math.test.ts`.
- Ao avaliar mudanças no motor, confira se o simulador continua usando o mesmo motor puro destinado ao backend. As tarefas M1.04, M1.05 e M1.09 concentram as verificações de determinismo, tempo virtual e equivalência após retomada.
- Para retomar uma questão de balanceamento, consulte a seção 8 do plano. Ela identifica as hipóteses pendentes e a evidência esperada para cada uma.
