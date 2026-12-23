// The services behind Recepty and the Recipe pages: every User lists and opens Recipes, a Creator or an Admin adds them,
// and who may change or delete one is decided by its Author (canChangeRecipe).
import type { SessionUser } from '../auth/auth.types';
import { fromDbDateTime, toDbDateTime } from '../date-time.server';
import { db } from '../db.server';
import { Prisma } from '../generated/prisma/client';
import { namedItemSelect, type NamedItem } from '../named-lists/named-list.server';
import { canAddRecipe, canChangeRecipe, canDeleteRecipe } from '../permissions/permissions';
import { refusePrisma } from '../prisma-refusal.server';
import { deletePictureFiles } from './picture-files.server';
import { attachPictures, pictureIdsOf } from './pictures.server';
import { RecipeError, RecipeErrorCode } from './recipes.errors';
import { RECIPES_PAGE_SIZE, type RecipeSearch, type RecipeSort } from './recipe-search.schema';
import type { RecipeFormValues, RecipeInput, RelatedRecipeSearch } from './recipes.schema';

/** The parts of a Recipe that replaceParts writes: everything but its own fields. */
type RecipeParts = Pick<RecipeInput, 'tagIds' | 'sources' | 'sections' | 'relatedIds' | 'pictureIds'>;

/** A Recipe on Recepty: what its card shows. The short description is shown only here. */
export type RecipeCard = {
    id: string;
    name: string;
    description: string | null;
    /** The id of its first Picture, the cover, or null when it has none and the card shows a placeholder. */
    coverId: string | null;
    /** Who may change it is decided by its Author: they see the card's edit button. */
    authorId: string;
};

/** What a Bookmark's circle shows of its Recipe: its name, and its cover as on its card. */
export type RecipeCover = Pick<RecipeCard, 'id' | 'name' | 'coverId'>;

/** One page of Recepty: its Recipes and how many match in all, for the pages. */
export type RecipePage = { recipes: RecipeCard[]; total: number };

/** One line of a Section as the Recipe page shows it. */
export type IngredientDetail = {
    name: string;
    /** Exact, with a decimal dot, such as "0.5". Null when none was given. */
    quantity: string | null;
    /** The abbreviation of its Unit, such as "g". */
    unit: string;
};

/** A Section as the Recipe page shows it. Its name is null when none was given, and it then has no title. */
export type SectionDetail = { name: string | null; ingredients: IngredientDetail[]; method: string | null };

/** What the Recipe page shows of a Recipe, its own or a Related recipe's: everything but its Related recipes. */
export type RecipeContent = {
    id: string;
    name: string;
    /** How many portions its Ingredient quantities make; null when not given. */
    servings: number | null;
    /** In the order they were given. */
    sections: SectionDetail[];
    /** The ids of its Pictures, in their order. */
    pictures: string[];
    /** In the order they were given. */
    sources: string[];
    /** The usernames of the Author and the Editor, and when each added and last changed it (wall-clock, ADR-0001). */
    author: string;
    createdAt: string;
    editor: string;
    updatedAt: string;
};

/** A Recipe as its page shows it: its own content and, in their order, its Related recipes, without theirs. */
export type RecipeDetail = RecipeContent & {
    /** Who may change it is decided by its Author. */
    authorId: string;
    related: RecipeContent[];
};

/** One page of the Recipes the Related recipes autocomplete offers, and whether there is a next. */
export type RelatedRecipeOptions = { options: NamedItem[]; hasNextPage: boolean };

/** A Unit the Recipe form offers for an Ingredient, with the name of its Unit group, under which it is listed. */
export type RecipeUnit = { id: string; name: string; abbreviation: string; requiresQuantity: boolean; unitGroupName: string };

/** What Recepty can be filtered by. */
export type RecipeFilterOptions = { categories: NamedItem[]; tags: NamedItem[] };

/** What the Recipe form offers to choose from. Units are sorted by their Unit group's name, then by their own. */
export type RecipeFormOptions = RecipeFilterOptions & { units: RecipeUnit[] };

const nameOrder = { name: 'asc' } as const;

const positionOrder = { position: 'asc' } as const;

