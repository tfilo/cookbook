import { describe, expect, it } from 'vitest';
import { Prisma } from './generated/prisma/client';
import { refusePrisma } from './prisma-refusal.server';

class TestRefusal extends Error {}

function prismaError(code: string, meta?: Record<string, unknown>) {
    return new Prisma.PrismaClientKnownRequestError(`Prisma refused with ${code}`, { code, clientVersion: 'test', meta });
}

describe('refusePrisma', () => {
    it.each(['P2002', 'P2003', 'P2025'] as const)('throws the domain error given for %s', (code) => {
        const refusal = new TestRefusal(code);

        expect(() => refusePrisma(prismaError(code), { [code]: () => refusal })).toThrow(refusal);
    });

    it('lets the refusal depend on the error, such as the foreign key it names', () => {
        const error = prismaError('P2003', { constraint: 'Recipe_categoryId_fkey' });

        expect(() =>
            refusePrisma(error, { P2003: (e) => new TestRefusal(JSON.stringify(e.meta).includes('categoryId') ? 'CATEGORY' : 'OTHER') })
        ).toThrow('CATEGORY');
    });

    it('rethrows a Prisma error whose code has no refusal', () => {
        const error = prismaError('P2002');

        expect(() => refusePrisma(error, { P2003: () => new TestRefusal('IN_USE') })).toThrow(error);
    });

    it('rethrows an error that is not a Prisma refusal', () => {
        const error = new Error('connection lost');

        expect(() => refusePrisma(error, { P2002: () => new TestRefusal('NAME_TAKEN') })).toThrow(error);
    });
});
