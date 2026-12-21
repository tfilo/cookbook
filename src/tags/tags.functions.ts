// Server functions for the Admin's Značky page. Their bodies run only on the server.
import { createServerFn } from '@tanstack/react-start';
import { namedListActions, runNamedListAction } from '../named-lists/named-list-actions.server';
import { nameFormSchema, namedItemIdSchema, renameNamedItemSchema } from '../named-lists/named-list.schema';
import { tagsService } from './tags.server';

export const listTagsFn = createServerFn({ method: 'GET' }).handler(() => namedListActions(tagsService).list());

export const createTagFn = createServerFn({ method: 'POST' })
    .validator(nameFormSchema)
    .handler(({ data }) => namedListActions(tagsService).create(data));

export const renameTagFn = createServerFn({ method: 'POST' })
    .validator(renameNamedItemSchema)
    .handler(({ data }) => namedListActions(tagsService).rename(data));

export const deleteTagFn = createServerFn({ method: 'POST' })
    .validator(namedItemIdSchema)
    .handler(({ data }) => namedListActions(tagsService).remove(data));

/** How many Recipes have the Tag, for the question before it is deleted. */
export const countTagRecipesFn = createServerFn({ method: 'GET' })
    .validator(namedItemIdSchema)
    .handler(({ data }) => runNamedListAction((actor) => tagsService.countRecipes(actor, data.id)));