const editSelect = {
    name: true,
    description: true,
    servings: true,
    categoryId: true,
    tags: { select: { id: true }, orderBy: nameOrder },
    sources: { select: { text: true }, orderBy: positionOrder },
    sections: {
        select: {
            name: true,
            method: true,
            ingredients: { select: { name: true, unitId: true, quantity: true }, orderBy: positionOrder }
        },
        orderBy: positionOrder
    },
    pictures: { select: { id: true }, orderBy: positionOrder },
    related: { select: { relatedId: true }, orderBy: positionOrder },
    authorId: true
} as const;

const contentSelect = {
    id: true,
    name: true,
    servings: true,
    sections: {
        select: {
            name: true,
            method: true,
            ingredients: { select: { name: true, quantity: true, unit: { select: { abbreviation: true } } }, orderBy: positionOrder }
        },
        orderBy: positionOrder
    },
    pictures: { select: { id: true }, orderBy: positionOrder },
    sources: { select: { text: true }, orderBy: positionOrder },
    author: { select: { username: true } },
    createdAt: true,
    editor: { select: { username: true } },
    updatedAt: true
} as const;

/** Only one level: a Related recipe's own Related recipes are not read. */
const detailSelect = {
    ...contentSelect,
    authorId: true,
    // Each reference to a Related recipe, with that Recipe.
    related: { select: { related: { select: contentSelect } }, orderBy: positionOrder }
} as const;

/** An Ingredient's quantity as text, exact, with a decimal dot, such as "0.5"; null when it has none. */
function quantityText(quantity: Prisma.Decimal | null): string | null {
    return quantity === null ? null : quantity.toString();
}

/** A Recipe's content as the database gives it, in the shape the Recipe page shows. */
function toContent({
    sections,
    pictures,
    sources,
    author,
    editor,
    createdAt,
    updatedAt,
    ...rest
}: Prisma.RecipeGetPayload<{ select: typeof contentSelect }>): RecipeContent {
    return {
        ...rest,
        sections: sections.map((section) => ({
            ...section,
            ingredients: section.ingredients.map(({ name, quantity, unit }) => ({
                name,
                quantity: quantityText(quantity),
                unit: unit.abbreviation
            }))
        })),
        pictures: pictures.map((picture) => picture.id),
        sources: sources.map((source) => source.text),
        author: author.username,
        createdAt: fromDbDateTime(createdAt),
        editor: editor.username,
        updatedAt: fromDbDateTime(updatedAt)
    };
}

function assertCanAdd(actor: SessionUser) {
    if (!canAddRecipe(actor)) {
        throw new RecipeError(RecipeErrorCode.FORBIDDEN);
    }
}

/**
 * Locks the Recipe until the transaction ends, so a change or a delete running at the same time waits for this one,
 * and refuses it when it does not exist, for example after someone deleted it meanwhile (NOT_FOUND), or when the
 * acting User may not change or delete it (FORBIDDEN).
 */
async function lockRecipeIfAllowed(
    tx: Prisma.TransactionClient,
    id: string,
    allowed: typeof canChangeRecipe,
    actor: SessionUser
): Promise<void> {
    const [recipe] = await tx.$queryRaw<{ authorId: string }[]>`SELECT "authorId" FROM "Recipe" WHERE id = ${id}::uuid FOR UPDATE`;
    if (!recipe) {
        throw new RecipeError(RecipeErrorCode.NOT_FOUND);
    }
    if (!allowed(actor, recipe)) {
        throw new RecipeError(RecipeErrorCode.FORBIDDEN);
    }
}

/** The foreign keys from a Recipe to its Category and from an Ingredient to its Unit, as the database names them in a refusal. */
const CATEGORY_FOREIGN_KEY = 'Recipe_categoryId_fkey';
const UNIT_FOREIGN_KEY = 'Ingredient_unitId_fkey';
/** The foreign key from a Related recipe's reference to it. */
const RELATED_FOREIGN_KEY = 'RecipeRelation_relatedId_fkey';

