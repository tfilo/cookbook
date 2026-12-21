-- CreateTable
-- citext makes the names unique whatever their letter case; the Slovak collation sorts the lists the Slovak way, so
-- "Črievko" comes after "Centiliter" and "Štipka" after "Strúčik". Prisma cannot declare a column's collation.
CREATE TABLE "UnitGroup" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "name" CITEXT COLLATE "sk-x-icu" NOT NULL,

    CONSTRAINT "UnitGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Unit" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "name" CITEXT COLLATE "sk-x-icu" NOT NULL,
    "abbreviation" TEXT NOT NULL,
    "requiresQuantity" BOOLEAN NOT NULL,
    "unitGroupId" UUID NOT NULL,

    CONSTRAINT "Unit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UnitGroup_name_key" ON "UnitGroup"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Unit_name_key" ON "Unit"("name");

-- CreateIndex
CREATE INDEX "Unit_unitGroupId_idx" ON "Unit"("unitGroupId");

-- AddForeignKey
-- RESTRICT: a Unit group that holds a Unit cannot be deleted.
ALTER TABLE "Unit" ADD CONSTRAINT "Unit_unitGroupId_fkey" FOREIGN KEY ("unitGroupId") REFERENCES "UnitGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
