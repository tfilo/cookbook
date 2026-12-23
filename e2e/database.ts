import pg from 'pg';
import { e2eEnv } from '../playwright.config';

/** Runs `work` with a connection to the e2e database. */
async function withClient<T>(work: (client: pg.Client) => Promise<T>): Promise<T> {
    const client = new pg.Client({ connectionString: e2eEnv.DATABASE_URL });
    await client.connect();
    try {
        return await work(client);
    } finally {
        await client.end();
    }
}

/** Runs an INSERT … RETURNING id, or a SELECT id, and gives the id of its first row. */
async function idOf(client: pg.Client, sql: string, values: unknown[] = []): Promise<string> {
    return (await client.query<{ id: string }>(sql, values)).rows[0].id;
}

/** Adds a Unit group with one Unit, and returns the Unit's id. */
async function addUnit(client: pg.Client, group: string, name: string, abbreviation: string, requiresQuantity: boolean): Promise<string> {
    const groupId = await idOf(client, `INSERT INTO "UnitGroup" (name) VALUES ($1) RETURNING id`, [group]);
    return idOf(client, `INSERT INTO "Unit" (name, abbreviation, "unitGroupId", "requiresQuantity") VALUES ($1, $2, $3, $4) RETURNING id`, [
        name,
        abbreviation,
        groupId,
        requiresQuantity
    ]);
}

/** Empties every application table of the e2e database, so a test starts with no Users. */
export async function resetDatabase(): Promise<void> {
    await withClient(async (client) => {
        const { rows } = await client.query<{ tablename: string }>(
            `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`
        );
        if (rows.length > 0) {
            const tableList = rows.map(({ tablename }) => `"public"."${tablename}"`).join(', ');
            await client.query(`TRUNCATE TABLE ${tableList} RESTART IDENTITY CASCADE`);
        }
    });
}

/**
 * Adds straight to the e2e database what the Recipe form offers: the Category Polievky, the Tags Huby and Bezmäsité,
 * the Unit group Hmotnosť with Gram, which requires a quantity, and Ostatné with Štipka, which does not. Kategórie,
 * Značky and Jednotky have journeys of their own.
 */
export async function seedRecipeChoices(): Promise<void> {
    await withClient(async (client) => {
        await client.query(`INSERT INTO "Category" (name) VALUES ('Polievky')`);
        await client.query(`INSERT INTO "Tag" (name) VALUES ('Huby'), ('Bezmäsité')`);
        await addUnit(client, 'Hmotnosť', 'Gram', 'g', true);
        await addUnit(client, 'Ostatné', 'Štipka', 'št.', false);
    });
}

/** A Recipe to put straight into the e2e database, with the names of its Category, its Tags and its Ingredients. */
export type SeededRecipe = {
    name: string;
    description?: string;
    category: string;
    tags?: string[];
    ingredients?: string[];
    /** How many portions its Ingredients make; none when not given. */
    servings?: number;
    updatedAt: string;
};

/**
 * Adds Categories, Tags and Recipes straight to the e2e database, faster than through the UI, with `author` as each
 * Recipe's Author and Editor. Each Recipe's Ingredients are in one Section, 100 g each, in the Unit Gram it adds.
 */
export async function seedRecipes(author: string, recipes: SeededRecipe[]): Promise<void> {
    await withClient(async (client) => {
        const userId = await idOf(client, `SELECT id FROM "User" WHERE username = $1`, [author]);
        const unitId = await addUnit(client, 'Hmotnosť', 'Gram', 'g', true);
        const categories = new Map<string, string>();
        const tags = new Map<string, string>();
        const named = async (table: 'Category' | 'Tag', ids: Map<string, string>, name: string) => {
            if (!ids.has(name)) {
                ids.set(name, await idOf(client, `INSERT INTO "${table}" (name) VALUES ($1) RETURNING id`, [name]));
            }
            return ids.get(name)!;
        };
        for (const recipe of recipes) {
            const recipeId = await idOf(
                client,
                `INSERT INTO "Recipe" (name, description, servings, "categoryId", "authorId", "createdAt", "editorId", "updatedAt")
                 VALUES ($1, $2, $3, $4, $5, $6, $5, $6) RETURNING id`,
                [
                    recipe.name,
                    recipe.description ?? null,
                    recipe.servings ?? null,
                    await named('Category', categories, recipe.category),
                    userId,
                    recipe.updatedAt
                ]
            );
            for (const tag of recipe.tags ?? []) {
                await client.query(`INSERT INTO "_RecipeToTag" ("A", "B") VALUES ($1, $2)`, [recipeId, await named('Tag', tags, tag)]);
            }
            if (recipe.ingredients?.length) {
                const sectionId = await idOf(
                    client,
                    `INSERT INTO "Section" ("recipeId", position, name) VALUES ($1, 0, 'Suroviny') RETURNING id`,
                    [recipeId]
                );
                for (const [position, name] of recipe.ingredients.entries()) {
                    await client.query(
                        `INSERT INTO "Ingredient" ("sectionId", position, name, "unitId", quantity) VALUES ($1, $2, $3, $4, 100)`,
                        [sectionId, position, name, unitId]
                    );
                }
            }
        }
    });
}

/** Runs `work` while the table `table` is missing, so every query of it fails, and then puts it back. */
export async function withMissingTable(table: string, work: () => Promise<void>): Promise<void> {
    await withClient(async (client) => {
        await client.query(`ALTER TABLE "${table}" RENAME TO "${table}_renamed"`);
        try {
            await work();
        } finally {
            await client.query(`ALTER TABLE "${table}_renamed" RENAME TO "${table}"`);
        }
    });
}
