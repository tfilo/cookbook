import { expect, it } from 'vitest';
import { seedStatement } from '../../test/seed-statement';
import { createTestUser } from '../../test/test-user';
import { db } from '../db.server';
import { Role } from '../generated/prisma/client';
import { categoriesService } from './categories.server';

// Every test starts with emptied tables, so this runs the migration's seed again to see what a new installation holds.
it('starts a new installation with the six Categories, sorted the Slovak way', async () => {
    await db.$executeRawUnsafe(await seedStatement('Category'));
    const admin = await createTestUser('jana', '2026-12-21T10:00:00', { role: Role.ADMIN });

    expect((await categoriesService.list(admin)).map(({ name }) => name)).toEqual([
        'Dezerty',
        'Hlavné jedlá',
        'Ostatné',
        'Pečivo',
        'Polievky',
        'Prílohy'
    ]);
});
