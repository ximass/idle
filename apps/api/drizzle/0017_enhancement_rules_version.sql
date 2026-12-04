-- M4.02 (B6): a instância guarda a versão das regras de aprimoramento que definiu o bônus do nível atual, para que regras
-- futuras (outro `bonusBpsPerLevel`, por exemplo) nunca reinterpretem em silêncio os atributos de itens já aprimorados.
-- Nível 0 não tem versão; todo nível aprimorado tem. As instâncias já aprimoradas nasceram da única versão publicada até
-- aqui, `enhancement-0.1.0-experimental.1`, e a recebem antes de a restrição passar a valer.
ALTER TABLE "game"."equipment_instances" ADD COLUMN "enhancement_rules_version" text;--> statement-breakpoint
UPDATE "game"."equipment_instances" SET "enhancement_rules_version" = 'enhancement-0.1.0-experimental.1' WHERE "enhancement_level" > 0;--> statement-breakpoint
ALTER TABLE "game"."equipment_instances" ADD CONSTRAINT "equipment_instances_enhancement_rules_version" CHECK ("game"."equipment_instances"."enhancement_level" = 0 and "game"."equipment_instances"."enhancement_rules_version" is null
    or "game"."equipment_instances"."enhancement_level" > 0 and "game"."equipment_instances"."enhancement_rules_version" is not null);
