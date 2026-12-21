-- A new installation starts with the family's Unit groups and Units. An Admin can change or delete each of them.
-- One statement, so src/units/units-seed.server.test.ts can run this file again on empty tables.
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
