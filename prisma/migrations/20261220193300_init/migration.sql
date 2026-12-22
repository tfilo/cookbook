-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- Prisma cannot declare an extension here without a preview feature, so this migration creates both.
-- citext makes usernames, emails and the names an Admin manages unique regardless of letter case.
CREATE EXTENSION IF NOT EXISTS citext;

-- unaccent lets the search on Recepty ignore accents, so "kapusta" finds "kapustá".
CREATE EXTENSION IF NOT EXISTS unaccent;

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'CREATOR', 'VIEWER');

-- CreateEnum
CREATE TYPE "UserState" AS ENUM ('PENDING', 'ACTIVE', 'DISABLED');

-- CreateEnum
CREATE TYPE "EmailVerificationPurpose" AS ENUM ('REGISTRATION', 'EMAIL_CHANGE');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "username" CITEXT NOT NULL,
    "email" CITEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "passwordSetAt" TIMESTAMP(0),
    "role" "Role" NOT NULL DEFAULT 'VIEWER',
    "state" "UserState" NOT NULL DEFAULT 'PENDING',
    "newRecipesNotification" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(0) NOT NULL,
    "updatedAt" TIMESTAMP(0) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailVerificationToken" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "tokenHash" TEXT NOT NULL,
    "email" CITEXT NOT NULL,
    "purpose" "EmailVerificationPurpose" NOT NULL,
    "userId" UUID,
    "expiresAt" TIMESTAMP(0) NOT NULL,
    "usedAt" TIMESTAMP(0),
    "createdAt" TIMESTAMP(0) NOT NULL,

    CONSTRAINT "EmailVerificationToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PasswordResetToken" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "tokenHash" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "expiresAt" TIMESTAMP(0) NOT NULL,
    "usedAt" TIMESTAMP(0),
    "createdAt" TIMESTAMP(0) NOT NULL,

    CONSTRAINT "PasswordResetToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "tokenHash" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "expiresAt" TIMESTAMP(0) NOT NULL,
    "lastUsedAt" TIMESTAMP(0) NOT NULL,
    "createdAt" TIMESTAMP(0) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- The "sk-x-icu" collation, here and on the tables below, sorts a list by name the Slovak way, so "Čokoláda" comes
-- after "Cesto" and "Chlieb" after "Hlavné jedlá". Prisma cannot declare a column's collation.
-- CreateTable
CREATE TABLE "Category" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "name" CITEXT COLLATE "sk-x-icu" NOT NULL,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tag" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "name" CITEXT COLLATE "sk-x-icu" NOT NULL,

    CONSTRAINT "Tag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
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

-- CreateTable
CREATE TABLE "Recipe" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "name" TEXT COLLATE "sk-x-icu" NOT NULL,
    "description" TEXT,
    "servings" INTEGER,
    "categoryId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "createdAt" TIMESTAMP(0) NOT NULL,
    "editorId" UUID NOT NULL,
    "updatedAt" TIMESTAMP(0) NOT NULL,

    CONSTRAINT "Recipe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecipeRelation" (
    "recipeId" UUID NOT NULL,
    "relatedId" UUID NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "RecipeRelation_pkey" PRIMARY KEY ("recipeId","relatedId")
);

