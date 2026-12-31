import { expect, it, vi } from 'vitest';
import { toDbDateTime } from '../date-time.server';
import { db } from '../db.server';
import cleanup from './cleanup.server';

it('deletes old counts of failed logins when the server starts', async () => {
    // Long past for the real clock, which the cleanup reads.
    const expiresAt = toDbDateTime('2020-01-01T10:00:00');
    await db.loginFailureCount.create({ data: { key: 'typed:old', forUser: false, failedAt: [], waits: 0, expiresAt } });
    const hook = vi.fn<(name: string, close: () => void) => void>();

    await cleanup({ hooks: { hook } } as unknown as Parameters<typeof cleanup>[0]);

    try {
        await vi.waitFor(async () => expect(await db.loginFailureCount.count()).toBe(0));
    } finally {
        // Stops the timer, as the closing server does.
        hook.mock.calls.forEach(([, close]) => close());
    }
});