/**
 * Turns the database's refusals of a new Recipe into the Recipe's: the Category's foreign key refusing a Category
 * deleted meanwhile (CATEGORY_NOT_FOUND), the Unit's refusing a Unit deleted after assertIngredientUnits read it
 * (UNIT_NOT_FOUND), the Related recipe's refusing a Recipe deleted meanwhile (RELATED_RECIPE_NOT_FOUND), and connecting
 * a Tag deleted meanwhile (TAG_NOT_FOUND). Any other foreign key that refuses is the
 * Author's or the Editor's: the acting User was deleted meanwhile, which is like having no session (UNAUTHENTICATED).
 */
async function refuseMissingChoices<T>(write: () => Promise<T>): Promise<T> {
    return write().catch((error: unknown) =>
        refusePrisma(error, {
            P2003: ({ meta }) => {
                const key = JSON.stringify(meta ?? {});
                if (key.includes(CATEGORY_FOREIGN_KEY)) {
                    return new RecipeError(RecipeErrorCode.CATEGORY_NOT_FOUND);
                }
                if (key.includes(RELATED_FOREIGN_KEY)) {
                    return new RecipeError(RecipeErrorCode.RELATED_RECIPE_NOT_FOUND);
                }
                return new RecipeError(key.includes(UNIT_FOREIGN_KEY) ? RecipeErrorCode.UNIT_NOT_FOUND : RecipeErrorCode.UNAUTHENTICATED);
            },
            P2025: () => new RecipeError(RecipeErrorCode.TAG_NOT_FOUND)
        })
    );
}

/**
 * Refuses the first Ingredient, in the order shown, whose Unit was deleted meanwhile (UNIT_NOT_FOUND) or requires a
 * quantity it lacks (QUANTITY_REQUIRED), saying which Ingredient it is.
 */
async function assertIngredientUnits(tx: Prisma.TransactionClient, sections: RecipeInput['sections']) {
    const unitIds = [...new Set(sections.flatMap((section) => section.ingredients.map((ingredient) => ingredient.unitId)))];
    const units = await tx.unit.findMany({ where: { id: { in: unitIds } }, select: { id: true, requiresQuantity: true } });
    const requiresQuantity = new Map(units.map((unit) => [unit.id, unit.requiresQuantity]));
    sections.forEach((section, sectionIndex) =>
        section.ingredients.forEach(({ unitId, quantity }, ingredientIndex) => {
            const position = { section: sectionIndex, ingredient: ingredientIndex };
            const required = requiresQuantity.get(unitId);
            if (required === undefined) {
                throw new RecipeError(RecipeErrorCode.UNIT_NOT_FOUND, position);
            }
            if (required && quantity === null) {
                throw new RecipeError(RecipeErrorCode.QUANTITY_REQUIRED, position);
            }
        })
    );
}

/**
 * Refuses Related recipes that name the same Recipe twice (RELATED_RECIPE_DUPLICATE) or the Recipe `id` itself
 * (RELATED_RECIPE_SELF). That each one exists is left to the foreign key. The form's schema refuses duplicates already;
 * this check gives a direct call a refusal rather than the database's key error.
 */
function assertRelated(relatedIds: RecipeInput['relatedIds'], id: string) {
    if (new Set(relatedIds).size !== relatedIds.length) {
        throw new RecipeError(RecipeErrorCode.RELATED_RECIPE_DUPLICATE);
    }
    if (relatedIds.includes(id)) {
        throw new RecipeError(RecipeErrorCode.RELATED_RECIPE_SELF);
    }
}

/** A Recipe's own fields, written to its row: everything but its parts. */
function ownFields({ name, description, servings, categoryId }: RecipeInput) {
    return { name, description, servings, categoryId };
}

/**
 * Gives the Recipe `id` exactly the Tags, Sources, Sections with their Ingredients, Related recipes and Pictures of
 * `input`, in the order given, inside the caller's transaction, which holds the Recipe's row. Refused for the reasons
 * assertRelated, assertIngredientUnits and attachPictures give. Returns the ids of the Pictures it removed, for deleting
 * their files once the transaction is committed.
 */
