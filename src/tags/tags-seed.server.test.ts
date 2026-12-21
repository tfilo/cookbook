import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { createTestUser } from '../../test/test-user';
import { db } from '../db.server';
import { Role } from '../generated/prisma/client';
import { tagsService } from './tags.server';

// Every test starts with emptied tables, so this runs the seeding migration again to see what a new installation holds.
const SEED = new URL('../../prisma/migrations/20261221115729_seed_tags/migration.sql', import.meta.url);

it("starts a new installation with the family's twenty Tags, sorted the Slovak way", async () => {
    await db.$executeRawUnsafe(await readFile(SEED, 'utf8'));
    const admin = await createTestUser('jana', '2026-12-21T10:00:00', { role: Role.ADMIN });

    expect((await tagsService.list(admin)).map(({ name }) => name)).toEqual([
        'Bezmäsité',
        'Bravčové mäso',
        'Cestoviny',
        'Džem',
        'Exotika',
        'Hovädzie mäso',
        'Huby',
        'Krémová polievka',
        'Kuracie mäso',
        'Kvások',
        'Kysnuté cesto',
        'Morčacie mäso',
        'Nátierka',
        'Nekysnuté cesto',
        'Nepečené koláče',
        'Paštéta',
        'Ryby',
        'Sladké pečivo',
        'Slané pečivo',
        'Šalát'
    ]);
});
