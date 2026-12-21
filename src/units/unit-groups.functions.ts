// Server functions for the Unit groups on the Admin's Jednotky page. Their bodies run only on the server.
import { createServerFn } from '@tanstack/react-start';
import { namedListActions } from '../named-lists/named-list-actions.server';
import { nameFormSchema, namedItemIdSchema, renameNamedItemSchema } from '../named-lists/named-list.schema';
import { unitGroupsService } from './units.server';

export const listUnitGroupsFn = createServerFn({ method: 'GET' }).handler(() => namedListActions(unitGroupsService).list());

export const createUnitGroupFn = createServerFn({ method: 'POST' })
    .validator(nameFormSchema)
    .handler(({ data }) => namedListActions(unitGroupsService).create(data));

export const renameUnitGroupFn = createServerFn({ method: 'POST' })
    .validator(renameNamedItemSchema)
    .handler(({ data }) => namedListActions(unitGroupsService).rename(data));

export const deleteUnitGroupFn = createServerFn({ method: 'POST' })
    .validator(namedItemIdSchema)
    .handler(({ data }) => namedListActions(unitGroupsService).remove(data));
