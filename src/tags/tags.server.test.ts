import { describe, expect, it } from 'vitest';
import { createTestUser } from '../../test/test-user';
import type { SessionUser } from '../auth/auth.types';
import { Role } from '../generated/prisma/client';
import { TagsErrorCode } from './tags.errors';
import { createTag, deleteTag, listTags, renameTag } from './tags.server';

const NOW = '2026-12-21T10:00:00';

/** Every Role that cannot manage Tags. */
const ROLES_THAT_CANNOT_MANAGE_TAGS = [Role.CREATOR, Role.VIEWER];

function createAdmin(): Promise<SessionUser> {
    return createTestUser('jana', NOW, { role: Role.ADMIN });
}

/** The names on Značky, in the order shown. */
async function names(admin: SessionUser): Promise<string[]> {
    return (await listTags(admin)).map(({ name }) => name);
}

describe('listTags', () => {
    it('lists every Tag sorted the Slovak way, whatever the letter case', async () => {
        const admin = await createAdmin();
        for (const name of ['Šalát', 'huby', 'Chlieb', 'Sladké pečivo', 'cestoviny', 'Čokoláda', 'Ryby']) {
            await createTag(admin, { name });
        }

        expect(await names(admin)).toEqual(['cestoviny', 'Čokoláda', 'huby', 'Chlieb', 'Ryby', 'Sladké pečivo', 'Šalát']);
    });

    it('lists nothing when there are no Tags', async () => {
        expect(await listTags(await createAdmin())).toEqual([]);
    });

    it.each(ROLES_THAT_CANNOT_MANAGE_TAGS)('refuses a %s', async (role) => {
        const user = await createTestUser('peter', NOW, { role });

        await expect(listTags(user)).rejects.toMatchObject({ code: TagsErrorCode.FORBIDDEN });
    });
});

describe('createTag', () => {
    it('adds a Tag and returns it', async () => {
        const admin = await createAdmin();

        const tag = await createTag(admin, { name: 'Exotika' });

        expect(tag).toEqual({ id: expect.any(String), name: 'Exotika' });
        expect(await listTags(admin)).toEqual([tag]);
    });

    it.each(['Exotika', 'exotika', 'EXOTIKA'])('refuses %s when Exotika exists', async (name) => {
        const admin = await createAdmin();
        await createTag(admin, { name: 'Exotika' });

        await expect(createTag(admin, { name })).rejects.toMatchObject({ code: TagsErrorCode.NAME_TAKEN });
        expect(await names(admin)).toEqual(['Exotika']);
    });

    it('adds a name that differs only by an accent', async () => {
        const admin = await createAdmin();
        await createTag(admin, { name: 'Salat' });

        await createTag(admin, { name: 'Šalát' });

        expect(await names(admin)).toEqual(['Salat', 'Šalát']);
    });

    it.each(ROLES_THAT_CANNOT_MANAGE_TAGS)('refuses a %s and adds nothing', async (role) => {
        const admin = await createAdmin();
        const user = await createTestUser('peter', NOW, { role });

        await expect(createTag(user, { name: 'Exotika' })).rejects.toMatchObject({ code: TagsErrorCode.FORBIDDEN });
        expect(await listTags(admin)).toEqual([]);
    });
});

describe('renameTag', () => {
    it('renames a Tag, keeping its id, and sorts it by its new name', async () => {
        const admin = await createAdmin();
        const fish = await createTag(admin, { name: 'Ryby' });
        await createTag(admin, { name: 'Huby' });

        await renameTag(admin, { tagId: fish.id, name: 'Morské ryby' });

        expect(await listTags(admin)).toEqual([expect.objectContaining({ name: 'Huby' }), { id: fish.id, name: 'Morské ryby' }]);
    });

    it('changes only the letter case of its own name', async () => {
        const admin = await createAdmin();
        const fish = await createTag(admin, { name: 'ryby' });

        await renameTag(admin, { tagId: fish.id, name: 'Ryby' });

        expect(await names(admin)).toEqual(['Ryby']);
    });

    it('refuses the name of another Tag, whatever its letter case', async () => {
        const admin = await createAdmin();
        const fish = await createTag(admin, { name: 'Ryby' });
        await createTag(admin, { name: 'Huby' });

        await expect(renameTag(admin, { tagId: fish.id, name: 'HUBY' })).rejects.toMatchObject({ code: TagsErrorCode.NAME_TAKEN });
        expect(await names(admin)).toEqual(['Huby', 'Ryby']);
    });

    it('refuses a Tag that was deleted meanwhile', async () => {
        const admin = await createAdmin();
        const fish = await createTag(admin, { name: 'Ryby' });
        await deleteTag(admin, fish.id);

        await expect(renameTag(admin, { tagId: fish.id, name: 'Huby' })).rejects.toMatchObject({ code: TagsErrorCode.TAG_NOT_FOUND });
        expect(await listTags(admin)).toEqual([]);
    });

    it.each(ROLES_THAT_CANNOT_MANAGE_TAGS)('refuses a %s and keeps the name', async (role) => {
        const admin = await createAdmin();
        const fish = await createTag(admin, { name: 'Ryby' });
        const user = await createTestUser('peter', NOW, { role });

        await expect(renameTag(user, { tagId: fish.id, name: 'Huby' })).rejects.toMatchObject({ code: TagsErrorCode.FORBIDDEN });
        expect(await names(admin)).toEqual(['Ryby']);
    });
});

describe('deleteTag', () => {
    it('deletes a Tag and keeps the others', async () => {
        const admin = await createAdmin();
        const fish = await createTag(admin, { name: 'Ryby' });
        await createTag(admin, { name: 'Huby' });

        await deleteTag(admin, fish.id);

        expect(await names(admin)).toEqual(['Huby']);
    });

    it('frees the name for a new Tag', async () => {
        const admin = await createAdmin();
        const fish = await createTag(admin, { name: 'Ryby' });
        await deleteTag(admin, fish.id);

        await createTag(admin, { name: 'ryby' });

        expect(await names(admin)).toEqual(['ryby']);
    });

    it('refuses a Tag that was deleted meanwhile', async () => {
        const admin = await createAdmin();
        const fish = await createTag(admin, { name: 'Ryby' });
        await deleteTag(admin, fish.id);

        await expect(deleteTag(admin, fish.id)).rejects.toMatchObject({ code: TagsErrorCode.TAG_NOT_FOUND });
    });

    it.each(ROLES_THAT_CANNOT_MANAGE_TAGS)('refuses a %s and keeps the Tag', async (role) => {
        const admin = await createAdmin();
        const fish = await createTag(admin, { name: 'Ryby' });
        const user = await createTestUser('peter', NOW, { role });

        await expect(deleteTag(user, fish.id)).rejects.toMatchObject({ code: TagsErrorCode.FORBIDDEN });
        expect(await names(admin)).toEqual(['Ryby']);
    });
});
