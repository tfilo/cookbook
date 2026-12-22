import { readFile } from 'node:fs/promises';

const MIGRATION = new URL('../prisma/migrations/20261220193300_init/migration.sql', import.meta.url);

/** The statement of the init migration that fills `table` with what a new installation starts with. */
export async function seedStatement(table: 'Category' | 'Tag' | 'Unit') {
    const statements = (await readFile(MIGRATION, 'utf8')).split(/;$/m);
    const seed = statements.find((statement) => statement.includes(`INSERT INTO "${table}" (`));
    if (!seed) {
        throw new Error(`The init migration does not seed ${table}`);
    }
    return seed;
}
