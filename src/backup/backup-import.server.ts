// The Import: adds everything in a Backup to the cookbook, or nothing at all. What it does with each part of the file is
// described in docs/backup-format.md, "What the Import does".
import type { SessionUser } from '../auth/auth.types';
import { toDbDateTime } from '../date-time.server';
import { db } from '../db.server';
import { Prisma } from '../generated/prisma/client';
import { i18n } from '../i18n';
import { deletePictureFiles, makePictureFiles, stagePictureFiles, storeStagedPictureFiles } from '../recipes/picture-files.server';
import { MAX_PICTURE_BYTES } from '../recipes/pictures.schema';
import { isRecipeError, RecipeErrorCode, recipeErrorKey } from '../recipes/recipes.errors';
import { checkReferences, checkShape, caseInsensitiveKey, placeOf } from './backup-check.server';
import { BackupZip, COOKBOOK_FILE, UnreadableZipError, type UnreadableReason } from './backup-zip.server';
import { BackupError, BackupErrorCode } from './backup.errors';
import type { Backup, BackupProblem, ImportSummary } from './backup.types';

/** The largest cookbook.json, in bytes. */
const MAX_COOKBOOK_BYTES = 50 * 1024 * 1024;

/** How long writing the whole Backup to the database may take, and waiting for a connection to do it. */
const WRITE_TIMEOUT_MS = 10 * 60_000;
const WRITE_MAX_WAIT_MS = 30_000;

/** How often names are matched again when others delete them at the same moment. */
const MATCH_ATTEMPTS = 5;

function invalid(problems: BackupProblem[]): BackupError {
    return new BackupError(BackupErrorCode.INVALID_FILE, problems);
}

function unreadableProblem(place: string, reason: UnreadableReason): BackupProblem {
    return { place, message: i18n.t(`backup.problems.unreadable.${reason}`) };
}

/** Runs `read`, turning a file of the ZIP that cannot be read into a refusal that names `place`. */
async function refuseUnreadable<T>(place: string, read: () => Promise<T>): Promise<T> {
    try {
        return await read();
    } catch (error) {
        if (error instanceof UnreadableZipError) {
            throw invalid([unreadableProblem(place, error.reason)]);
        }
        throw error;
    }
}

