ALTER TABLE "game"."arena_ranked_accounts" ADD COLUMN "completed_challenges" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "game"."arena_ranked_accounts" ADD COLUMN "highest_division" integer;--> statement-breakpoint
-- Reconstitui as conquistas de quem já jogou na M4.04.
-- A defesa altera a divisão somente a partir do quinto desafio concluído.
WITH completed AS (
	SELECT "id", "challenger_id", "defender_id", "settled_at",
		"challenger_rating" + "rating_delta" AS challenger_result,
		"defender_rating" - "rating_delta" AS defender_result
	FROM "game"."arena_ranked_matches"
	WHERE "status" = 'completed'
), results AS (
	SELECT "challenger_id" AS account_id, "id", "settled_at", challenger_result AS rating, true AS offense
	FROM completed
	UNION ALL
	SELECT "defender_id", "id", "settled_at", defender_result, false FROM completed
), progress AS (
	SELECT account_id, rating,
		count(*) FILTER (WHERE offense) OVER (
			PARTITION BY account_id ORDER BY "settled_at", "id" ROWS UNBOUNDED PRECEDING
		) AS challenges
	FROM results
), totals AS (
	SELECT account_id, max(challenges) AS challenges,
		max(rating) FILTER (WHERE challenges >= 5) AS qualified_peak
	FROM progress GROUP BY account_id
)
UPDATE "game"."arena_ranked_accounts" a
SET "completed_challenges" = t.challenges,
	"highest_division" = CASE
		WHEN t.qualified_peak >= 2050 THEN 7
		WHEN t.qualified_peak >= 1950 THEN 6
		WHEN t.qualified_peak >= 1850 THEN 5
		WHEN t.qualified_peak >= 1750 THEN 4
		WHEN t.qualified_peak >= 1650 THEN 3
		WHEN t.qualified_peak >= 1550 THEN 2
		WHEN t.qualified_peak IS NOT NULL THEN 1
	END
FROM totals t WHERE t.account_id = a."account_id";--> statement-breakpoint
CREATE INDEX "arena_ranked_accounts_leaderboard_idx" ON "game"."arena_ranked_accounts" USING btree ("rating" DESC NULLS LAST,"account_id") WHERE "game"."arena_ranked_accounts"."highest_division" is not null;--> statement-breakpoint
ALTER TABLE "game"."arena_ranked_accounts" ADD CONSTRAINT "arena_ranked_accounts_ranking" CHECK ("game"."arena_ranked_accounts"."completed_challenges" >= 0
    and (("game"."arena_ranked_accounts"."completed_challenges" < 5) = ("game"."arena_ranked_accounts"."highest_division" is null))
    and ("game"."arena_ranked_accounts"."highest_division" is null or "game"."arena_ranked_accounts"."highest_division" between 1 and 7));
