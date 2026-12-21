// Server functions for the Units on the Admin's Jednotky page. Their bodies run only on the server.
import { createServerFn } from '@tanstack/react-start';
import { namedItemIdSchema } from '../named-lists/named-list.schema';
import { unitActions } from './unit-actions.server';
import { unitFormSchema, updateUnitSchema } from './units.schema';

export const listUnitsFn = createServerFn({ method: 'GET' }).handler(() => unitActions.list());

export const createUnitFn = createServerFn({ method: 'POST' })
    .validator(unitFormSchema)
    .handler(({ data }) => unitActions.create(data));

export const updateUnitFn = createServerFn({ method: 'POST' })
    .validator(updateUnitSchema)
    .handler(({ data }) => unitActions.update(data));

export const deleteUnitFn = createServerFn({ method: 'POST' })
    .validator(namedItemIdSchema)
    .handler(({ data }) => unitActions.remove(data));
