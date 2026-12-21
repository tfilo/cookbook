import { describe, expect, it } from 'vitest';
import { createTestUser } from '../../test/test-user';
import type { SessionUser } from '../auth/auth.types';
import { Role } from '../generated/prisma/client';
import { NamedListErrorCode } from '../named-lists/named-list.errors';
import { UnitErrorCode } from './units.errors';
import type { UnitFormInput } from './units.schema';
import { unitGroupsService, unitsService } from './units.server';

const NOW = '2026-12-21T10:00:00';

/** Every Role that cannot manage Units. */
const ROLES_THAT_CANNOT_MANAGE = [Role.CREATOR, Role.VIEWER];

function createAdmin(): Promise<SessionUser> {
    return createTestUser('jana', NOW, { role: Role.ADMIN });
}

/** A Unit that requires a quantity, in the Unit group `unitGroupId`. */
function unit(name: string, abbreviation: string, unitGroupId: string): UnitFormInput {
    return { name, abbreviation, unitGroupId, requiresQuantity: true };
}

/** The names on the Units table, in the order shown. */
async function names(admin: SessionUser): Promise<string[]> {
    return (await unitsService.list(admin)).map(({ name }) => name);
}

describe('list', () => {
    it('lists every Unit with its Unit group, sorted by Unit group, then by name, the Slovak way', async () => {
        const admin = await createAdmin();
        const mass = await unitGroupsService.create(admin, { name: 'Hmotnosť' });
        const amount = await unitGroupsService.create(admin, { name: 'Množstvo' });
        await unitsService.create(admin, unit('Šálka', 'šál.', amount.id));
        await unitsService.create(admin, unit('Kilogram', 'kg', mass.id));
        await unitsService.create(admin, unit('Strúčik', 'str.', amount.id));
        await unitsService.create(admin, unit('čajová lyžička', 'č.l.', amount.id));
        await unitsService.create(admin, unit('Hrsť', 'hr.', amount.id));
        await unitsService.create(admin, unit('Chlieb', 'ch.', amount.id));
        await unitsService.create(admin, unit('Gram', 'g', mass.id));

        expect(await names(admin)).toEqual(['Gram', 'Kilogram', 'čajová lyžička', 'Hrsť', 'Chlieb', 'Strúčik', 'Šálka']);
    });

    it('lists nothing when there are no Units', async () => {
        expect(await unitsService.list(await createAdmin())).toEqual([]);
    });

    it.each(ROLES_THAT_CANNOT_MANAGE)('refuses a %s', async (role) => {
        const user = await createTestUser('peter', NOW, { role });

        await expect(unitsService.list(user)).rejects.toMatchObject({ code: UnitErrorCode.FORBIDDEN });
    });
});

