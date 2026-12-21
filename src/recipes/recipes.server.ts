// The services behind Recepty and the Recipe pages: every User lists and opens Recipes, a Creator or an Admin adds them.
import type { SessionUser } from '../auth/auth.types';
import { fromDbDateTime, toDbDateTime } from '../date-time.server';
import { db } from '../db.server';
import { Prisma } from '../generated/prisma/client';
import type { NamedItem } from '../named-lists/named-list.server';
import { canAddRecipe } from '../permissions/permissions';
import { RecipeError, RecipeErrorCode } from './recipes.errors';
import type { RecipeInput } from './recipes.schema';

/** A Recipe on Recepty: what its card shows. The short description, Category and Tags are shown only here. */
export type RecipeCard = {
    id: string;
    name: string;
    description: string | null;
    category: string;
    /** The names of its Tags, sorted the Slovak way. */
    tags: string[];
};

/** A Recipe as its page shows it. */
export type RecipeDetail = {
    id: string;
    name: string;
    method: string | null;
    /** In the order they were given. */
    sources: string[];
    /** Who may change it is decided by its Author. */
    authorId: string;
    /** The usernames of the Author and the Editor, and when each added and last changed it (wall-clock, ADR-0001). */
    author: string;
    createdAt: string;
    editor: string;
    updatedAt: string;
};

/** What the Recipe form offers to choose from. */
export type RecipeFormOptions = { categories: NamedItem[]; tags: NamedItem[] };

const nameOrder = { name: 'asc' } as const;
const namedItemSelect = { id: true, name: true } as const;

const cardSelect = {
    id: true,
    name: true,
    description: true,
    category: { select: { name: true } },
    tags: { select: { name: true }, orderBy: nameOrder }
} as const;

const detailSelect = {
    id: true,
    name: true,
    method: true,
    sources: { select: { text: true }, orderBy: { position: 'asc' } },
    authorId: true,
    author: { select: { username: true } },
    createdAt: true,
    editor: { select: { username: true } },
    updatedAt: true
} as const;

function assertCanAdd(actor: SessionUser) {
    if (!canAddRecipe(actor)) {
        throw new RecipeError(RecipeErrorCode.FORBIDDEN);
    }
}

/** The foreign key from a Recipe to its Category, as the database names it in a refusal. */
const CATEGORY_FOREIGN_KEY = 'Recipe_categoryId_fkey';

/**
 * Turns the database's refusals of a new Recipe into the Recipe's: the Category's foreign key refusing a Category
 * deleted meanwhile (CATEGORY_NOT_FOUND), and connecting a Tag deleted meanwhile (TAG_NOT_FOUND). Any other foreign key
 * that refuses is the Author's or the Editor's: the acting User was deleted meanwhile, which is like having no session
 * (FORBIDDEN).
 */
async function refuseMissingChoices<T>(write: () => Promise<T>): Promise<T> {
    try {
        return await write();
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
            if (error.code === 'P2003') {
                const categoryGone = JSON.stringify(error.meta ?? {}).includes(CATEGORY_FOREIGN_KEY);
                throw new RecipeError(categoryGone ? RecipeErrorCode.CATEGORY_NOT_FOUND : RecipeErrorCode.FORBIDDEN);
            }
            if (error.code === 'P2025') {
                throw new RecipeError(RecipeErrorCode.TAG_NOT_FOUND);
            }
        }
        throw error;
    }
}

/**
 * Every User lists and opens Recipes, so reading needs no acting User: the server functions refuse a request without a
 * session. A Creator or an Admin adds them.
 */
export const recipesService = {
    /** Every Recipe as a card, the last changed first; ties are broken by id so the order is stable. */
    async list(): Promise<RecipeCard[]> {
        const recipes = await db.recipe.findMany({ select: cardSelect, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }] });
        return recipes.map(({ category, tags, ...recipe }) => ({
            ...recipe,
            category: category.name,
            tags: tags.map((tag) => tag.name)
        }));
    },

    /** A Recipe as its page shows it, for any User. Refused when it does not exist. */
    async get(id: string): Promise<RecipeDetail> {
        const recipe = await db.recipe.findUnique({ where: { id }, select: detailSelect });
        if (!recipe) {
            throw new RecipeError(RecipeErrorCode.NOT_FOUND);
        }
        const { sources, author, editor, createdAt, updatedAt, ...rest } = recipe;
        return {
            ...rest,
            sources: sources.map((source) => source.text),
            author: author.username,
            createdAt: fromDbDateTime(createdAt),
            editor: editor.username,
            updatedAt: fromDbDateTime(updatedAt)
        };
    },

    /** Every Category and Tag the Recipe form offers, sorted the Slovak way. Only for those who add Recipes. */
    async formOptions(actor: SessionUser): Promise<RecipeFormOptions> {
        assertCanAdd(actor);
        const [categories, tags] = await Promise.all([
            db.category.findMany({ select: namedItemSelect, orderBy: nameOrder }),
            db.tag.findMany({ select: namedItemSelect, orderBy: nameOrder })
        ]);
        return { categories, tags };
    },

    /**
     * Adds a Recipe, with the acting User as its Author and Editor and `now` as both its created and changed time.
     * Refused for a Viewer, and when its Category or one of its Tags was deleted meanwhile.
     */
    async create(actor: SessionUser, { tagIds, sources, ...fields }: RecipeInput, now: string): Promise<{ id: string }> {
        assertCanAdd(actor);
        const time = toDbDateTime(now);
        return refuseMissingChoices(() =>
            db.recipe.create({
                data: {
                    ...fields,
                    tags: { connect: tagIds.map((id) => ({ id })) },
                    sources: { create: sources.map((text, position) => ({ text, position })) },
                    authorId: actor.id,
                    createdAt: time,
                    editorId: actor.id,
                    updatedAt: time
                },
                select: { id: true }
            })
        );
    }
};
