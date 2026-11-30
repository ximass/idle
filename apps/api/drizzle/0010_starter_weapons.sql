-- Concede e equipa a arma inicial da classe aos personagens ativos sem arma na mão principal.
-- A operação e a impressão digital repetem `grantStarterWeapon`; a chave é o ID do personagem.
-- O perfil de combate não muda, pois a mão vazia já usava a mesma arma, e as revisões das builds são preservadas.
CREATE TEMP TABLE "starter_weapon_backfill" AS
SELECT
	c."id" AS "character_id",
	c."account_id",
	w."definition_id",
	uuidv7() AS "operation_id",
	uuidv7() AS "equipment_id"
FROM "game"."characters" c
JOIN (VALUES
	('warrior', 'training-sword'),
	('archer', 'training-bow'),
	('mage', 'apprentice-staff'),
	('rogue', 'training-dagger'),
	('cleric', 'acolyte-mace'),
	('paladin', 'initiate-mace')
) AS w("class_id", "definition_id") ON w."class_id" = c."class_id"
WHERE c."deleted_at" IS NULL
	AND NOT EXISTS (
		SELECT 1 FROM "game"."character_equipment" e
		WHERE e."character_id" = c."id" AND e."slot" = 'main-hand'
	);--> statement-breakpoint
INSERT INTO "game"."economy_operations" ("id", "account_id", "kind", "operation_key", "fingerprint", "reason")
SELECT
	b."operation_id", b."account_id", 'assets', b."character_id",
	encode(sha256(convert_to(
		'{"reason":"starter-weapon","payload":{"characterId":"' || b."character_id" || '","definitionId":"' || b."definition_id" || '"}}',
		'UTF8'
	)), 'hex'),
	'starter-weapon'
FROM "starter_weapon_backfill" b;--> statement-breakpoint
INSERT INTO "game"."equipment_instances" ("id", "account_id", "definition_id", "definition_version")
SELECT b."equipment_id", b."account_id", b."definition_id", 'inventory-0.1.0-experimental.4'
FROM "starter_weapon_backfill" b;--> statement-breakpoint
INSERT INTO "game"."character_equipment" ("account_id", "character_id", "slot", "equipment_id")
SELECT b."account_id", b."character_id", 'main-hand', b."equipment_id"
FROM "starter_weapon_backfill" b;--> statement-breakpoint
INSERT INTO "game"."inventory_movements" ("operation_id", "kind", "equipment_id", "character_id", "slot")
SELECT b."operation_id", m."kind"::"game"."inventory_movement_kind", b."equipment_id",
	CASE WHEN m."kind" = 'equip' THEN b."character_id" END,
	CASE WHEN m."kind" = 'equip' THEN 'main-hand'::"game"."equipment_slot" END
FROM "starter_weapon_backfill" b
CROSS JOIN (VALUES ('grant'), ('equip')) AS m("kind");--> statement-breakpoint
DROP TABLE "starter_weapon_backfill";
