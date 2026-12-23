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

/** One thing wrong with a file the Import refuses, in words for the Admin who fixes it. */
export type BackupProblem = {
    /** Where it is, such as "Recept 3 (Guláš) › Sekcia 1 › method" or a picture's path. Empty for the whole file. */
    place: string;
    message: string;
};

/** What a finished Import did. */
export type ImportSummary = {
    /** How many Recipes and Pictures it added. */
    recipes: number;
    pictures: number;
    /** The emails of Authors and Editors in the file that no User here has: the importing Admin took their place. */
    unmatchedEmails: string[];
};
