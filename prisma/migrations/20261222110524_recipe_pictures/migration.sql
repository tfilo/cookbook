-- CreateTable
CREATE TABLE "Picture" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "recipeId" UUID,
    "position" INTEGER,
    "uploaderId" UUID,
    "createdAt" TIMESTAMP(0) NOT NULL,

    CONSTRAINT "Picture_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Picture_uploaderId_idx" ON "Picture"("uploaderId");

-- CreateIndex
CREATE INDEX "Picture_createdAt_idx" ON "Picture"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Picture_recipeId_position_key" ON "Picture"("recipeId", "position");

-- AddForeignKey
ALTER TABLE "Picture" ADD CONSTRAINT "Picture_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Picture" ADD CONSTRAINT "Picture_uploaderId_fkey" FOREIGN KEY ("uploaderId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
