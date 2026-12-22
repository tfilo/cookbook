import { Prisma } from './generated/prisma/client';

/** The refusals of a write the database makes that a service turns into its own: a unique index, a foreign key, a missing row. */
export type PrismaRefusalCode = 'P2002' | 'P2003' | 'P2025';

/** The domain error each refusal becomes, made from Prisma's error, so it can tell which key refused. */
export type PrismaRefusals = Partial<Record<PrismaRefusalCode, (error: Prisma.PrismaClientKnownRequestError) => Error>>;

/**
 * Throws the domain error `refusals` gives for a Prisma refusal's code, such as NAME_TAKEN for the unique index's
 * P2002. Anything else, another code included, is rethrown as it is. For a write's `.catch` or a `catch` block.
 */
export function refusePrisma(error: unknown, refusals: PrismaRefusals): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
        const refusal = refusals[error.code as PrismaRefusalCode];
        if (refusal) {
            throw refusal(error);
        }
    }
    throw error;
}
