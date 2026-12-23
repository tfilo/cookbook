import { describe, expect, it } from 'vitest';
import { Role } from '../generated/prisma/enums';
import {
    canAddRecipe,
    canChangeRecipe,
    canDeleteRecipe,
    canManageBackups,
    canManageCategories,
    canManageTags,
    canManageUnits,
    canManageUsers
} from './permissions';

const AUTHOR_ID = '0193a5e2-7c1d-7000-8000-000000000001';
const OTHER_ID = '0193a5e2-7c1d-7000-8000-000000000002';

const user = (role: Role, id = AUTHOR_ID) => ({ id, role });
const recipe = { authorId: AUTHOR_ID };

describe('managing Users', () => {
    it.each([
        [Role.ADMIN, true],
        [Role.CREATOR, false],
        [Role.VIEWER, false]
    ])('%s: %s', (role, allowed) => {
        expect(canManageUsers(user(role))).toBe(allowed);
    });
});

describe.each([
    ['Tags', canManageTags],
    ['Units and Unit groups', canManageUnits],
    ['Categories', canManageCategories],
    ['Backups', canManageBackups]
])('managing %s', (_, canManage) => {
    it.each([
        [Role.ADMIN, true],
        [Role.CREATOR, false],
        [Role.VIEWER, false]
    ])('%s: %s', (role, allowed) => {
        expect(canManage(user(role))).toBe(allowed);
    });
});

describe('adding a Recipe', () => {
    it.each([
        [Role.ADMIN, true],
        [Role.CREATOR, true],
        [Role.VIEWER, false]
    ])('%s: %s', (role, allowed) => {
        expect(canAddRecipe(user(role))).toBe(allowed);
    });
});

describe.each([
    ['changing', canChangeRecipe],
    ['deleting', canDeleteRecipe]
])('%s a Recipe', (_, may) => {
    it.each([
        ['an Admin who is its Author', Role.ADMIN, AUTHOR_ID, true],
        ['an Admin who is not its Author', Role.ADMIN, OTHER_ID, true],
        ['a Creator who is its Author', Role.CREATOR, AUTHOR_ID, true],
        ['a Creator who is not its Author', Role.CREATOR, OTHER_ID, false],
        ['a Viewer who is its Author', Role.VIEWER, AUTHOR_ID, false],
        ['a Viewer who is not its Author', Role.VIEWER, OTHER_ID, false]
    ])('%s: %s', (_, role, id, allowed) => {
        expect(may(user(role, id), recipe)).toBe(allowed);
    });
});