describe('create', () => {
    it('adds a Unit and returns it with its Unit group', async () => {
        const admin = await createAdmin();
        const other = await unitGroupsService.create(admin, { name: 'Ostatné' });

        const pinch = await unitsService.create(admin, {
            name: 'Štipka',
            abbreviation: 'št.',
            unitGroupId: other.id,
            requiresQuantity: false
        });

        expect(pinch).toEqual({
            id: expect.any(String),
            name: 'Štipka',
            abbreviation: 'št.',
            requiresQuantity: false,
            unitGroupId: other.id,
            unitGroupName: 'Ostatné'
        });
        expect(await unitsService.list(admin)).toEqual([pinch]);
    });

    it.each(['Gram', 'gram', 'GRAM'])('refuses %s when Gram exists, even in another Unit group', async (name) => {
        const admin = await createAdmin();
        const mass = await unitGroupsService.create(admin, { name: 'Hmotnosť' });
        const amount = await unitGroupsService.create(admin, { name: 'Množstvo' });
        await unitsService.create(admin, unit('Gram', 'g', mass.id));

        await expect(unitsService.create(admin, unit(name, 'g', amount.id))).rejects.toMatchObject({ code: UnitErrorCode.NAME_TAKEN });
        expect(await names(admin)).toEqual(['Gram']);
    });

    it('adds a Unit with the abbreviation of another', async () => {
        const admin = await createAdmin();
        const amount = await unitGroupsService.create(admin, { name: 'Množstvo' });
        await unitsService.create(admin, unit('Hrnček', 'hrnček', amount.id));

        await unitsService.create(admin, unit('Veľký hrnček', 'hrnček', amount.id));

        expect(await names(admin)).toEqual(['Hrnček', 'Veľký hrnček']);
    });

    it('refuses a Unit group that was deleted meanwhile', async () => {
        const admin = await createAdmin();
        const mass = await unitGroupsService.create(admin, { name: 'Hmotnosť' });
        await unitGroupsService.remove(admin, mass.id);

        await expect(unitsService.create(admin, unit('Gram', 'g', mass.id))).rejects.toMatchObject({
            code: UnitErrorCode.UNIT_GROUP_NOT_FOUND
        });
        expect(await unitsService.list(admin)).toEqual([]);
    });

    it.each(ROLES_THAT_CANNOT_MANAGE)('refuses a %s and adds nothing', async (role) => {
        const admin = await createAdmin();
        const mass = await unitGroupsService.create(admin, { name: 'Hmotnosť' });
        const user = await createTestUser('peter', NOW, { role });

        await expect(unitsService.create(user, unit('Gram', 'g', mass.id))).rejects.toMatchObject({ code: UnitErrorCode.FORBIDDEN });
        expect(await unitsService.list(admin)).toEqual([]);
    });
});

describe('update', () => {
    it('changes every value of a Unit, moves it to another Unit group, keeps its id and sorts it again', async () => {
        const admin = await createAdmin();
        const mass = await unitGroupsService.create(admin, { name: 'Hmotnosť' });
        const other = await unitGroupsService.create(admin, { name: 'Ostatné' });
        const gram = await unitsService.create(admin, unit('Gram', 'g', mass.id));
        await unitsService.create(admin, unit('Kilogram', 'kg', mass.id));

        await unitsService.update(admin, {
            id: gram.id,
            name: 'Štipka',
            abbreviation: 'št.',
            unitGroupId: other.id,
            requiresQuantity: false
        });

        expect(await unitsService.list(admin)).toEqual([
            expect.objectContaining({ name: 'Kilogram' }),
            { id: gram.id, name: 'Štipka', abbreviation: 'št.', requiresQuantity: false, unitGroupId: other.id, unitGroupName: 'Ostatné' }
        ]);
    });

    it('changes only the letter case of its own name', async () => {
        const admin = await createAdmin();
        const mass = await unitGroupsService.create(admin, { name: 'Hmotnosť' });
        const gram = await unitsService.create(admin, unit('gram', 'g', mass.id));

        await unitsService.update(admin, { ...unit('Gram', 'g', mass.id), id: gram.id });

        expect(await names(admin)).toEqual(['Gram']);
    });

    it('refuses the name of another Unit, whatever its letter case', async () => {
        const admin = await createAdmin();
        const mass = await unitGroupsService.create(admin, { name: 'Hmotnosť' });
        const gram = await unitsService.create(admin, unit('Gram', 'g', mass.id));
        await unitsService.create(admin, unit('Kilogram', 'kg', mass.id));

        await expect(unitsService.update(admin, { ...unit('KILOGRAM', 'kg', mass.id), id: gram.id })).rejects.toMatchObject({
            code: UnitErrorCode.NAME_TAKEN
        });
        expect(await names(admin)).toEqual(['Gram', 'Kilogram']);
    });

    it('refuses a Unit group that was deleted meanwhile and keeps the Unit where it was', async () => {
        const admin = await createAdmin();
        const mass = await unitGroupsService.create(admin, { name: 'Hmotnosť' });
        const other = await unitGroupsService.create(admin, { name: 'Ostatné' });
        const gram = await unitsService.create(admin, unit('Gram', 'g', mass.id));
        await unitGroupsService.remove(admin, other.id);

        await expect(unitsService.update(admin, { ...unit('Gram', 'g', other.id), id: gram.id })).rejects.toMatchObject({
            code: UnitErrorCode.UNIT_GROUP_NOT_FOUND
        });
        expect(await unitsService.list(admin)).toEqual([gram]);
    });

    it('refuses a Unit that was deleted meanwhile', async () => {
        const admin = await createAdmin();
        const mass = await unitGroupsService.create(admin, { name: 'Hmotnosť' });
        const gram = await unitsService.create(admin, unit('Gram', 'g', mass.id));
        await unitsService.remove(admin, gram.id);

        await expect(unitsService.update(admin, { ...unit('Gram', 'g', mass.id), id: gram.id })).rejects.toMatchObject({
            code: UnitErrorCode.NOT_FOUND
        });
        expect(await unitsService.list(admin)).toEqual([]);
    });

    it.each(ROLES_THAT_CANNOT_MANAGE)('refuses a %s and keeps the Unit', async (role) => {
        const admin = await createAdmin();
        const mass = await unitGroupsService.create(admin, { name: 'Hmotnosť' });
        const gram = await unitsService.create(admin, unit('Gram', 'g', mass.id));
        const user = await createTestUser('peter', NOW, { role });

        await expect(unitsService.update(user, { ...unit('Kilogram', 'kg', mass.id), id: gram.id })).rejects.toMatchObject({
            code: UnitErrorCode.FORBIDDEN
        });
        expect(await unitsService.list(admin)).toEqual([gram]);
    });
});

