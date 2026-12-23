// Checks a Backup against docs/backup-format.md and says, in words for the Admin who fixes the file, everything that is
// wrong with it: first the shape of cookbook.json, and once that is right, what refers to what.
import { z } from 'zod';
import { emailSchema } from '../auth/auth.schema';
import { isWallClockDateTime } from '../calendar-date';
import { i18n } from '../i18n';
import { nameSchema } from '../named-lists/named-list.schema';
import { PICTURES_MAX } from '../recipes/pictures.schema';
import {
    DESCRIPTION_MAX_LENGTH,
    INGREDIENT_NAME_MAX_LENGTH,
    INGREDIENTS_MAX,
    isQuantity,
    methodSchema,
    optionalText,
    RECIPE_NAME_MAX_LENGTH,
    RELATED_RECIPES_MAX,
    requiredText,
    SECTION_NAME_MAX_LENGTH,
    SECTIONS_MAX,
    SERVINGS_MAX,
    SERVINGS_MIN,
    SOURCE_MAX_LENGTH,
    SOURCES_MAX
} from '../recipes/recipes.schema';
import { abbreviationSchema } from '../units/units.schema';
import { translated } from '../validation';
import { COOKBOOK_FILE, PICTURES_FOLDER, type BackupZip } from './backup-zip.server';
import type { Backup, BackupProblem } from './backup.types';

type Path = readonly PropertyKey[];

/** One file name directly in `pictures/`. */
const PICTURE_PATH = new RegExp(`^${PICTURES_FOLDER}[a-zA-Z0-9._-]+$`);

/** Text that then passes `schema`. PostgreSQL cannot store the NUL character. */
const text = <T>(schema: z.ZodType<T, string>) =>
    z
        .string()
        .refine((value) => !value.includes('\0'), { error: translated('backup.problems.nul') })
        .pipe(schema);

/**
 * A list of at most `max` items, `tooMany` being the message past that. Zod's own `max` does not look at the items of a
 * list that is too long; here its problem is reported together with theirs.
 */
const listOf = <T extends z.ZodType>(item: T, max: number, tooMany: string) =>
    z.array(item).refine((items) => items.length <= max, {
        error: translated(tooMany, { max }),
        when: ({ value }) => Array.isArray(value)
    });

const name = text(nameSchema);
const email = text(emailSchema);
const dateTime = z.string().refine(isWallClockDateTime, { error: translated('backup.problems.dateTime') });
/** A UUID of any version, the same in any letter case. */
const id = z
    .string()
    .pipe(z.guid({ error: translated('backup.problems.uuid') }))
    .transform((value) => value.toLowerCase());

