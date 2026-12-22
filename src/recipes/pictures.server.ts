// The services behind a Recipe's Pictures: a Creator or an Admin uploads each one on its own, as a pending upload, and
// saving the Recipe attaches it (attachPictures). Their files are in picture-files.server.ts.
import type { SessionUser } from '../auth/auth.types';
import { addHours } from '../calendar-date';
import { toDbDateTime } from '../date-time.server';
import { db } from '../db.server';
import { Prisma } from '../generated/prisma/client';
import { canAddRecipe } from '../permissions/permissions';
import { deletePictureFiles, makePictureFiles, readPictureFile, writePictureFiles } from './picture-files.server';
import type { PictureSize } from './pictures.schema';
import { RecipeError, RecipeErrorCode } from './recipes.errors';

/** How long a pending upload waits for a Recipe that names it before deleteAbandonedPictureUploads deletes it. */
export const PENDING_UPLOAD_HOURS = 24;

function pictureNotFound(): RecipeError {
    return new RecipeError(RecipeErrorCode.PICTURE_NOT_FOUND);
}

export const picturesService = {
    /**
     * Stores an uploaded picture as a pending upload of the acting User, and returns its id for the Recipe form to
     * name when it saves the Recipe. Refused for a Viewer (FORBIDDEN) before the file is read, and for a file that is
     * too large, has too many pixels or is no supported picture.
     */
    async upload(actor: SessionUser, upload: Blob, now: string): Promise<{ id: string }> {
        if (!canAddRecipe(actor)) {
            throw new RecipeError(RecipeErrorCode.FORBIDDEN);
        }
        const files = await makePictureFiles(upload);
        let picture: { id: string };
        try {
            picture = await db.picture.create({ data: { uploaderId: actor.id, createdAt: toDbDateTime(now) }, select: { id: true } });
        } catch (error) {
            // The only foreign key is the uploader's: the acting User was deleted meanwhile, like having no session.
            if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
                throw new RecipeError(RecipeErrorCode.FORBIDDEN);
            }
            throw error;
        }
        try {
            await writePictureFiles(picture.id, files);
        } catch (error) {
            await db.picture.deleteMany({ where: { id: picture.id } });
            throw error;
        }
        return picture;
    },

    /**
     * A Picture's file in `size`. Every User sees the Pictures of every Recipe, but a pending upload only its uploader.
     * Anything else is refused as if it did not exist (PICTURE_NOT_FOUND).
     */
    async read(actor: SessionUser, pictureId: string, size: PictureSize): Promise<Buffer> {
        const picture = await db.picture.findFirst({
            where: { id: pictureId, OR: [{ recipeId: { not: null } }, { uploaderId: actor.id }] },
            select: { id: true }
        });
        const file = picture && (await readPictureFile(picture.id, size));
        if (!file) {
            throw pictureNotFound();
        }
        return file;
    }
};

/**
 * Gives the Recipe `recipeId` exactly the Pictures `pictureIds`, in that order, inside the caller's transaction, which
 * holds the Recipe's lock. Each must be the Recipe's own or a pending upload of the acting User; otherwise the save is
 * refused (PICTURE_NOT_FOUND). The Recipe's Pictures it no longer names are deleted; their ids are returned, for
 * deleting their files once the transaction is committed.
 */
export async function attachPictures(
    tx: Prisma.TransactionClient,
    actor: SessionUser,
    recipeId: string,
    pictureIds: readonly string[]
): Promise<string[]> {
    const removed = await tx.picture.findMany({ where: { recipeId, id: { notIn: [...pictureIds] } }, select: { id: true } });
    await tx.picture.deleteMany({ where: { id: { in: removed.map(({ id }) => id) } } });
    // Without positions, the new order cannot collide with the old one.
    await tx.picture.updateMany({ where: { recipeId }, data: { position: null } });
    for (const [position, id] of pictureIds.entries()) {
        // A pending upload attached by another save meanwhile no longer matches: the row lock makes that save finish first.
        const { count } = await tx.picture.updateMany({
            where: { id, OR: [{ recipeId }, { recipeId: null, uploaderId: actor.id }] },
            data: { recipeId, position }
        });
        if (count === 0) {
            throw pictureNotFound();
        }
    }
    return removed.map(({ id }) => id);
}

/** The ids of a Recipe's Pictures, inside the caller's transaction, for deleting their files once it is deleted. */
export async function pictureIdsOf(tx: Prisma.TransactionClient, recipeId: string): Promise<string[]> {
    return (await tx.picture.findMany({ where: { recipeId }, select: { id: true } })).map(({ id }) => id);
}

/**
 * Deletes the pending uploads no Recipe attached within PENDING_UPLOAD_HOURS of their upload, with their files.
 * Returns how many were deleted.
 */
export async function deleteAbandonedPictureUploads(now: string): Promise<number> {
    const deleted = await db.$queryRaw<{ id: string }[]>`
        DELETE FROM "Picture"
        WHERE "recipeId" IS NULL AND "createdAt" <= ${toDbDateTime(addHours(now, -PENDING_UPLOAD_HOURS))}
        RETURNING id`;
    await deletePictureFiles(deleted.map(({ id }) => id));
    return deleted.length;
}
