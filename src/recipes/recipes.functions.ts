// Server functions for Recepty and the Recipe pages. Their bodies run only on the server.
import { createServerFn } from '@tanstack/react-start';
import { recipeActions } from './recipe-actions.server';
import { recipeFormSchema, recipeIdSchema } from './recipes.schema';

export const listRecipesFn = createServerFn({ method: 'GET' }).handler(() => recipeActions.list());

export const getRecipeFn = createServerFn({ method: 'GET' })
    .validator(recipeIdSchema)
    .handler(({ data }) => recipeActions.get(data));

export const recipeFormOptionsFn = createServerFn({ method: 'GET' }).handler(() => recipeActions.formOptions());

export const createRecipeFn = createServerFn({ method: 'POST' })
    .validator(recipeFormSchema)
    .handler(({ data }) => recipeActions.create(data));
