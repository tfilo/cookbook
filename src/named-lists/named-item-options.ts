import type { NamedItem } from './named-list.server';

/** Categories, Tags or other named items as Select options: the id as the value, the name as the label. */
export const namedItemOptions = (items: NamedItem[]) => items.map(({ id, name }) => ({ value: id, label: name }));
