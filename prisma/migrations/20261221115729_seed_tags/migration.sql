-- A new installation starts with the family's Tags. An Admin can rename or delete each of them.
-- One statement, so src/tags/tags-seed.server.test.ts can run this file again on an empty table.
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
