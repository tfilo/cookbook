-- unaccent lets the search on Recepty ignore accents, so "kapusta" finds "kapustá". Prisma cannot declare an extension
-- here without a preview feature, so this migration creates it.
CREATE EXTENSION IF NOT EXISTS unaccent;