async function replaceParts(
    tx: Prisma.TransactionClient,
    actor: SessionUser,
    id: string,
    { tagIds, sources, sections, relatedIds, pictureIds }: RecipeParts
): Promise<string[]> {
    assertRelated(relatedIds, id);
    await assertIngredientUnits(tx, sections);
    // Sections take their Ingredients with them (Cascade).
    await tx.recipeRelation.deleteMany({ where: { recipeId: id } });
    await tx.source.deleteMany({ where: { recipeId: id } });
    await tx.section.deleteMany({ where: { recipeId: id } });
    await tx.recipe.update({
        where: { id },
        data: {
            tags: { set: tagIds.map((tagId) => ({ id: tagId })) },
            sources: { create: sources.map((text, position) => ({ text, position })) },
            sections: {
                create: sections.map(({ ingredients, ...section }, position) => ({
                    ...section,
                    position,
                    ingredients: { create: ingredients.map((ingredient, position) => ({ ...ingredient, position })) }
                }))
            },
            related: { create: relatedIds.map((relatedId, position) => ({ relatedId, position })) }
        },
        select: { id: true }
    });
    return attachPictures(tx, actor, id, pictureIds);
}

/** The column each sort uses. The name's column has the Slovak collation, so it sorts the Slovak way. */
const sortColumns: Record<RecipeSort, Prisma.Sql> = {
    name: Prisma.sql`r.name`,
    created: Prisma.sql`r."createdAt"`,
    updated: Prisma.sql`r."updatedAt"`
};

/** `text` as a LIKE pattern that matches it anywhere: its own %, _ and \\ match only themselves. */
function containsPattern(text: string): string {
    return `%${text.replace(/[\\%_]/g, '\\$&')}%`;
}

/**
 * The condition a Recipe must meet to be on Recepty: `q` in its name or short description, whatever
 * the letter case and accents (unaccent), its Category, and every one of the Tags.
 */
function searchCondition({ q, category, tags }: RecipeSearch): Prisma.Sql {
    const conditions: Prisma.Sql[] = [];
    if (q !== '') {
        const pattern = containsPattern(q);
        conditions.push(Prisma.sql`(
            unaccent(r.name) ILIKE unaccent(${pattern})
            OR unaccent(r.description) ILIKE unaccent(${pattern})
        )`);
    }
    if (category !== '') {
        conditions.push(Prisma.sql`r."categoryId" = ${category}::uuid`);
    }
    // The schema removes repeated Tags, so the count equals their number exactly when the Recipe has them all. The
    // table is Prisma's for the implicit Recipe–Tag relation: "A" is the Recipe, "B" the Tag.
    if (tags.length > 0) {
        conditions.push(Prisma.sql`(
            SELECT count(*) FROM "_RecipeToTag" rt
            WHERE rt."A" = r.id AND rt."B" IN (${Prisma.join(tags.map((id) => Prisma.sql`${id}::uuid`))})
        ) = ${tags.length}`);
    }
    return conditions.length === 0 ? Prisma.sql`TRUE` : Prisma.join(conditions, ' AND ');
}

/**
 * Every User lists and opens Recipes, so reading needs no acting User: the server functions refuse a request without a
 * session. A Creator or an Admin adds them; an Admin changes and deletes any, a Creator only those they are the Author of.
 */
