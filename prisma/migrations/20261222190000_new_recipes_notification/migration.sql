-- Every User, existing ones included, gets the daily New recipes notification until they turn it off.
-- AlterTable
ALTER TABLE "User" ADD COLUMN     "newRecipesNotification" BOOLEAN NOT NULL DEFAULT true;
