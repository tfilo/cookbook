import pg from 'pg';
import { e2eEnv } from '../playwright.config';

/** Empties every application table of the e2e database, so a test starts with no Users. */
export async function resetDatabase(): Promise<void> {
    const client = new pg.Client({ connectionString: e2eEnv.DATABASE_URL });
    await client.connect();
    try {
        const { rows } = await client.query<{ tablename: string }>(
            `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`
        );
        if (rows.length > 0) {
            const tableList = rows.map(({ tablename }) => `"public"."${tablename}"`).join(', ');
            await client.query(`TRUNCATE TABLE ${tableList} RESTART IDENTITY CASCADE`);
        }
    } finally {
        await client.end();
    }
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
 * Recipe's Author and Editor. Each Recipe's Ingredients are in one Section, 100 g each.
 */
export async function seedRecipes(author: string, recipes: SeededRecipe[]): Promise<void> {
    const client = new pg.Client({ connectionString: e2eEnv.DATABASE_URL });
    await client.connect();
    try {
        const id = async (sql: string, values: unknown[]) => (await client.query<{ id: string }>(sql, values)).rows[0].id;
        const userId = await id(`SELECT id FROM "User" WHERE username = $1`, [author]);
        const groupId = await id(`INSERT INTO "UnitGroup" (name) VALUES ('Hmotnosť') RETURNING id`, []);
        const unitId = await id(
            `INSERT INTO "Unit" (name, abbreviation, "unitGroupId", "requiresQuantity") VALUES ('Gram', 'g', $1, true) RETURNING id`,
            [groupId]
        );
        const categories = new Map<string, string>();
        const tags = new Map<string, string>();
        const named = async (table: 'Category' | 'Tag', ids: Map<string, string>, name: string) => {
            if (!ids.has(name)) {
                ids.set(name, await id(`INSERT INTO "${table}" (name) VALUES ($1) RETURNING id`, [name]));
            }
            return ids.get(name)!;
        };
        for (const recipe of recipes) {
            const recipeId = await id(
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
                const sectionId = await id(`INSERT INTO "Section" ("recipeId", position, name) VALUES ($1, 0, 'Suroviny') RETURNING id`, [
                    recipeId
                ]);
                for (const [position, name] of recipe.ingredients.entries()) {
                    await client.query(
                        `INSERT INTO "Ingredient" ("sectionId", position, name, "unitId", quantity) VALUES ($1, $2, $3, $4, 100)`,
                        [sectionId, position, name, unitId]
                    );
                }
            }
        }
    } finally {
        await client.end();
    }
}
