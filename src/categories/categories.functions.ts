// Server functions for the Admin's Kategórie page. Their bodies run only on the server.
import { createServerFn } from '@tanstack/react-start';
import { namedListActions } from '../named-lists/named-list-actions.server';
import { nameFormSchema, namedItemIdSchema, renameNamedItemSchema } from '../named-lists/named-list.schema';
import { categoriesService } from './categories.server';

export const listCategoriesFn = createServerFn({ method: 'GET' }).handler(() => namedListActions(categoriesService).list());

export const createCategoryFn = createServerFn({ method: 'POST' })
    .validator(nameFormSchema)
    .handler(({ data }) => namedListActions(categoriesService).create(data));

export const renameCategoryFn = createServerFn({ method: 'POST' })
    .validator(renameNamedItemSchema)
    .handler(({ data }) => namedListActions(categoriesService).rename(data));

export const deleteCategoryFn = createServerFn({ method: 'POST' })
    .validator(namedItemIdSchema)
    .handler(({ data }) => namedListActions(categoriesService).remove(data));
