import { beforeEach, describe, expect, it, vi } from 'vitest';
import { runForActor, toResult } from './action-result';
import type { SessionUser } from './auth/auth.types';
import { readSession } from './auth/session-cookie.server';
import { Role } from './generated/prisma/client';

vi.mock('./auth/session-cookie.server', () => ({ readSession: vi.fn() }));

/** A domain refusal, as each module defines its own. */
class Refusal extends Error {
    readonly code: 'UNAUTHENTICATED' | 'FORBIDDEN';
    readonly detail?: number;

    constructor(code: 'UNAUTHENTICATED' | 'FORBIDDEN', detail?: number) {
        super(code);
        this.code = code;
        this.detail = detail;
    }
}
const isRefusal = (error: unknown): error is Refusal => error instanceof Refusal;

const USER: SessionUser = {
    id: '0193a5e2-7c1d-7000-8000-000000000001',
    username: 'jana',
    email: 'jana@example.com',
    role: Role.ADMIN,
    compactCards: true
};

describe('toResult', () => {
    it('returns the value', async () => {
        expect(await toResult(isRefusal, async () => 42)).toEqual({ ok: true, value: 42 });
    });

    it('returns a refusal as its code, with its details when there are any', async () => {
        const refuse = (detail?: number) => async () => {
            throw new Refusal('FORBIDDEN', detail);
        };

        expect(await toResult(isRefusal, refuse(3), (refusal) => refusal.detail)).toEqual({ ok: false, error: 'FORBIDDEN', details: 3 });
        expect(await toResult(isRefusal, refuse(), (refusal) => refusal.detail)).toEqual({ ok: false, error: 'FORBIDDEN' });
        expect(await toResult(isRefusal, refuse(3))).toEqual({ ok: false, error: 'FORBIDDEN' });
    });

    it('lets any other error through', async () => {
        const failure = new Error('database down');

        await expect(
            toResult(isRefusal, async () => {
                throw failure;
            })
        ).rejects.toBe(failure);
    });
});

describe('runForActor', () => {
    beforeEach(() => {
        vi.mocked(readSession).mockReset();
    });

    it('runs the action for the logged-in User, with the session token', async () => {
        vi.mocked(readSession).mockResolvedValue({ user: USER, token: 'session-token' });
        const act = vi.fn(async (actor: SessionUser, token: string) => `${actor.username} ${token}`);

        expect(await runForActor(isRefusal, () => new Refusal('UNAUTHENTICATED'), act)).toEqual({ ok: true, value: 'jana session-token' });
    });

    it('refuses a request without a session with the module’s refusal, and does not run the action', async () => {
        vi.mocked(readSession).mockResolvedValue(null);
        const act = vi.fn();

        expect(await runForActor(isRefusal, () => new Refusal('UNAUTHENTICATED'), act)).toEqual({ ok: false, error: 'UNAUTHENTICATED' });
        expect(act).not.toHaveBeenCalled();
    });
});