/** The checked content of cookbook.json. Refused with every problem in it, or in how it fits the files in the ZIP. */
async function readBackup(zip: BackupZip): Promise<Backup> {
    if (!zip.has(COOKBOOK_FILE)) {
        throw invalid([{ place: '', message: i18n.t('backup.problems.noCookbook') }]);
    }
    const bytes = await refuseUnreadable(COOKBOOK_FILE, () => zip.read(COOKBOOK_FILE, MAX_COOKBOOK_BYTES));
    let cookbook: unknown;
    try {
        cookbook = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch {
        throw invalid([{ place: COOKBOOK_FILE, message: i18n.t('backup.problems.notJson') }]);
    }
    const checked = checkShape(cookbook);
    const problems = 'problems' in checked ? checked.problems : checkReferences(checked.backup, zip);
    if ('problems' in checked || problems.length > 0) {
        throw invalid(problems);
    }
    return checked.backup;
}

/** `count` new ids for rows, in ascending order, from the function that makes every other id. */
async function newIds(count: number): Promise<string[]> {
    const rows = await db.$queryRaw<{ id: string }[]>`SELECT uuidv7() AS id FROM generate_series(1, ${count}::int)`;
    return rows.map(({ id }) => id);
}

/** A Picture of the Backup under its new id, and the Recipe it belongs to, by its position in the file. */
type NewPicture = { id: string; recipeIndex: number; position: number };

/**
 * Makes the files of every Picture in the folder `dir`, one Picture at a time: decoding one may take a lot of memory
 * (ADR 0003). Refused with every picture that cannot be used.
 */
async function stagePictures(backup: Backup, zip: BackupZip, dir: string): Promise<NewPicture[]> {
    const paths = backup.recipes.flatMap((recipe, recipeIndex) =>
        recipe.pictures.map((path, position) => ({ path, recipeIndex, position }))
    );
    const ids = await newIds(paths.length);
    const problems: BackupProblem[] = [];
    for (const [index, { path, recipeIndex, position }] of paths.entries()) {
        const place = placeOf(backup, ['recipes', recipeIndex, 'pictures', position]);
        try {
            const files = await makePictureFiles(new Blob([new Uint8Array(await zip.read(path, MAX_PICTURE_BYTES))]));
            await stagePictureFiles(dir, ids[index], files);
        } catch (error) {
            if (error instanceof UnreadableZipError) {
                problems.push(
                    error.reason === 'TOO_LARGE'
                        ? { place, message: i18n.t(recipeErrorKey(RecipeErrorCode.PICTURE_TOO_LARGE)) }
                        : unreadableProblem(place, error.reason)
                );
                if (error.reason === 'BACKUP_TOO_LARGE') {
                    // Nothing more may be unpacked, so the rest cannot be checked.
                    break;
                }
            } else if (isRecipeError(error)) {
                problems.push({ place, message: i18n.t(recipeErrorKey(error.code)) });
            } else {
                throw error;
            }
        }
    }
    if (problems.length > 0) {
        throw invalid(problems);
    }
    return paths.map(({ recipeIndex, position }, index) => ({ id: ids[index], recipeIndex, position }));
}

/** A table whose rows are matched by a name or an email, and the citext column that holds it. */
type MatchedTable = { table: Prisma.Sql; column: Prisma.Sql };

const matched = {
    user: { table: Prisma.sql`"User"`, column: Prisma.sql`email` },
    category: { table: Prisma.sql`"Category"`, column: Prisma.sql`name` },
    tag: { table: Prisma.sql`"Tag"`, column: Prisma.sql`name` },
    unitGroup: { table: Prisma.sql`"UnitGroup"`, column: Prisma.sql`name` },
    unit: { table: Prisma.sql`"Unit"`, column: Prisma.sql`name` }
};

/**
 * The ids of the rows whose name is one of `names`, whatever its letter case, by caseInsensitiveKey. The rows stay locked until the
 * transaction ends, so nobody can delete or rename one before the new Recipes refer to it.
 */
async function matchRows(tx: Prisma.TransactionClient, { table, column }: MatchedTable, names: string[]) {
    const rows = await tx.$queryRaw<{ name: string; id: string }[]>`
        SELECT wanted.name, existing.id
        FROM unnest(${names}::text[]) AS wanted(name)
        JOIN ${table} existing ON existing.${column} = wanted.name::citext
        ORDER BY existing.id
        FOR KEY SHARE OF existing`;
    return new Map(rows.map((row) => [caseInsensitiveKey(row.name), row.id]));
}

/**
 * Like matchRows, but `create` first adds the names that match nothing. It must skip a name someone else has just added.
 */
async function matchOrCreate(
    tx: Prisma.TransactionClient,
    source: MatchedTable,
    names: string[],
    create: (missing: string[]) => Promise<unknown>
): Promise<Map<string, string>> {
    for (let attempt = 0; attempt < MATCH_ATTEMPTS; attempt++) {
        const ids = await matchRows(tx, source, names);
        const missing = names.filter((name) => !ids.has(caseInsensitiveKey(name)));
        if (missing.length === 0) {
            return ids;
        }
        await create(missing);
    }
    throw new Error('The Import could not match the names in the Backup: they keep changing');
}

/** The Categories, Tags and Units the Recipes of a Backup refer to: their ids by caseInsensitiveKey. */
type Lists = { categories: Map<string, string>; tags: Map<string, string>; units: Map<string, string> };

/** Matches every Category, Tag, Unit group and Unit of the Backup by name and adds those missing. Matches stay as they are. */
async function importLists(tx: Prisma.TransactionClient, { categories, tags, unitGroups }: Backup): Promise<Lists> {
    const named = (names: string[]) => ({ data: names.map((name) => ({ name })), skipDuplicates: true });
    const categoryIds = await matchOrCreate(tx, matched.category, categories, (missing) => tx.category.createMany(named(missing)));
    const tagIds = await matchOrCreate(tx, matched.tag, tags, (missing) => tx.tag.createMany(named(missing)));
    const groupNames = unitGroups.map((group) => group.name);
    const groupIds = await matchOrCreate(tx, matched.unitGroup, groupNames, (missing) => tx.unitGroup.createMany(named(missing)));
    const units = new Map(
        unitGroups.flatMap((group) =>
            group.units.map((unit) => [unit.name, { ...unit, unitGroupId: groupIds.get(caseInsensitiveKey(group.name))! }] as const)
        )
    );
    const unitIds = await matchOrCreate(tx, matched.unit, [...units.keys()], (missing) =>
        tx.unit.createMany({ data: missing.map((name) => units.get(name)!), skipDuplicates: true })
    );
    return { categories: categoryIds, tags: tagIds, units: unitIds };
}

/**
 * The Users the Backup names as Authors and Editors: their ids by the caseInsensitiveKey of their email, and the emails nobody here
 * has, for which the Admin steps in. Refused when that Admin was deleted meanwhile.
 */
async function matchUsers(tx: Prisma.TransactionClient, actor: SessionUser, { recipes }: Backup) {
    // Each email once, spelled as the file first spells it.
    const emails = new Map<string, string>();
    for (const email of recipes.flatMap((recipe) => [recipe.author, recipe.editor])) {
        if (!emails.has(caseInsensitiveKey(email))) {
            emails.set(caseInsensitiveKey(email), email);
        }
    }
    const users = await matchRows(tx, matched.user, [...emails.values()]);
    const admin = await tx.$queryRaw<unknown[]>`SELECT id FROM "User" WHERE id = ${actor.id}::uuid FOR KEY SHARE`;
    if (admin.length === 0) {
        throw new BackupError(BackupErrorCode.UNAUTHENTICATED);
    }
    const unmatchedEmails = [...emails].filter(([key]) => !users.has(key)).map(([, email]) => email);
    return { idOf: (email: string) => users.get(caseInsensitiveKey(email)) ?? actor.id, unmatchedEmails };
}

/** Adds every Recipe with all its parts, one table after another: far fewer queries than one Recipe after another. */
async function importRecipes(
    tx: Prisma.TransactionClient,
    { recipes }: Backup,
    { recipeIds, sectionIds, pictures }: { recipeIds: string[]; sectionIds: string[]; pictures: NewPicture[] },
    lists: Lists,
    userIdOf: (email: string) => string,
    { uploaderId, now }: { uploaderId: string; now: string }
): Promise<void> {
    await tx.recipe.createMany({
        data: recipes.map((recipe, index) => ({
            id: recipeIds[index],
            name: recipe.name,
            description: recipe.description,
            servings: recipe.servings,
            categoryId: lists.categories.get(caseInsensitiveKey(recipe.category))!,
            authorId: userIdOf(recipe.author),
            createdAt: toDbDateTime(recipe.createdAt),
            editorId: userIdOf(recipe.editor),
            updatedAt: toDbDateTime(recipe.updatedAt)
        }))
    });

    const recipeTags = recipes.flatMap((recipe, index) =>
        recipe.tags.map((tag) => ({ recipeId: recipeIds[index], tagId: lists.tags.get(caseInsensitiveKey(tag))! }))
    );
    // Prisma's table for the implicit Recipe–Tag relation: "A" is the Recipe, "B" the Tag.
    await tx.$executeRaw`
        INSERT INTO "_RecipeToTag" ("A", "B")
        SELECT * FROM unnest(${recipeTags.map(({ recipeId }) => recipeId)}::uuid[], ${recipeTags.map(({ tagId }) => tagId)}::uuid[])`;

    await tx.source.createMany({
        data: recipes.flatMap((recipe, index) => recipe.sources.map((text, position) => ({ recipeId: recipeIds[index], position, text })))
    });

    const sections = recipes
        .flatMap((recipe, index) => recipe.sections.map((section, position) => ({ ...section, recipeId: recipeIds[index], position })))
        .map((section, index) => ({ ...section, id: sectionIds[index] }));
    await tx.section.createMany({
        data: sections.map(({ id, recipeId, position, name, method }) => ({ id, recipeId, position, name, method }))
    });
    await tx.ingredient.createMany({
        data: sections.flatMap((section) =>
            section.ingredients.map(({ name, unit, quantity }, position) => ({
                sectionId: section.id,
                position,
                name,
                unitId: lists.units.get(caseInsensitiveKey(unit))!,
                quantity
            }))
        )
    });

    await tx.picture.createMany({
        data: pictures.map(({ id, recipeIndex, position }) => ({
            id,
            recipeId: recipeIds[recipeIndex],
            position,
            uploaderId,
            createdAt: toDbDateTime(now)
        }))
    });

    // Every Recipe exists by now, so one may refer to a later one, and two to each other.
    const newIdOf = new Map(recipes.map((recipe, index) => [recipe.id, recipeIds[index]]));
    await tx.recipeRelation.createMany({
        data: recipes.flatMap((recipe, index) =>
            recipe.relatedRecipes.map((relatedId, position) => ({
                recipeId: recipeIds[index],
                relatedId: newIdOf.get(relatedId)!,
                position
            }))
        )
    });
}

/**
 * Whether the Pictures may be in the database after their transaction failed: a connection lost at the end of a commit
 * does not say how it ended. When the database cannot tell either, their files are kept, since a lost picture is worse
 * than a file nothing refers to.
 */
async function mayBeCommitted(pictureIds: string[]): Promise<boolean> {
    if (pictureIds.length === 0) {
        return false;
    }
    try {
        // One transaction added them all, so the first stands for the rest.
        return (await db.picture.count({ where: { id: pictureIds[0] } })) > 0;
    } catch (error) {
        console.error(`Could not check whether the Import was saved. Its picture files are kept: ${pictureIds.join(', ')}`, error);
        return true;
    }
}

export type ImportOptions = {
    /** The most bytes that may be unpacked from the ZIP. */
    maxBytes: number;
    /** An empty folder on the disk of UPLOAD_DIR for unfinished picture files. The caller deletes it. */
    workDir: string;
    /** The wall-clock time of the Import. */
    now: string;
};

/**
 * Adds everything in the Backup ZIP at `path` to the cookbook, for the Admin `actor`, whose Role the caller has checked.
 * Refused with everything that is wrong with the file (INVALID_FILE). The database is written in one transaction, which
 * starts only when the file is checked and the Pictures are made; after any failure, nothing is left in it or among the
 * stored picture files.
 */
export async function importBackup(actor: SessionUser, path: string, { maxBytes, workDir, now }: ImportOptions): Promise<ImportSummary> {
    const zip = await refuseUnreadable('', () => BackupZip.open(path, maxBytes));
    let backup: Backup;
    let pictures: NewPicture[];
    try {
        backup = await readBackup(zip);
        pictures = await stagePictures(backup, zip, workDir);
    } finally {
        await zip.close();
    }

    const recipeIds = await newIds(backup.recipes.length);
    const sectionIds = await newIds(backup.recipes.reduce((count, recipe) => count + recipe.sections.length, 0));
    const pictureIds = pictures.map(({ id }) => id);
    try {
        const unmatchedEmails = await db.$transaction(
            async (tx) => {
                const users = await matchUsers(tx, actor, backup);
                const lists = await importLists(tx, backup);
                await importRecipes(tx, backup, { recipeIds, sectionIds, pictures }, lists, users.idOf, { uploaderId: actor.id, now });
                // Last before the commit, so no committed Picture lacks its files.
                await storeStagedPictureFiles(workDir, pictureIds);
                return users.unmatchedEmails;
            },
            { timeout: WRITE_TIMEOUT_MS, maxWait: WRITE_MAX_WAIT_MS }
        );
        return { recipes: recipeIds.length, pictures: pictureIds.length, unmatchedEmails };
    } catch (error) {
        if (!(await mayBeCommitted(pictureIds))) {
            await deletePictureFiles(pictureIds);
        }
        throw error;
    }
}
