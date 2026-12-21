import { describe, expect, it } from 'vitest';
import { createTestUser } from '../../test/test-user';
import type { SessionUser } from '../auth/auth.types';
import { Role } from '../generated/prisma/client';
import { CategoriesErrorCode } from './categories.errors';
import { createCategory, deleteCategory, listCategories, renameCategory } from './categories.server';

const NOW = '2026-12-21T10:00:00';

/** Every Role that cannot manage Categories. */
const ROLES_THAT_CANNOT_MANAGE_CATEGORIES = [Role.CREATOR, Role.VIEWER];

function createAdmin(): Promise<SessionUser> {
    return createTestUser('jana', NOW, { role: Role.ADMIN });
}

/** The names on Kategórie, in the order shown. */
async function names(admin: SessionUser): Promise<string[]> {
    return (await listCategories(admin)).map(({ name }) => name);
}

describe('listCategories', () => {
    it('lists every Category sorted the Slovak way, whatever the letter case', async () => {
        const admin = await createAdmin();
        for (const name of ['Hlavné jedlá', 'chlieb', 'Čokoláda', 'cestoviny', 'Dezerty', 'ďumbier', 'Ihla']) {
            await createCategory(admin, { name });
        }

        expect(await names(admin)).toEqual(['cestoviny', 'Čokoláda', 'Dezerty', 'ďumbier', 'Hlavné jedlá', 'chlieb', 'Ihla']);
    });

    it('lists nothing when there are no Categories', async () => {
        expect(await listCategories(await createAdmin())).toEqual([]);
    });

    it.each(ROLES_THAT_CANNOT_MANAGE_CATEGORIES)('refuses a %s', async (role) => {
        const user = await createTestUser('peter', NOW, { role });

        await expect(listCategories(user)).rejects.toMatchObject({ code: CategoriesErrorCode.FORBIDDEN });
    });
});

describe('createCategory', () => {
    it('adds a Category and returns it', async () => {
        const admin = await createAdmin();

        const category = await createCategory(admin, { name: 'Polievky' });

        expect(category).toEqual({ id: expect.any(String), name: 'Polievky' });
        expect(await listCategories(admin)).toEqual([category]);
    });

    it.each(['Polievky', 'polievky', 'POLIEVKY'])('refuses %s when Polievky exists', async (name) => {
        const admin = await createAdmin();
        await createCategory(admin, { name: 'Polievky' });

        await expect(createCategory(admin, { name })).rejects.toMatchObject({ code: CategoriesErrorCode.NAME_TAKEN });
        expect(await names(admin)).toEqual(['Polievky']);
    });

    it('adds a name that differs only by an accent', async () => {
        const admin = await createAdmin();
        await createCategory(admin, { name: 'Pecivo' });

        await createCategory(admin, { name: 'Pečivo' });

        expect(await names(admin)).toEqual(['Pecivo', 'Pečivo']);
    });

    it.each(ROLES_THAT_CANNOT_MANAGE_CATEGORIES)('refuses a %s and adds nothing', async (role) => {
        const admin = await createAdmin();
        const user = await createTestUser('peter', NOW, { role });

        await expect(createCategory(user, { name: 'Polievky' })).rejects.toMatchObject({ code: CategoriesErrorCode.FORBIDDEN });
        expect(await listCategories(admin)).toEqual([]);
    });
});

describe('renameCategory', () => {
    it('renames a Category, keeping its id, and sorts it by its new name', async () => {
        const admin = await createAdmin();
        const soups = await createCategory(admin, { name: 'Polievky' });
        await createCategory(admin, { name: 'Dezerty' });

        await renameCategory(admin, { categoryId: soups.id, name: 'A polievky' });

        expect(await listCategories(admin)).toEqual([{ id: soups.id, name: 'A polievky' }, expect.objectContaining({ name: 'Dezerty' })]);
    });

    it('changes only the letter case of its own name', async () => {
        const admin = await createAdmin();
        const soups = await createCategory(admin, { name: 'polievky' });

        await renameCategory(admin, { categoryId: soups.id, name: 'Polievky' });

        expect(await names(admin)).toEqual(['Polievky']);
    });

    it('refuses the name of another Category, whatever its letter case', async () => {
        const admin = await createAdmin();
        const soups = await createCategory(admin, { name: 'Polievky' });
        await createCategory(admin, { name: 'Dezerty' });

        await expect(renameCategory(admin, { categoryId: soups.id, name: 'DEZERTY' })).rejects.toMatchObject({
            code: CategoriesErrorCode.NAME_TAKEN
        });
        expect(await names(admin)).toEqual(['Dezerty', 'Polievky']);
    });

    it('refuses a Category that was deleted meanwhile', async () => {
        const admin = await createAdmin();
        const soups = await createCategory(admin, { name: 'Polievky' });
        await deleteCategory(admin, soups.id);

        await expect(renameCategory(admin, { categoryId: soups.id, name: 'Dezerty' })).rejects.toMatchObject({
            code: CategoriesErrorCode.CATEGORY_NOT_FOUND
        });
        expect(await listCategories(admin)).toEqual([]);
    });

    it.each(ROLES_THAT_CANNOT_MANAGE_CATEGORIES)('refuses a %s and keeps the name', async (role) => {
        const admin = await createAdmin();
        const soups = await createCategory(admin, { name: 'Polievky' });
        const user = await createTestUser('peter', NOW, { role });

        await expect(renameCategory(user, { categoryId: soups.id, name: 'Dezerty' })).rejects.toMatchObject({
            code: CategoriesErrorCode.FORBIDDEN
        });
        expect(await names(admin)).toEqual(['Polievky']);
    });
});

describe('deleteCategory', () => {
    it('deletes a Category and keeps the others', async () => {
        const admin = await createAdmin();
        const soups = await createCategory(admin, { name: 'Polievky' });
        await createCategory(admin, { name: 'Dezerty' });

        await deleteCategory(admin, soups.id);

        expect(await names(admin)).toEqual(['Dezerty']);
    });

    it('frees the name for a new Category', async () => {
        const admin = await createAdmin();
        const soups = await createCategory(admin, { name: 'Polievky' });
        await deleteCategory(admin, soups.id);

        await createCategory(admin, { name: 'polievky' });

        expect(await names(admin)).toEqual(['polievky']);
    });

    it('refuses a Category that was deleted meanwhile', async () => {
        const admin = await createAdmin();
        const soups = await createCategory(admin, { name: 'Polievky' });
        await deleteCategory(admin, soups.id);

        await expect(deleteCategory(admin, soups.id)).rejects.toMatchObject({ code: CategoriesErrorCode.CATEGORY_NOT_FOUND });
    });

    it.each(ROLES_THAT_CANNOT_MANAGE_CATEGORIES)('refuses a %s and keeps the Category', async (role) => {
        const admin = await createAdmin();
        const soups = await createCategory(admin, { name: 'Polievky' });
        const user = await createTestUser('peter', NOW, { role });

        await expect(deleteCategory(user, soups.id)).rejects.toMatchObject({ code: CategoriesErrorCode.FORBIDDEN });
        expect(await names(admin)).toEqual(['Polievky']);
    });
});
