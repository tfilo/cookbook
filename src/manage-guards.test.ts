import { describe, expect, it } from 'vitest';
import { manageGuards, type ManageRefusal } from './manage-guards';

class Refusal extends Error {
    readonly code: ManageRefusal;

    constructor(code: ManageRefusal) {
        super(code);
        this.code = code;
    }
}

const { assertCanManage, assertFound } = manageGuards(
    (actor: { admin: boolean }) => actor.admin,
    (code) => new Refusal(code)
);

describe('assertCanManage', () => {
    it('lets through an actor who may manage the list', () => {
        expect(() => assertCanManage({ admin: true })).not.toThrow();
    });

    it('refuses any other actor with FORBIDDEN', () => {
        expect(() => assertCanManage({ admin: false })).toThrow(expect.objectContaining({ code: 'FORBIDDEN' }));
    });
});

describe('assertFound', () => {
    it('lets through a write that touched a row', () => {
        expect(() => assertFound({ count: 1 })).not.toThrow();
    });

    it('refuses a write that touched no row with NOT_FOUND', () => {
        expect(() => assertFound({ count: 0 })).toThrow(expect.objectContaining({ code: 'NOT_FOUND' }));
    });
});
