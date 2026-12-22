// The services behind Jednotky: the named list of Unit groups, and the Units in them.
import type { SessionUser } from '../auth/auth.types';
import { db } from '../db.server';
import type { Prisma } from '../generated/prisma/client';
import { manageGuards } from '../manage-guards';
import { namedListService } from '../named-lists/named-list.server';
import { canManageUnits } from '../permissions/permissions';
import { refusePrisma } from '../prisma-refusal.server';
import { UnitError, UnitErrorCode } from './units.errors';
import type { UnitFormInput, UpdateUnitInput } from './units.schema';

/** An Admin lists, adds, renames and deletes Unit groups. One that holds a Unit is refused with IN_USE. */
export const unitGroupsService = namedListService(db.unitGroup, canManageUnits);

/** One row of the Units table, with the Unit group it is in. */
export type Unit = {
    id: string;
    name: string;
    abbreviation: string;
    requiresQuantity: boolean;
    unitGroupId: string;
    unitGroupName: string;
};

const unitSelect = {
    id: true,
    name: true,
    abbreviation: true,
    requiresQuantity: true,
    unitGroup: { select: { id: true, name: true } }
} as const;

/** A Unit as the database gives it, flattened to a row. */
function toUnit({ unitGroup, ...unit }: Prisma.UnitGetPayload<{ select: typeof unitSelect }>): Unit {
    return { ...unit, unitGroupId: unitGroup.id, unitGroupName: unitGroup.name };
}

/** Refuses a User who may not manage Units (FORBIDDEN), and a write to a Unit deleted meanwhile (NOT_FOUND). */
const { assertCanManage, assertFound } = manageGuards(canManageUnits, (code) => new UnitError(UnitErrorCode[code]));

/**
 * The database's refusals of a write, as the Unit's: the unique index refusing a name another Unit has (NAME_TAKEN),
 * and the foreign key refusing a Unit group deleted meanwhile (UNIT_GROUP_NOT_FOUND).
 */
const invalidWrite = {
    P2002: () => new UnitError(UnitErrorCode.NAME_TAKEN),
    P2003: () => new UnitError(UnitErrorCode.UNIT_GROUP_NOT_FOUND)
};

/** An Admin lists, adds, changes and deletes Units. */
export const unitsService = {
    /** Every Unit, sorted by its Unit group's name, then by its own, the Slovak way: the columns' collation does it. */
    async list(actor: SessionUser): Promise<Unit[]> {
        assertCanManage(actor);
        const units = await db.unit.findMany({ select: unitSelect, orderBy: [{ unitGroup: { name: 'asc' } }, { name: 'asc' }] });
        return units.map(toUnit);
    },

    /** Adds a Unit to a Unit group. Its name must differ from every other Unit's, whatever the letter case. */
    async create(actor: SessionUser, input: UnitFormInput): Promise<Unit> {
        assertCanManage(actor);
        return toUnit(
            await db.unit.create({ data: input, select: unitSelect }).catch((error: unknown) => refusePrisma(error, invalidWrite))
        );
    },

    /**
     * Gives a Unit new values, possibly moving it to another Unit group, with the same checks as a new one's. Refused
     * when the Unit was deleted meanwhile.
     */
    async update(actor: SessionUser, { id, ...values }: UpdateUnitInput): Promise<void> {
        assertCanManage(actor);
        assertFound(await db.unit.updateMany({ where: { id }, data: values }).catch((error: unknown) => refusePrisma(error, invalidWrite)));
    },

    /** Deletes a Unit. Refused when an Ingredient uses it (IN_USE), and when it was deleted meanwhile. */
    async remove(actor: SessionUser, id: string): Promise<void> {
        assertCanManage(actor);
        // The foreign key from Ingredient refuses (Restrict).
        const deleted = await db.unit
            .deleteMany({ where: { id } })
            .catch((error: unknown) => refusePrisma(error, { P2003: () => new UnitError(UnitErrorCode.IN_USE) }));
        assertFound(deleted);
    }
};
