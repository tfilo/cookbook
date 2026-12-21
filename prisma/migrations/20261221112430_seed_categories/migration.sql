-- A new installation starts with the family's Categories. An Admin can rename or delete each of them.
-- One statement, so src/categories/categories-seed.server.test.ts can run this file again on an empty table.
INSERT INTO "Category" ("name") VALUES
    ('Dezerty'),
    ('Hlavné jedlá'),
    ('Ostatné'),
    ('Pečivo'),
    ('Polievky'),
    ('Prílohy');
