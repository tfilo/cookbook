-- CreateTable
CREATE TABLE "LoginFailureCount" (
    "key" TEXT NOT NULL,
    "forUser" BOOLEAN NOT NULL,
    "failedAt" TIMESTAMP(0)[],
    "waits" INTEGER NOT NULL,
    "waitUntil" TIMESTAMP(0),
    "expiresAt" TIMESTAMP(0) NOT NULL,

    CONSTRAINT "LoginFailureCount_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "LoginFailureCount_forUser_expiresAt_key_idx" ON "LoginFailureCount"("forUser", "expiresAt", "key");
