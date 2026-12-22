// Server functions for Recepty and the Recipe pages. Their bodies run only on the server.
import { createServerFn } from '@tanstack/react-start';
import { parsePictureUpload } from './pictures.schema';
import { recipeActions } from './recipe-actions.server';
import { recipeSearchSchema } from './recipe-search.schema';
import { recipeFormSchema, recipeIdSchema, recipeUpdateSchema } from './recipes.schema';

/** One page of Recepty, searched, filtered and sorted. */
export const searchRecipesFn = createServerFn({ method: 'GET' })
    .validator(recipeSearchSchema)
    .handler(({ data }) => recipeActions.search(data));

/** The Categories and Tags Recepty can be filtered by. */
export const recipeFilterOptionsFn = createServerFn({ method: 'GET' }).handler(() => recipeActions.filterOptions());

export const getRecipeFn = createServerFn({ method: 'GET' })
    .validator(recipeIdSchema)
    .handler(({ data }) => recipeActions.get(data));

export const recipeFormOptionsFn = createServerFn({ method: 'GET' }).handler(() => recipeActions.formOptions());

export const createRecipeFn = createServerFn({ method: 'POST' })
    .validator(recipeFormSchema)
    .handler(({ data }) => recipeActions.create(data));

/** A Recipe's values for the form that changes it. */
export const getRecipeForEditFn = createServerFn({ method: 'GET' })
    .validator(recipeIdSchema)
    .handler(({ data }) => recipeActions.forEdit(data));

export const updateRecipeFn = createServerFn({ method: 'POST' })
    .validator(recipeUpdateSchema)
    .handler(({ data }) => recipeActions.update(data));

export const deleteRecipeFn = createServerFn({ method: 'POST' })
    .validator(recipeIdSchema)
    .handler(({ data }) => recipeActions.remove(data));

/** Uploads one picture, sent as FormData, as a pending upload; saving the Recipe that names its id attaches it. */
export const uploadPictureFn = createServerFn({ method: 'POST' })
    .validator(parsePictureUpload)
    .handler(({ data }) => recipeActions.uploadPicture(data));
