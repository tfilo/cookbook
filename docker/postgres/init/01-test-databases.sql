-- Runs once, when the data volume is first created.
-- Vitest and Playwright each get their own database, so both suites can run at the same time.
CREATE DATABASE cookbook_test OWNER cookbook;
CREATE DATABASE cookbook_e2e OWNER cookbook;
-- Prisma's shadow database: `npm run db:migration` and `npm run db:check` replay the migrations into it,
-- and Prisma empties it on each run. On an older volume those commands create it themselves.
CREATE DATABASE cookbook_shadow OWNER cookbook;
