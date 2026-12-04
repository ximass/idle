CREATE TABLE "game"."account_starter_weapon_grants" (
	"account_id" uuid NOT NULL,
	"class_id" text NOT NULL,
	"equipment_id" uuid NOT NULL,
	"operation_id" uuid NOT NULL,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_starter_weapon_grants_account_id_class_id_pk" PRIMARY KEY("account_id","class_id"),
	CONSTRAINT "account_starter_weapon_grants_operation_id_unique" UNIQUE("operation_id")
);
--> statement-breakpoint
ALTER TABLE "game"."account_starter_weapon_grants" ADD CONSTRAINT "account_starter_weapon_grants_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "game"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."account_starter_weapon_grants" ADD CONSTRAINT "account_starter_weapon_grants_operation_id_economy_operations_id_fk" FOREIGN KEY ("operation_id") REFERENCES "game"."economy_operations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- D-328: registra as armas iniciais já concedidas (uma por conta e classe, a mais antiga) a partir das operações
-- `starter-weapon`, cuja chave é o ID do personagem. Em banco vazio não insere nada.
INSERT INTO "game"."account_starter_weapon_grants" ("account_id", "class_id", "equipment_id", "operation_id", "granted_at")
SELECT DISTINCT ON (o."account_id", c."class_id")
	o."account_id", c."class_id", m."equipment_id", o."id", o."created_at"
FROM "game"."economy_operations" o
JOIN "game"."characters" c ON c."id" = o."operation_key" AND c."account_id" = o."account_id"
JOIN "game"."inventory_movements" m ON m."operation_id" = o."id" AND m."kind" = 'grant'
WHERE o."kind" = 'assets' AND o."reason" = 'starter-weapon'
ORDER BY o."account_id", c."class_id", o."created_at", o."id";
