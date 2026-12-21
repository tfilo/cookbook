import { describe, expect, it } from 'vitest';
import { createTestUser } from '../../test/test-user';
import type { SessionUser } from '../auth/auth.types';
import { Role } from '../generated/prisma/client';
import { categoriesService } from '../categories/categories.server';
import { tagsService } from '../tags/tags.server';
import { unitGroupsService } from '../units/units.server';
import { NamedListErrorCode } from './named-list.errors';
import type { NamedListService } from './named-list.server';

const NOW = '2026-12-21T10:00:00';

/** Every Role that cannot manage a named list. */
const ROLES_THAT_CANNOT_MANAGE = [Role.CREATOR, Role.VIEWER];

function createAdmin(): Promise<SessionUser> {
    return createTestUser('jana', NOW, { role: Role.ADMIN });
}

/** The names on the list's page, in the order shown. */
async function names(service: NamedListService, admin: SessionUser): Promise<string[]> {
    return (await service.list(admin)).map(({ name }) => name);
}

// Every named list runs on the same services, so each one is checked against the same expectations.
describe.each([
    ['Tags', tagsService],
    ['Categories', categoriesService],
    ['Unit groups', unitGroupsService]
])('%s', (_, service) => {
    describe('list', () => {
        it('lists every item sorted the Slovak way, whatever the letter case', async () => {
            const admin = await createAdmin();
            for (const name of ['Šalát', 'huby', 'Chlieb', 'Sladké pečivo', 'cestoviny', 'Čokoláda', 'Ryby']) {
                await service.create(admin, { name });
            }

            expect(await names(service, admin)).toEqual(['cestoviny', 'Čokoláda', 'huby', 'Chlieb', 'Ryby', 'Sladké pečivo', 'Šalát']);
        });

        it('lists nothing when there are no items', async () => {
            expect(await service.list(await createAdmin())).toEqual([]);
        });

        it.each(ROLES_THAT_CANNOT_MANAGE)('refuses a %s', async (role) => {
            const user = await createTestUser('peter', NOW, { role });

            await expect(service.list(user)).rejects.toMatchObject({ code: NamedListErrorCode.FORBIDDEN });
        });
    });

    describe('create', () => {
        it('adds an item and returns it', async () => {
            const admin = await createAdmin();

            const item = await service.create(admin, { name: 'Exotika' });

            expect(item).toEqual({ id: expect.any(String), name: 'Exotika' });
            expect(await service.list(admin)).toEqual([item]);
        });

        it.each(['Exotika', 'exotika', 'EXOTIKA'])('refuses %s when Exotika exists', async (name) => {
            const admin = await createAdmin();
            await service.create(admin, { name: 'Exotika' });

            await expect(service.create(admin, { name })).rejects.toMatchObject({ code: NamedListErrorCode.NAME_TAKEN });
            expect(await names(service, admin)).toEqual(['Exotika']);
        });

        it('adds a name that differs only by an accent', async () => {
            const admin = await createAdmin();
            await service.create(admin, { name: 'Salat' });

            await service.create(admin, { name: 'Šalát' });

            expect(await names(service, admin)).toEqual(['Salat', 'Šalát']);
        });

        it.each(ROLES_THAT_CANNOT_MANAGE)('refuses a %s and adds nothing', async (role) => {
            const admin = await createAdmin();
            const user = await createTestUser('peter', NOW, { role });

            await expect(service.create(user, { name: 'Exotika' })).rejects.toMatchObject({ code: NamedListErrorCode.FORBIDDEN });
            expect(await service.list(admin)).toEqual([]);
        });
    });

    describe('rename', () => {
        it('renames an item, keeping its id, and sorts it by its new name', async () => {
            const admin = await createAdmin();
            const fish = await service.create(admin, { name: 'Ryby' });
            await service.create(admin, { name: 'Huby' });

            await service.rename(admin, { id: fish.id, name: 'Morské ryby' });

            expect(await service.list(admin)).toEqual([expect.objectContaining({ name: 'Huby' }), { id: fish.id, name: 'Morské ryby' }]);
        });

        it('changes only the letter case of its own name', async () => {
            const admin = await createAdmin();
            const fish = await service.create(admin, { name: 'ryby' });

            await service.rename(admin, { id: fish.id, name: 'Ryby' });

            expect(await names(service, admin)).toEqual(['Ryby']);
        });

        it('refuses the name of another item, whatever its letter case', async () => {
            const admin = await createAdmin();
            const fish = await service.create(admin, { name: 'Ryby' });
            await service.create(admin, { name: 'Huby' });

            await expect(service.rename(admin, { id: fish.id, name: 'HUBY' })).rejects.toMatchObject({
                code: NamedListErrorCode.NAME_TAKEN
            });
            expect(await names(service, admin)).toEqual(['Huby', 'Ryby']);
        });

        it('refuses an item that was deleted meanwhile', async () => {
            const admin = await createAdmin();
            const fish = await service.create(admin, { name: 'Ryby' });
            await service.remove(admin, fish.id);

            await expect(service.rename(admin, { id: fish.id, name: 'Huby' })).rejects.toMatchObject({
                code: NamedListErrorCode.NOT_FOUND
            });
            expect(await service.list(admin)).toEqual([]);
        });

        it.each(ROLES_THAT_CANNOT_MANAGE)('refuses a %s and keeps the name', async (role) => {
            const admin = await createAdmin();
            const fish = await service.create(admin, { name: 'Ryby' });
            const user = await createTestUser('peter', NOW, { role });

            await expect(service.rename(user, { id: fish.id, name: 'Huby' })).rejects.toMatchObject({ code: NamedListErrorCode.FORBIDDEN });
            expect(await names(service, admin)).toEqual(['Ryby']);
        });
    });

    describe('remove', () => {
        it('deletes an item and keeps the others', async () => {
            const admin = await createAdmin();
            const fish = await service.create(admin, { name: 'Ryby' });
            await service.create(admin, { name: 'Huby' });

            await service.remove(admin, fish.id);

            expect(await names(service, admin)).toEqual(['Huby']);
        });

        it('frees the name for a new item', async () => {
            const admin = await createAdmin();
            const fish = await service.create(admin, { name: 'Ryby' });
            await service.remove(admin, fish.id);

            await service.create(admin, { name: 'ryby' });

            expect(await names(service, admin)).toEqual(['ryby']);
        });

        it('refuses an item that was deleted meanwhile', async () => {
            const admin = await createAdmin();
            const fish = await service.create(admin, { name: 'Ryby' });
            await service.remove(admin, fish.id);

            await expect(service.remove(admin, fish.id)).rejects.toMatchObject({ code: NamedListErrorCode.NOT_FOUND });
        });

        it.each(ROLES_THAT_CANNOT_MANAGE)('refuses a %s and keeps the item', async (role) => {
            const admin = await createAdmin();
            const fish = await service.create(admin, { name: 'Ryby' });
            const user = await createTestUser('peter', NOW, { role });

            await expect(service.remove(user, fish.id)).rejects.toMatchObject({ code: NamedListErrorCode.FORBIDDEN });
            expect(await names(service, admin)).toEqual(['Ryby']);
        });
    });
});