const backupSchema = z.strictObject({
    format: z.literal('cookbook-backup', { error: translated('backup.problems.format') }),
    version: z.literal(1, { error: translated('backup.problems.version') }),
    categories: z.array(name),
    tags: z.array(name),
    unitGroups: z.array(
        z.strictObject({
            name,
            units: z.array(z.strictObject({ name, abbreviation: text(abbreviationSchema), requiresQuantity: z.boolean() }))
        })
    ),
    recipes: z.array(
        z.strictObject({
            id,
            name: text(requiredText(RECIPE_NAME_MAX_LENGTH, 'validation.name.tooLong')),
            description: text(optionalText(DESCRIPTION_MAX_LENGTH, 'validation.description.tooLong')).nullable(),
            servings: z
                .number()
                .refine((value) => Number.isInteger(value) && value >= SERVINGS_MIN && value <= SERVINGS_MAX, {
                    error: translated('validation.servings.invalid', { min: SERVINGS_MIN, max: SERVINGS_MAX })
                })
                .nullable(),
            category: name,
            tags: z.array(name),
            sources: listOf(text(requiredText(SOURCE_MAX_LENGTH, 'validation.source.tooLong')), SOURCES_MAX, 'validation.sources.tooMany'),
            sections: listOf(
                z
                    .strictObject({
                        name: text(optionalText(SECTION_NAME_MAX_LENGTH, 'validation.name.tooLong')).nullable(),
                        ingredients: listOf(
                            z.strictObject({
                                name: text(requiredText(INGREDIENT_NAME_MAX_LENGTH, 'validation.name.tooLong')),
                                unit: name,
                                quantity: z
                                    .string()
                                    .refine(isQuantity, { error: translated('backup.problems.quantity') })
                                    .nullable()
                            }),
                            INGREDIENTS_MAX,
                            'validation.ingredients.tooMany'
                        ),
                        method: text(methodSchema).nullable()
                    })
                    .refine((section) => section.ingredients.length > 0 || section.method !== null, {
                        error: translated('backup.problems.emptySection'),
                        // Along with any other problem of the Section, unless its Ingredients or its Method are missing or no such thing.
                        when: ({ value }) => Array.isArray(valueAt(value, 'ingredients')) && valueAt(value, 'method') !== undefined
                    }),
                SECTIONS_MAX,
                'validation.sections.tooMany'
            ),
            pictures: listOf(
                z.string().regex(PICTURE_PATH, { error: translated('backup.problems.picturePath') }),
                PICTURES_MAX,
                'validation.pictures.tooMany'
            ),
            relatedRecipes: listOf(id, RELATED_RECIPES_MAX, 'validation.relatedRecipes.tooMany'),
            author: email,
            createdAt: dateTime,
            editor: email,
            updatedAt: dateTime
        })
    )
}) satisfies z.ZodType<Backup, unknown>;

/** The longest part of a name or value shown in a place. */
const SHOWN_LENGTH = 100;

/** What `value` holds under `key`, or undefined when it holds nothing there. */
function valueAt(value: unknown, key: PropertyKey): unknown {
    return typeof value === 'object' && value !== null && Object.hasOwn(value, key)
        ? (value as Record<PropertyKey, unknown>)[key]
        : undefined;
}

/** What tells an item of a list from the others: its name, or itself when it is text. Empty when it has neither. */
function shownItem(item: unknown): string {
    const shown = typeof item === 'string' ? item : valueAt(item, 'name');
    return typeof shown === 'string' ? shown.trim().slice(0, SHOWN_LENGTH) : '';
}

/**
 * Where `path` leads in `cookbook`, in words: items of lists by their number from 1 and their name, and fields as they
 * are called in the file, such as "Recept 3 (Guláš) › Sekcia 1 › method".
 */
export function placeOf(cookbook: unknown, path: Path): string {
    const parts: string[] = [];
    let value = cookbook;
    for (let index = 0; index < path.length; index++) {
        value = valueAt(value, path[index]);
        const position = path[index + 1];
        if (typeof position !== 'number') {
            parts.push(String(path[index]).slice(0, SHOWN_LENGTH));
            continue;
        }
        value = valueAt(value, position);
        index++;
        const label = i18n.t(`backup.places.${String(path[index - 1])}`, { number: position + 1 });
        const shown = shownItem(value);
        parts.push(shown === '' ? label : `${label} (${shown})`);
    }
    return parts.join(' › ') || COOKBOOK_FILE;
}

/** The problems one of Zod's issues stands for: one, or one for each unknown field. */
function problemsOf(cookbook: unknown, issue: z.core.$ZodIssue): BackupProblem[] {
    if (issue.code === 'unrecognized_keys') {
        return issue.keys.map((key) => ({
            place: placeOf(cookbook, [...issue.path, key]),
            message: i18n.t('backup.problems.unknownField')
        }));
    }
    const place = placeOf(cookbook, issue.path);
    if (issue.path.length > 0 && issue.path.reduce(valueAt, cookbook) === undefined) {
        return [{ place, message: i18n.t('backup.problems.missingField') }];
    }
    if (issue.code === 'invalid_type') {
        return [{ place, message: i18n.t(`backup.problems.expected.${issue.expected}`) }];
    }
    return [{ place, message: issue.message }];
}

