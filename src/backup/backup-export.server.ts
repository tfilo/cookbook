// The Export: the whole cookbook as a Backup, a ZIP made while it is sent. Its format is in docs/backup-format.md.
import { once } from 'node:events';
import type { PassThrough, Readable } from 'node:stream';
import { finished } from 'node:stream/promises';
import { ZipFile } from 'yazl';
import { fromDbDateTime } from '../date-time.server';
import { db } from '../db.server';
import { Prisma } from '../generated/prisma/client';
import { openPictureFile } from '../recipes/picture-files.server';
import { COOKBOOK_FILE, PICTURES_FOLDER } from './backup-zip.server';
import type { Backup, BackupRecipe } from './backup.types';

/** How long reading the whole cookbook may take: far more than it needs, and more than Prisma's default of 5 seconds. */
const SNAPSHOT_TIMEOUT_MS = 60_000;

const nameOrder = { name: 'asc' } as const;
const positionOrder = { position: 'asc' } as const;

const recipeSelect = {
    id: true,
    name: true,
    description: true,
    servings: true,
    category: { select: { name: true } },
    tags: { select: { name: true }, orderBy: nameOrder },
    sources: { select: { text: true }, orderBy: positionOrder },
    sections: {
        select: {
            name: true,
            ingredients: { select: { name: true, unit: { select: { name: true } }, quantity: true }, orderBy: positionOrder },
            method: true
        },
        orderBy: positionOrder
    },
    pictures: { select: { id: true }, orderBy: positionOrder },
    related: { select: { relatedId: true }, orderBy: positionOrder },
    author: { select: { email: true } },
    createdAt: true,
    editor: { select: { email: true } },
    updatedAt: true
} as const satisfies Prisma.RecipeSelect;

/** A Recipe as the Backup holds it, still without Pictures, and the ids of those it has, in their order. */
type RecipeToExport = { recipe: BackupRecipe; pictureIds: string[] };

function toExport(row: Prisma.RecipeGetPayload<{ select: typeof recipeSelect }>): RecipeToExport {
    return {
        recipe: {
            id: row.id,
            name: row.name,
            description: row.description,
            servings: row.servings,
            category: row.category.name,
            tags: row.tags.map((tag) => tag.name),
            sources: row.sources.map((source) => source.text),
            sections: row.sections.map((section) => ({
                name: section.name,
                ingredients: section.ingredients.map(({ name, unit, quantity }) => ({
                    name,
                    unit: unit.name,
                    quantity: quantity === null ? null : quantity.toString()
                })),
                method: section.method
            })),
            pictures: [],
            relatedRecipes: row.related.map((relation) => relation.relatedId),
            author: row.author.email,
            createdAt: fromDbDateTime(row.createdAt),
            editor: row.editor.email,
            updatedAt: fromDbDateTime(row.updatedAt)
        },
        pictureIds: row.pictures.map((picture) => picture.id)
    };
}

type Cookbook = Omit<Backup, 'format' | 'version' | 'recipes'> & { recipes: RecipeToExport[] };

/** The whole cookbook as it is at one moment: every query sees the same snapshot, whatever is saved meanwhile. */
async function readCookbook(): Promise<Cookbook> {
    return db.$transaction(
        async (tx) => {
            const categories = await tx.category.findMany({ select: { name: true }, orderBy: nameOrder });
            const tags = await tx.tag.findMany({ select: { name: true }, orderBy: nameOrder });
            const unitGroups = await tx.unitGroup.findMany({
                select: { name: true, units: { select: { name: true, abbreviation: true, requiresQuantity: true }, orderBy: nameOrder } },
                orderBy: nameOrder
            });
            const recipes = await tx.recipe.findMany({ select: recipeSelect, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
            return {
                categories: categories.map((category) => category.name),
                tags: tags.map((tag) => tag.name),
                unitGroups,
                recipes: recipes.map(toExport)
            };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: SNAPSHOT_TIMEOUT_MS }
    );
}

/**
 * Adds a file to the ZIP and waits until it is read, at the pace the ZIP is downloaded. It is added as a stream because
 * yazl keeps everything it was given until the ZIP ends: with buffers, that would be every Picture. `closed` aborts
 * when the ZIP's stream closes early, after which nothing reads the file any more.
 */
async function addFile(zip: ZipFile, path: string, file: Readable, closed: AbortSignal): Promise<void> {
    try {
        zip.addReadStream(file, path, { compress: false });
        await finished(file, { signal: closed });
    } finally {
        file.destroy();
    }
}

/** Writes the Backup into `zip`: the picture files one by one, then cookbook.json, which names only those written. */
async function writeBackup(zip: ZipFile, { recipes, ...lists }: Cookbook, closed: AbortSignal): Promise<void> {
    for (const { recipe, pictureIds } of recipes) {
        for (const pictureId of pictureIds) {
            closed.throwIfAborted();
            const file = await openPictureFile(pictureId, 'large');
            if (!file) {
                console.error(`The Export left out the Picture ${pictureId} of the Recipe ${recipe.id}: its file is missing`);
                continue;
            }
            const path = `${PICTURES_FOLDER}${pictureId}.webp`;
            await addFile(zip, path, file, closed);
            recipe.pictures.push(path);
        }
    }
    const backup: Backup = { format: 'cookbook-backup', version: 1, ...lists, recipes: recipes.map(({ recipe }) => recipe) };
    zip.addBuffer(Buffer.from(JSON.stringify(backup)), COOKBOOK_FILE);
    zip.end();
}

/**
 * The whole cookbook as a ZIP stream. The database is read before this returns; the picture files are read one at a
 * time, only as fast as the stream is. A Picture whose file is missing is left out and logged. Any other failure is
 * logged and destroys the stream, so an incomplete ZIP never ends like a complete one.
 */
export async function exportCookbook(): Promise<Readable> {
    const cookbook = await readCookbook();
    const zip = new ZipFile();
    // yazl declares only the interface; its documentation says PassThrough.
    const output = zip.outputStream as PassThrough;
    const closed = new AbortController();
    void once(output, 'close').then(
        () => closed.abort(),
        () => closed.abort()
    );
    writeBackup(zip, cookbook, closed.signal).catch((error: unknown) => {
        // Closed already: the browser gave the download up, so nothing failed.
        if (!closed.signal.aborted) {
            console.error('The Export failed while the Backup was being sent', error);
            output.destroy(error instanceof Error ? error : new Error(String(error)));
        }
    });
    return output;
}
