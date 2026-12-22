import type { SessionUser } from '../src/auth/auth.types';
import type { RecipeInput } from '../src/recipes/recipes.schema';
import { unitGroupsService, unitsService } from '../src/units/units.server';

/** An id no row has. */
export const MISSING_ID = '0193a5e2-7c1d-7000-8000-000000000000';

/** A Recipe in the Category `categoryId` with only what is required, changed by `change`. Named Guláš unless given. */
export function recipeInput(categoryId: string, change: Partial<RecipeInput> = {}): RecipeInput {
    return {
        name: 'Guláš',
        description: null,
        servings: null,
        categoryId,
        tagIds: [],
        sources: [],
        sections: [],
        pictureIds: [],
        relatedIds: [],
        ...change
    };
}

/** A Section with only Ingredients, each as [name, Unit id, quantity]. */
export function section(name: string | null, ingredients: [string, string, string | null][]): RecipeInput['sections'][number] {
    return { name, method: null, ingredients: ingredients.map(([name, unitId, quantity]) => ({ name, unitId, quantity })) };
}

/** The Unit group Hmotnosť with the Unit Gram, which requires a quantity, added by `admin`. */
export async function createGram(admin: SessionUser) {
    const mass = await unitGroupsService.create(admin, { name: 'Hmotnosť' });
    const gram = await unitsService.create(admin, { name: 'Gram', abbreviation: 'g', unitGroupId: mass.id, requiresQuantity: true });
    return { mass, gram };
}
