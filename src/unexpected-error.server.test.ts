import { notFound, redirect } from '@tanstack/react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { login } from './auth/session.server';
import { loginSchema } from './auth/auth.schema';
import { hideUnexpectedErrors } from './unexpected-error.server';

/** What `run` throws once it goes through hideUnexpectedErrors. */
async function thrownBy(run: () => Promise<unknown>): Promise<unknown> {
    try {
        await hideUnexpectedErrors('Server function loginFn', run);
    } catch (error) {
        return error;
    }
    throw new Error('Expected an error');
}

const failWith = (error: unknown) => () => Promise.reject(error);

describe('hideUnexpectedErrors', () => {
    const log = vi.spyOn(console, 'error');

    beforeEach(() => {
        log.mockReset();
    });

    it('returns the value and logs nothing', async () => {
        expect(await hideUnexpectedErrors('Server function loginFn', async () => 42)).toBe(42);
        expect(log).not.toHaveBeenCalled();
    });

    it('replaces the database’s refusal of a null byte with a generic error, and logs it', async () => {
        const error = await thrownBy(() => login({ identifier: 'a\0b', password: 'Heslo-123456' }, '2026-12-23T10:00:00'));

        expect(error).toEqual(new Error('Internal server error'));
        expect((error as Error).cause).toBeUndefined();
        expect(log).toHaveBeenCalledOnce();
        const logged = log.mock.calls[0].join(' ');
        expect(logged).toContain('loginFn');
        expect(logged).toContain('user.findFirst()');
        // PostgreSQL's own error, nested deep inside Prisma's.
        expect(logged).toContain("originalCode: '22021'");
    });

    it('logs nothing of the input of the function that failed', async () => {
        const input = { password: 'Tajne-Heslo-123', token: 'tajny-token', cookie: 'session=tajna-relacia' };
        const fail = async (data: typeof input) => {
            throw new Error(`Failed with ${Object.keys(data).length} fields`);
        };

        await thrownBy(() => fail(input));
        const logged = log.mock.calls[0].join(' ');
        expect(logged).toContain('Failed with 3 fields');
        for (const secret of Object.values(input)) {
            expect(logged).not.toContain(secret);
        }
    });

    it('lets the end of a request the browser gave up through, unlogged', async () => {
        const controller = new AbortController();
        controller.abort();
        const { signal } = controller;

        await expect(hideUnexpectedErrors('Request', failWith(signal.reason), signal)).rejects.toBe(signal.reason);
        expect(log).not.toHaveBeenCalled();
    });

    it('still logs what fails for another reason in a request the browser gave up', async () => {
        const controller = new AbortController();
        controller.abort();

        await expect(hideUnexpectedErrors('Request', failWith(new Error('secret')), controller.signal)).rejects.toEqual(
            new Error('Internal server error')
        );
        expect(log).toHaveBeenCalledOnce();
    });

    it('logs the original error with its stack and cause', async () => {
        const failure = new Error('connect ECONNREFUSED 10.0.0.5:5432', { cause: new Error('socket closed') });

        expect(await thrownBy(failWith(failure))).toEqual(new Error('Internal server error'));
        const logged = log.mock.calls[0].join(' ');
        expect(logged).toContain(failure.message);
        expect(logged).toContain('unexpected-error.server.test.ts');
        expect(logged).toContain('socket closed');
    });

    it.each([
        ['a string', 'secret'],
        ['undefined', undefined],
        ['an error whose message is JSON but no validation issue', new Error('[{"host":"10.0.0.5"}]')],
        ['an error whose message is an empty JSON list', new Error('[]')],
        ['a ZodError the function itself threw, about data that is not its input', loginSchema.safeParse({}).error]
    ])('hides %s', async (_, thrown) => {
        expect(await thrownBy(failWith(thrown))).toEqual(new Error('Internal server error'));
        expect(log).toHaveBeenCalledOnce();
    });

    it.each([
        ['a redirect', redirect({ to: '/login' })],
        ['a not-found answer', notFound()],
        ['a response', new Response(null, { status: 401 })]
    ])('lets %s through, unlogged', async (_, thrown) => {
        expect(await thrownBy(failWith(thrown))).toBe(thrown);
        expect(log).not.toHaveBeenCalled();
    });

    it('lets validation messages through, unlogged', async () => {
        // TanStack Start throws the issues of a refused input as JSON in the message of a plain Error.
        const { issues } = loginSchema.safeParse({ identifier: '', password: 1 }).error!;
        const refusal = new Error(JSON.stringify(issues, undefined, 2));

        expect(await thrownBy(failWith(refusal))).toBe(refusal);
        expect(log).not.toHaveBeenCalled();
    });
});
