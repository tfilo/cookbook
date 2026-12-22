/** What a list page's modal does: add an item, or change the one given. */
export type Editing<Item> = { kind: 'create' } | { kind: 'change'; item: Item };

/**
 * Everything that differs between adding an item and changing one, decided once: the translation keys of the modal and
 * of its success message, the form's first values, and the server function call that saves them.
 */
export function modeOf<Item, Values, Input, Saved, Change extends { modal: string; savedKey: string }>(
    editing: Editing<Item>,
    {
        change,
        emptyValues,
        valuesOf,
        create,
        update
    }: {
        /** The translation keys of changing an item, such as `renameModal` and `renamed`. */
        change: Change;
        emptyValues: Values;
        valuesOf: (item: Item) => Values;
        create: (input: Input) => Promise<Saved>;
        update: (item: Item, input: Input) => Promise<Saved>;
    }
): {
    modal: 'createModal' | Change['modal'];
    savedKey: 'created' | Change['savedKey'];
    initialValues: Values;
    save: (input: Input) => Promise<Saved>;
} {
    if (editing.kind === 'create') {
        return { modal: 'createModal', savedKey: 'created', initialValues: emptyValues, save: create };
    }
    const { item } = editing;
    return { modal: change.modal, savedKey: change.savedKey, initialValues: valuesOf(item), save: (input) => update(item, input) };
}
