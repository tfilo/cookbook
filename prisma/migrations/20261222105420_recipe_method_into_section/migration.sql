-- A Recipe no longer has a Method of its own: each one becomes a new Section without a name, after the Recipe's others.
INSERT INTO "Section" ("recipeId", "position", "name", "method")
SELECT r."id", COALESCE((SELECT MAX(s."position") + 1 FROM "Section" s WHERE s."recipeId" = r."id"), 0), NULL, r."method"
FROM "Recipe" r
WHERE r."method" IS NOT NULL;

-- AlterTable
ALTER TABLE "Recipe" DROP COLUMN "method";
