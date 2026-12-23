// What cookbook.json in a Backup holds: format version 1, described in full in docs/backup-format.md.

export type BackupUnit = { name: string; abbreviation: string; requiresQuantity: boolean };

export type BackupUnitGroup = { name: string; units: BackupUnit[] };

export type BackupIngredient = {
    name: string;
    /** The name of a Unit in one of the Unit groups. */
    unit: string;
    /** A decimal number with a dot, such as "0.5". */
    quantity: string | null;
};

export type BackupSection = { name: string | null; ingredients: BackupIngredient[]; method: string | null };

export type BackupRecipe = {
    /** Only links Recipes within the Backup. */
    id: string;
    name: string;
    description: string | null;
    servings: number | null;
    category: string;
    tags: string[];
    sources: string[];
    sections: BackupSection[];
    /** The paths of its picture files in the ZIP, the cover first. */
    pictures: string[];
    /** The ids of other Recipes in the Backup. */
    relatedRecipes: string[];
    /** The emails of the Author and the Editor, and when each added and last changed it (wall-clock, ADR-0001). */
    author: string;
    createdAt: string;
    editor: string;
    updatedAt: string;
};

export type Backup = {
    format: 'cookbook-backup';
    version: 1;
    categories: string[];
    tags: string[];
    unitGroups: BackupUnitGroup[];
    recipes: BackupRecipe[];
};
