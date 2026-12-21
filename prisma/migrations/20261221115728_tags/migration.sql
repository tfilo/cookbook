-- CreateTable
-- citext makes the name unique whatever its letter case; the Slovak collation sorts the list the Slovak way, so
-- "Šalát" comes after "Sladké pečivo" and "Chlieb" after "Huby". Prisma cannot declare a column's collation.
CREATE TABLE "Tag" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "name" CITEXT COLLATE "sk-x-icu" NOT NULL,

    CONSTRAINT "Tag_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Tag_name_key" ON "Tag"("name");
