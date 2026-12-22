-- CreateTable
CREATE TABLE "RecipeRelation" (
    "recipeId" UUID NOT NULL,
    "relatedId" UUID NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "RecipeRelation_pkey" PRIMARY KEY ("recipeId","relatedId")
);

-- CreateIndex
CREATE INDEX "RecipeRelation_relatedId_idx" ON "RecipeRelation"("relatedId");

-- CreateIndex
CREATE UNIQUE INDEX "RecipeRelation_recipeId_position_key" ON "RecipeRelation"("recipeId", "position");

-- AddForeignKey
ALTER TABLE "RecipeRelation" ADD CONSTRAINT "RecipeRelation_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeRelation" ADD CONSTRAINT "RecipeRelation_relatedId_fkey" FOREIGN KEY ("relatedId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A Recipe never refers to itself.
ALTER TABLE "RecipeRelation" ADD CONSTRAINT "RecipeRelation_not_self_check" CHECK ("recipeId" <> "relatedId");
