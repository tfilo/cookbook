/**
 * Each named list, by its namespace in the translations: its page's texts and test ids start with it. A named list
 * holds items that have only a name, such as Categories on Kategórie, Tags on Značky or Unit groups on Jednotky, which
 * an Admin adds, renames and deletes.
 */
export type NamedListKey = 'categories' | 'tags' | 'unitGroups';