-- CreateTable
CREATE TABLE "Source" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "recipeId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "text" TEXT NOT NULL,

    CONSTRAINT "Source_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Section" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "recipeId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT,
    "method" TEXT,

    CONSTRAINT "Section_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ingredient" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "sectionId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "unitId" UUID NOT NULL,
    "quantity" DECIMAL(7,2),

    CONSTRAINT "Ingredient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Picture" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "recipeId" UUID,
    "position" INTEGER,
    "uploaderId" UUID,
    "createdAt" TIMESTAMP(0) NOT NULL,

    CONSTRAINT "Picture_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_RecipeToTag" (
    "A" UUID NOT NULL,
    "B" UUID NOT NULL,

    CONSTRAINT "_RecipeToTag_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "EmailVerificationToken_tokenHash_key" ON "EmailVerificationToken"("tokenHash");

-- CreateIndex
CREATE INDEX "EmailVerificationToken_userId_idx" ON "EmailVerificationToken"("userId");

-- CreateIndex
CREATE INDEX "EmailVerificationToken_expiresAt_idx" ON "EmailVerificationToken"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "PasswordResetToken_tokenHash_key" ON "PasswordResetToken"("tokenHash");

-- CreateIndex
CREATE INDEX "PasswordResetToken_userId_idx" ON "PasswordResetToken"("userId");

-- CreateIndex
CREATE INDEX "PasswordResetToken_expiresAt_idx" ON "PasswordResetToken"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Category_name_key" ON "Category"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Tag_name_key" ON "Tag"("name");

-- CreateIndex
CREATE UNIQUE INDEX "UnitGroup_name_key" ON "UnitGroup"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Unit_name_key" ON "Unit"("name");

-- CreateIndex
CREATE INDEX "Unit_unitGroupId_idx" ON "Unit"("unitGroupId");

-- CreateIndex
CREATE INDEX "Recipe_categoryId_idx" ON "Recipe"("categoryId");

-- CreateIndex
CREATE INDEX "Recipe_authorId_idx" ON "Recipe"("authorId");

-- CreateIndex
CREATE INDEX "Recipe_editorId_idx" ON "Recipe"("editorId");

-- CreateIndex
CREATE INDEX "RecipeRelation_relatedId_idx" ON "RecipeRelation"("relatedId");

-- CreateIndex
CREATE UNIQUE INDEX "RecipeRelation_recipeId_position_key" ON "RecipeRelation"("recipeId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "Source_recipeId_position_key" ON "Source"("recipeId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "Section_recipeId_position_key" ON "Section"("recipeId", "position");

-- CreateIndex
CREATE INDEX "Ingredient_unitId_idx" ON "Ingredient"("unitId");

-- CreateIndex
CREATE UNIQUE INDEX "Ingredient_sectionId_position_key" ON "Ingredient"("sectionId", "position");

-- CreateIndex
CREATE INDEX "Picture_uploaderId_idx" ON "Picture"("uploaderId");

-- CreateIndex
CREATE INDEX "Picture_createdAt_idx" ON "Picture"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Picture_recipeId_position_key" ON "Picture"("recipeId", "position");

-- CreateIndex
CREATE INDEX "_RecipeToTag_B_index" ON "_RecipeToTag"("B");

-- AddForeignKey
ALTER TABLE "EmailVerificationToken" ADD CONSTRAINT "EmailVerificationToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PasswordResetToken" ADD CONSTRAINT "PasswordResetToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
-- RESTRICT: a Unit group that holds a Unit cannot be deleted.
ALTER TABLE "Unit" ADD CONSTRAINT "Unit_unitGroupId_fkey" FOREIGN KEY ("unitGroupId") REFERENCES "UnitGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
-- RESTRICT: a Category that a Recipe is in cannot be deleted.
ALTER TABLE "Recipe" ADD CONSTRAINT "Recipe_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Recipe" ADD CONSTRAINT "Recipe_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Recipe" ADD CONSTRAINT "Recipe_editorId_fkey" FOREIGN KEY ("editorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeRelation" ADD CONSTRAINT "RecipeRelation_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeRelation" ADD CONSTRAINT "RecipeRelation_relatedId_fkey" FOREIGN KEY ("relatedId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Source" ADD CONSTRAINT "Source_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Section" ADD CONSTRAINT "Section_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ingredient" ADD CONSTRAINT "Ingredient_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
-- RESTRICT: a Unit that an Ingredient uses cannot be deleted.
ALTER TABLE "Ingredient" ADD CONSTRAINT "Ingredient_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Picture" ADD CONSTRAINT "Picture_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Picture" ADD CONSTRAINT "Picture_uploaderId_fkey" FOREIGN KEY ("uploaderId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_RecipeToTag" ADD CONSTRAINT "_RecipeToTag_A_fkey" FOREIGN KEY ("A") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
-- CASCADE: deleting a Tag removes it from every Recipe that has it.
ALTER TABLE "_RecipeToTag" ADD CONSTRAINT "_RecipeToTag_B_fkey" FOREIGN KEY ("B") REFERENCES "Tag"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A Recipe never refers to itself.
ALTER TABLE "RecipeRelation" ADD CONSTRAINT "RecipeRelation_not_self_check" CHECK ("recipeId" <> "relatedId");

-- A new installation starts with the family's Categories. An Admin can rename or delete each of them.
-- One statement, so src/categories/categories-seed.server.test.ts can run it again on an empty table.
INSERT INTO "Category" ("name") VALUES
    ('Dezerty'),
    ('Hlavné jedlá'),
    ('Ostatné'),
    ('Pečivo'),
    ('Polievky'),
    ('Prílohy');

-- A new installation starts with the family's Tags. An Admin can rename or delete each of them.
-- One statement, so src/tags/tags-seed.server.test.ts can run it again on an empty table.
INSERT INTO "Tag" ("name") VALUES
    ('Bezmäsité'),
    ('Bravčové mäso'),
    ('Cestoviny'),
    ('Džem'),
    ('Exotika'),
    ('Hovädzie mäso'),
    ('Huby'),
    ('Krémová polievka'),
    ('Kuracie mäso'),
    ('Kvások'),
    ('Kysnuté cesto'),
    ('Morčacie mäso'),
    ('Nátierka'),
    ('Nekysnuté cesto'),
    ('Nepečené koláče'),
    ('Paštéta'),
    ('Ryby'),
    ('Šalát'),
    ('Sladké pečivo'),
    ('Slané pečivo');

-- A new installation starts with the family's Unit groups and Units. An Admin can change or delete each of them.
-- One statement, so src/units/units-seed.server.test.ts can run it again on empty tables.
WITH "groups" AS (
    INSERT INTO "UnitGroup" ("name") VALUES
        ('Dĺžka'),
        ('Hmotnosť'),
        ('Množstvo'),
        ('Objem'),
        ('Ostatné')
    RETURNING "id", "name"
)
INSERT INTO "Unit" ("name", "abbreviation", "requiresQuantity", "unitGroupId")
SELECT "units"."name", "units"."abbreviation", "units"."requiresQuantity", "groups"."id"
FROM (VALUES
    ('Dĺžka', 'Centimeter', 'cm', TRUE),
    ('Hmotnosť', 'Dekagram', 'dkg', TRUE),
    ('Hmotnosť', 'Gram', 'g', TRUE),
    ('Hmotnosť', 'Kilogram', 'kg', TRUE),
    ('Množstvo', 'Balenie', 'bal.', TRUE),
    ('Množstvo', 'Čajová lyžička', 'č.l.', TRUE),
    ('Množstvo', 'Črievko', 'čriev.', TRUE),
    ('Množstvo', 'Hrnček', 'hrnček', TRUE),
    ('Množstvo', 'Hrsť', 'hr.', TRUE),
    ('Množstvo', 'Konzerva', 'konz.', TRUE),
    ('Množstvo', 'Kus', 'ks', TRUE),
    ('Množstvo', 'Plátok', 'plátok', TRUE),
    ('Množstvo', 'Polievková lyžica', 'p.l.', TRUE),
    ('Množstvo', 'Šálka', 'šál.', TRUE),
    ('Množstvo', 'Strúčik', 'str.', TRUE),
    ('Množstvo', 'Vetvička', 'vet.', TRUE),
    ('Množstvo', 'Zväzok', 'zv.', TRUE),
    ('Objem', 'Centiliter', 'cl', TRUE),
    ('Objem', 'Deciliter', 'dl', TRUE),
    ('Objem', 'Liter', 'L', TRUE),
    ('Objem', 'Mililiter', 'ml', TRUE),
    ('Ostatné', 'Podľa potreby', 'p.p.', FALSE),
    ('Ostatné', 'Štipka', 'št.', FALSE)
) AS "units" ("groupName", "name", "abbreviation", "requiresQuantity")
JOIN "groups" ON "groups"."name" = "units"."groupName";
