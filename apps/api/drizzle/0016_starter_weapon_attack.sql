-- D-318: leva as instâncias das seis armas iniciais ao catálogo `inventory-0.1.0-experimental.7`, que lhes dá ataque base
-- (D-314). Sem esta migração elas ficariam sem atributos e o aprimoramento não teria efeito nelas. A atualização é
-- explícita, por definição e idempotente: reexecutá-la não altera nada além do que ainda estiver em versão anterior.
--
-- Impacto em atividades e snapshots (conferido em `apps/api/test/enhancement-migration.integration.ts`):
-- - Atividades abertas guardam o perfil de combate no checkpoint, gravado ao iniciar, e liquidam só por ele; seguem
--   liquidando sem divergência e com o mesmo resultado, sem os atributos novos da arma. A atividade seguinte já os usa.
-- - A aparência (`activity_participants.equipment_appearance`) e as partidas de arena (`arena_training_matches`) são
--   snapshots imutáveis, nunca recalculados a partir da instância.
-- - Os atributos exibidos do personagem, da formação de arena e das cotações passam a incluir o ataque base da arma
--   equipada; nenhuma revisão de build é alterada, pois o ID da arma e as habilidades não mudam.
UPDATE "game"."equipment_instances"
SET "definition_version" = 'inventory-0.1.0-experimental.7'
WHERE "definition_id" IN ('training-sword', 'apprentice-staff', 'acolyte-mace', 'training-bow', 'training-dagger', 'initiate-mace')
	AND "definition_version" <> 'inventory-0.1.0-experimental.7';
