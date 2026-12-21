-- Roles become Admin, Creator and Viewer. Every User who had the Role User becomes a Viewer, as an approved
-- Registration now does; renaming the value keeps their rows as they are.
ALTER TYPE "Role" RENAME VALUE 'USER' TO 'VIEWER';
ALTER TYPE "Role" ADD VALUE 'CREATOR' BEFORE 'VIEWER';

-- AlterTable
ALTER TABLE "User" ALTER COLUMN "role" SET DEFAULT 'VIEWER';