export const recipesService = {
    /**
     * One page of the Recipes that match `search`, as cards, sorted as it says; ties are broken by id, in the same
     * direction, so every Recipe is on exactly one page. Past the last page there are none, but `total` still counts them.
     */
    async search(search: RecipeSearch): Promise<RecipePage> {
        const where = searchCondition(search);
        const direction = search.order === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`;
        const [recipes, [{ total }]] = await Promise.all([
            db.$queryRaw<RecipeCard[]>`
                SELECT r.id, r.name, r.description, r."authorId", (
                    SELECT p.id FROM "Picture" p WHERE p."recipeId" = r.id ORDER BY p.position LIMIT 1
                ) AS "coverId"
                FROM "Recipe" r
                WHERE ${where}
                ORDER BY ${sortColumns[search.sort]} ${direction}, r.id ${direction}
                LIMIT ${RECIPES_PAGE_SIZE} OFFSET ${(search.page - 1) * RECIPES_PAGE_SIZE}`,
            db.$queryRaw<{ total: number }[]>`SELECT count(*)::int AS total FROM "Recipe" r WHERE ${where}`
        ]);
        return { recipes, total };
    },

    /** A Recipe as its page shows it, for any User. Refused when it does not exist. */
    async get(id: string): Promise<RecipeDetail> {
        const recipe = await db.recipe.findUnique({ where: { id }, select: detailSelect });
        if (!recipe) {
            throw new RecipeError(RecipeErrorCode.NOT_FOUND);
        }
        const { authorId, related, ...content } = recipe;
        return { ...toContent(content), authorId, related: related.map((relation) => toContent(relation.related)) };
    },

    /** The names and covers of the Recipes `ids`, in no particular order, for any User. Those that do not exist are left out. */
    async covers(ids: string[]): Promise<RecipeCover[]> {
        const recipes = await db.recipe.findMany({
            where: { id: { in: ids } },
            select: { id: true, name: true, pictures: { select: { id: true }, orderBy: positionOrder, take: 1 } }
        });
        return recipes.map(({ pictures, ...recipe }) => ({ ...recipe, coverId: pictures[0]?.id ?? null }));
    },

    /**
     * One page of the Recipes the Related recipes autocomplete offers, any User's: those whose name contains `q`, whatever
     * the letter case and accents, as Recepty searches, sorted by name the Slovak way, never the Recipe being changed.
     * Only for those who add Recipes.
     */
    async relatedOptions(actor: SessionUser, { q, page, pageSize, excludeId }: RelatedRecipeSearch): Promise<RelatedRecipeOptions> {
        assertCanAdd(actor);
        const conditions = [q === '' ? Prisma.sql`TRUE` : Prisma.sql`unaccent(r.name) ILIKE unaccent(${containsPattern(q)})`];
        if (excludeId !== undefined) {
            conditions.push(Prisma.sql`r.id <> ${excludeId}::uuid`);
        }
        // One more than a page tells whether there is a next one.
        const rows = await db.$queryRaw<NamedItem[]>`
            SELECT r.id, r.name FROM "Recipe" r
            WHERE ${Prisma.join(conditions, ' AND ')}
            ORDER BY r.name, r.id
            LIMIT ${pageSize + 1} OFFSET ${page * pageSize}`;
        return { options: rows.slice(0, pageSize), hasNextPage: rows.length > pageSize };
    },

    /**
     * The name of a Recipe the Recipe form shows as a Related recipe, or null when it no longer exists. Only for those
     * who add Recipes.
     */
    async relatedName(actor: SessionUser, id: string): Promise<NamedItem | null> {
        assertCanAdd(actor);
        return db.recipe.findUnique({ where: { id }, select: namedItemSelect });
    },

    /** Every Category and Tag Recepty can be filtered by, sorted the Slovak way, for any User. */
    async filterOptions(): Promise<RecipeFilterOptions> {
        const [categories, tags] = await Promise.all([
            db.category.findMany({ select: namedItemSelect, orderBy: nameOrder }),
            db.tag.findMany({ select: namedItemSelect, orderBy: nameOrder })
        ]);
        return { categories, tags };
    },

    /** Every Category, Tag and Unit the Recipe form offers, sorted the Slovak way. Only for those who add Recipes. */
    async formOptions(actor: SessionUser): Promise<RecipeFormOptions> {
        assertCanAdd(actor);
        const [{ categories, tags }, units] = await Promise.all([
            recipesService.filterOptions(),
            db.unit.findMany({
                select: { id: true, name: true, abbreviation: true, requiresQuantity: true, unitGroup: { select: { name: true } } },
                orderBy: [{ unitGroup: nameOrder }, nameOrder]
            })
        ]);
        return {
            categories,
            tags,
            units: units.map(({ unitGroup, ...unit }) => ({ ...unit, unitGroupName: unitGroup.name }))
        };
    },

    /**
     * Adds a Recipe, whole in one transaction, with the acting User as its Author and Editor and `now` as both its
     * created and changed time. Refused for a Viewer, when its Category, one of its Tags or a Unit of one of its
     * Ingredients or one of its Related recipes was deleted meanwhile, when an Ingredient lacks the quantity its Unit
     * requires, when it names the same Related recipe twice, and when a Picture it names is not a pending upload of the
     * acting User (PICTURE_NOT_FOUND).
     */
    async create(actor: SessionUser, input: RecipeInput, now: string): Promise<{ id: string }> {
        assertCanAdd(actor);
        const fields = ownFields(input);
        const time = toDbDateTime(now);
        return refuseMissingChoices(() =>
            db.$transaction(async (tx) => {
                const recipe = await tx.recipe.create({
                    data: { ...fields, authorId: actor.id, createdAt: time, editorId: actor.id, updatedAt: time },
                    select: { id: true }
                });
                // A new Recipe has no Pictures of its own, so none is removed.
                await replaceParts(tx, actor, recipe.id, input);
                return recipe;
            })
        );
    },

    /**
     * A Recipe as the form shows it for changing it: every value as typed, empty where none was given. Refused when it
     * does not exist (NOT_FOUND) and when the acting User may not change it (FORBIDDEN).
     */
    async forEdit(actor: SessionUser, id: string): Promise<RecipeFormValues> {
        const recipe = await db.recipe.findUnique({ where: { id }, select: editSelect });
        if (!recipe) {
            throw new RecipeError(RecipeErrorCode.NOT_FOUND);
        }
        const { authorId, tags, sources, sections, pictures, related, description, servings, ...fields } = recipe;
        if (!canChangeRecipe(actor, { authorId })) {
            throw new RecipeError(RecipeErrorCode.FORBIDDEN);
        }
        return {
            ...fields,
            description: description ?? '',
            servings: servings === null ? '' : String(servings),
            tagIds: tags.map((tag) => tag.id),
            sources: sources.map((source) => source.text),
            pictureIds: pictures.map((picture) => picture.id),
            relatedIds: related.map((relation) => relation.relatedId),
            sections: sections.map((section) => ({
                name: section.name ?? '',
                method: section.method ?? '',
                ingredients: section.ingredients.map(({ name, unitId, quantity }) => ({
                    name,
                    unitId,
                    quantity: quantityText(quantity) ?? ''
                }))
            }))
        };
    },

    /**
     * Replaces the whole Recipe in one transaction, with the acting User as its Editor and `now` as its changed time; its
     * Author and added time stay. Saves running at the same time wait for each other, and the last one wins, unless it names a Picture the first one removed (PICTURE_NOT_FOUND). Refused
     * when the Recipe was deleted meanwhile (NOT_FOUND), when the acting User may not change it (FORBIDDEN), and for the
     * same reasons as a new Recipe, the Recipe's own Pictures being allowed too, and when it names itself as a Related
     * recipe (RELATED_RECIPE_SELF). The Pictures it no longer names are deleted, with their files.
     */
    async update(actor: SessionUser, id: string, input: RecipeInput, now: string): Promise<{ id: string }> {
        const fields = ownFields(input);
        const removedPictures = await refuseMissingChoices(() =>
            db.$transaction(async (tx) => {
                await lockRecipeIfAllowed(tx, id, canChangeRecipe, actor);
                await tx.recipe.update({
                    where: { id },
                    data: { ...fields, editorId: actor.id, updatedAt: toDbDateTime(now) },
                    select: { id: true }
                });
                return replaceParts(tx, actor, id, input);
            })
        );
        await deletePictureFiles(removedPictures);
        return { id };
    },

    /**
     * Deletes a Recipe with its Sections, Sources, Pictures and every reference to it or from it, and then the Pictures'
     * files. Refused when it was deleted meanwhile (NOT_FOUND) and when the acting User may not delete it (FORBIDDEN).
     */
    async remove(actor: SessionUser, id: string): Promise<void> {
        const pictureIds = await db.$transaction(async (tx) => {
            await lockRecipeIfAllowed(tx, id, canDeleteRecipe, actor);
            // Read under the Recipe's lock: no save can change its Pictures before it is deleted.
            const ids = await pictureIdsOf(tx, id);
            await tx.recipe.delete({ where: { id }, select: { id: true } });
            return ids;
        });
        await deletePictureFiles(pictureIds);
    }
};