/** `cookbook`, the parsed cookbook.json, as a Backup with the spaces around its names removed, or everything wrong with its shape. */
export function checkShape(cookbook: unknown): { backup: Backup } | { problems: BackupProblem[] } {
    const result = backupSchema.safeParse(cookbook);
    return result.success ? { backup: result.data } : { problems: result.error.issues.flatMap((issue) => problemsOf(cookbook, issue)) };
}

/** What names of Categories, Tags, Unit groups and Units, and emails, are compared by: letter case does not matter. */
export function caseInsensitiveKey(value: string): string {
    return value.toLowerCase();
}

/**
 * Everything wrong with what `backup` refers to: names, Recipes and pictures that are not in the file or are there
 * twice, and pictures no Recipe names.
 */
export function checkReferences(backup: Backup, zip: Pick<BackupZip, 'has' | 'pictures' | 'repeated'>): BackupProblem[] {
    const problems: BackupProblem[] = [];
    const report = (path: Path, problem: string) =>
        problems.push({ place: placeOf(backup, path), message: i18n.t(`backup.problems.${problem}`) });
    /** Adds `value` to `known`, or reports it when it is there already. */
    const addOnce = (known: Set<string>, value: string, path: Path, problem = 'duplicate') => {
        if (known.has(value)) {
            report(path, problem);
        }
        known.add(value);
    };

    const categories = new Set<string>();
    backup.categories.forEach((category, index) => addOnce(categories, caseInsensitiveKey(category), ['categories', index]));
    const tags = new Set<string>();
    backup.tags.forEach((tag, index) => addOnce(tags, caseInsensitiveKey(tag), ['tags', index]));
    const unitGroups = new Set<string>();
    const units = new Set<string>();
    backup.unitGroups.forEach((group, groupIndex) => {
        addOnce(unitGroups, caseInsensitiveKey(group.name), ['unitGroups', groupIndex]);
        group.units.forEach((unit, index) =>
            addOnce(units, caseInsensitiveKey(unit.name), ['unitGroups', groupIndex, 'units', index], 'duplicateUnit')
        );
    });
    const recipeIds = new Set<string>();
    backup.recipes.forEach((recipe, index) => addOnce(recipeIds, recipe.id, ['recipes', index, 'id'], 'duplicateRecipe'));

    const usedPictures = new Set<string>();
    backup.recipes.forEach((recipe, recipeIndex) => {
        const at = (...path: Path) => ['recipes', recipeIndex, ...path];
        if (!categories.has(caseInsensitiveKey(recipe.category))) {
            report(at('category'), 'unknownCategory');
        }
        const recipeTags = new Set<string>();
        recipe.tags.forEach((tag, index) => {
            if (!tags.has(caseInsensitiveKey(tag))) {
                report(at('tags', index), 'unknownTag');
            }
            addOnce(recipeTags, caseInsensitiveKey(tag), at('tags', index));
        });
        recipe.sections.forEach((section, sectionIndex) => {
            section.ingredients.forEach((ingredient, index) => {
                if (!units.has(caseInsensitiveKey(ingredient.unit))) {
                    report(at('sections', sectionIndex, 'ingredients', index, 'unit'), 'unknownUnit');
                }
            });
        });
        recipe.pictures.forEach((path, index) => {
            if (!zip.has(path)) {
                report(at('pictures', index), 'missingPicture');
            }
            addOnce(usedPictures, path, at('pictures', index), 'pictureUsedTwice');
        });
        const related = new Set<string>();
        recipe.relatedRecipes.forEach((relatedId, index) => {
            if (relatedId === recipe.id) {
                report(at('relatedRecipes', index), 'relatedToItself');
            } else if (!recipeIds.has(relatedId)) {
                report(at('relatedRecipes', index), 'unknownRecipe');
            }
            addOnce(related, relatedId, at('relatedRecipes', index));
        });
    });

    for (const path of zip.pictures.filter((path) => !usedPictures.has(path))) {
        problems.push({ place: path, message: i18n.t('backup.problems.unusedPicture') });
    }
    for (const path of zip.repeated) {
        problems.push({ place: path, message: i18n.t('backup.problems.repeatedFile') });
    }
    return problems;
}
