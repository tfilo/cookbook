import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { createTestUser } from '../../test/test-user';
import { db } from '../db.server';
import { Role } from '../generated/prisma/client';
import { unitGroupsService, unitsService } from './units.server';

// Every test starts with emptied tables, so this runs the seeding migration again to see what a new installation holds.
const SEED = new URL('../../prisma/migrations/20261221122606_seed_units/migration.sql', import.meta.url);

it("starts a new installation with the family's Unit groups and Units, sorted the Slovak way", async () => {
    await db.$executeRawUnsafe(await readFile(SEED, 'utf8'));
    const admin = await createTestUser('jana', '2026-12-21T10:00:00', { role: Role.ADMIN });

    expect((await unitGroupsService.list(admin)).map(({ name }) => name)).toEqual(['Dĺžka', 'Hmotnosť', 'Množstvo', 'Objem', 'Ostatné']);
    expect(
        (await unitsService.list(admin)).map(({ unitGroupName, name, abbreviation, requiresQuantity }) => [
            unitGroupName,
            name,
            abbreviation,
            requiresQuantity
        ])
    ).toEqual([
        ['Dĺžka', 'Centimeter', 'cm', true],
        ['Hmotnosť', 'Dekagram', 'dkg', true],
        ['Hmotnosť', 'Gram', 'g', true],
        ['Hmotnosť', 'Kilogram', 'kg', true],
        ['Množstvo', 'Balenie', 'bal.', true],
        ['Množstvo', 'Čajová lyžička', 'č.l.', true],
        ['Množstvo', 'Črievko', 'čriev.', true],
        ['Množstvo', 'Hrnček', 'hrnček', true],
        ['Množstvo', 'Hrsť', 'hr.', true],
        ['Množstvo', 'Konzerva', 'konz.', true],
        ['Množstvo', 'Kus', 'ks', true],
        ['Množstvo', 'Plátok', 'plátok', true],
        ['Množstvo', 'Polievková lyžica', 'p.l.', true],
        ['Množstvo', 'Strúčik', 'str.', true],
        ['Množstvo', 'Šálka', 'šál.', true],
        ['Množstvo', 'Vetvička', 'vet.', true],
        ['Množstvo', 'Zväzok', 'zv.', true],
        ['Objem', 'Centiliter', 'cl', true],
        ['Objem', 'Deciliter', 'dl', true],
        ['Objem', 'Liter', 'L', true],
        ['Objem', 'Mililiter', 'ml', true],
        ['Ostatné', 'Podľa potreby', 'p.p.', false],
        ['Ostatné', 'Štipka', 'št.', false]
    ]);
});
