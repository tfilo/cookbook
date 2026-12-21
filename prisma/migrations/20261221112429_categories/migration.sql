-- CreateTable
-- citext makes the name unique whatever its letter case; the Slovak collation sorts the list the Slovak way, so
-- "Čokoláda" comes after "Cesto" and "Chlieb" after "Hlavné jedlá". Prisma cannot declare a column's collation.
CREATE TABLE "Category" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "name" CITEXT COLLATE "sk-x-icu" NOT NULL,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Category_name_key" ON "Category"("name");