describe('remove', () => {
    it('deletes a Unit and keeps the others and its Unit group', async () => {
        const admin = await createAdmin();
        const mass = await unitGroupsService.create(admin, { name: 'Hmotnosť' });
        const gram = await unitsService.create(admin, unit('Gram', 'g', mass.id));
        await unitsService.create(admin, unit('Kilogram', 'kg', mass.id));

        await unitsService.remove(admin, gram.id);

        expect(await names(admin)).toEqual(['Kilogram']);
        expect(await unitGroupsService.list(admin)).toEqual([mass]);
    });

    it('refuses a Unit that was deleted meanwhile', async () => {
        const admin = await createAdmin();
        const mass = await unitGroupsService.create(admin, { name: 'Hmotnosť' });
        const gram = await unitsService.create(admin, unit('Gram', 'g', mass.id));
        await unitsService.remove(admin, gram.id);

        await expect(unitsService.remove(admin, gram.id)).rejects.toMatchObject({ code: UnitErrorCode.NOT_FOUND });
    });

    it.each(ROLES_THAT_CANNOT_MANAGE)('refuses a %s and keeps the Unit', async (role) => {
        const admin = await createAdmin();
        const mass = await unitGroupsService.create(admin, { name: 'Hmotnosť' });
        const gram = await unitsService.create(admin, unit('Gram', 'g', mass.id));
        const user = await createTestUser('peter', NOW, { role });

        await expect(unitsService.remove(user, gram.id)).rejects.toMatchObject({ code: UnitErrorCode.FORBIDDEN });
        expect(await names(admin)).toEqual(['Gram']);
    });
});

describe('deleting a Unit group', () => {
    it('is refused while it holds a Unit, and keeps both', async () => {
        const admin = await createAdmin();
        const mass = await unitGroupsService.create(admin, { name: 'Hmotnosť' });
        const gram = await unitsService.create(admin, unit('Gram', 'g', mass.id));

        await expect(unitGroupsService.remove(admin, mass.id)).rejects.toMatchObject({ code: NamedListErrorCode.IN_USE });
        expect(await unitGroupsService.list(admin)).toEqual([mass]);
        expect(await unitsService.list(admin)).toEqual([gram]);
    });

    it('works once its last Unit has been moved to another Unit group', async () => {
        const admin = await createAdmin();
        const mass = await unitGroupsService.create(admin, { name: 'Hmotnosť' });
        const other = await unitGroupsService.create(admin, { name: 'Ostatné' });
        const gram = await unitsService.create(admin, unit('Gram', 'g', mass.id));
        await unitsService.update(admin, { ...unit('Gram', 'g', other.id), id: gram.id });

        await unitGroupsService.remove(admin, mass.id);

        expect(await unitGroupsService.list(admin)).toEqual([other]);
    });
});
