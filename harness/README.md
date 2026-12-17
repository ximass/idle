# Harness do projeto

O [`AGENTS.md`](../AGENTS.md) é a entrada comum para regras de trabalho. O [plano](../docs/implementation-plan.md) registra o estado das tarefas e suas evidências. As decisões de produto e arquitetura ficam no [documento principal](../docs/medieval-rpg-projeto.md).

| Recurso compartilhado | Função |
| --- | --- |
| [`rules/git.json`](rules/git.json) | Define os prefixos que pedem aprovação nos três agentes. |
| [`rules/visual.md`](rules/visual.md) | Checklist comum para sprites, animações, cenários e revisão de interface. |
| [`hooks/session-start.mjs`](hooks/session-start.mjs) | Entrega memória e regra visual aos agentes com hook de sessão. Requer Node.js no `PATH`. |
| [`memories/project.md`](memories/project.md) | Guarda contexto compartilhado, curto e revisável no Git. |

## Integrações

- **Codex.** Lê `AGENTS.md`. Os [hooks](../.codex/hooks.json) usam Git para localizar o script compartilhado, inclusive em subdiretórios. As [regras](../.codex/rules/git.rules) declaram os prefixos de aprovação. Abra uma nova sessão em um checkout confiável e revise o hook em `/hooks` no CLI ou em **Settings → Hooks** no app. [Documentação de hooks](https://learn.chatgpt.com/docs/hooks) · [Documentação de regras](https://learn.chatgpt.com/docs/agent-configuration/rules)
- **Claude Code.** O [`CLAUDE.md`](../CLAUDE.md) importa `AGENTS.md`. O [arquivo de configuração](../.claude/settings.json) registra o mesmo hook e os pedidos de aprovação. Aceite a confiança no checkout para ativar os hooks e confira a configuração em `/hooks`. [Documentação de instruções](https://code.claude.com/docs/en/memory) · [Documentação de hooks](https://code.claude.com/docs/en/hooks) · [Documentação de permissões](https://code.claude.com/docs/en/permissions)
- **OpenCode.** Lê `AGENTS.md` e carrega a mesma memória e regra visual por `instructions` sempre que monta o contexto. O [arquivo de configuração](../opencode.json) usa o formato de permissões V1, também aceito pelo V2. Use o modo normal de aprovação para receber as confirmações. [Documentação de instruções](https://opencode.ai/docs/instructions/) · [Compatibilidade V1 e V2](https://opencode.ai/docs/migrate-v1/#permissions-and-tools)

As permissões nativas correspondem aos prefixos de `git commit`, `git push` e `git reset --hard`, com Git direto, `rtk git` ou `rtk proxy git`. A regra do `AGENTS.md` sobre autorização também vale para outras formas de executar ações sensíveis.

## Manutenção

Registre na memória aprendizados confirmados que ajudem em tarefas futuras. Aponte a origem no plano, no documento principal ou em um teste. Mantenha a memória livre de segredos, dados pessoais e transcrições.

O [Guia do jogo](../apps/web/src/content/guide.ts) é a documentação para jogadores disponível em `/guia`. A regra compartilhada no [AGENTS.md](../AGENTS.md) exige que a seção seja atualizada na mesma entrega de uma funcionalidade relevante. Preserve os identificadores das seções existentes para manter válidos os links diretos. A busca indexa o título, os parágrafos e as palavras-chave.

Ao alterar `rules/git.json`, atualize as regras nativas dos três agentes. Na raiz do projeto, rode `rtk proxy node --test harness/harness.test.mjs` para conferir os adaptadores e o conteúdo entregue pelo hook. O teste do Codex usa o CLI quando disponível.
