// The services behind a Recipe's Pictures: a Creator or an Admin uploads each one on its own, as a pending upload, and
// saving the Recipe attaches it (attachPictures). Their files are in picture-files.server.ts.
import type { SessionUser } from '../auth/auth.types';
import { addHours } from '../calendar-date';
import { toDbDateTime } from '../date-time.server';
import { db } from '../db.server';
import type { Prisma } from '../generated/prisma/client';
import { canAddRecipe } from '../permissions/permissions';
import { refusePrisma } from '../prisma-refusal.server';
import {
    deletePictureFiles,
    makePictureFiles,
    readPictureFile,
    rotatePictureFiles,
    writePictureFiles,
    type PictureFiles
} from './picture-files.server';
import type { PictureSize, PictureTurn } from './pictures.schema';
import { RecipeError, RecipeErrorCode } from './recipes.errors';

/** How long a pending upload waits for a Recipe that names it before deleteAbandonedPictureUploads deletes it. */
export const PENDING_UPLOAD_HOURS = 24;

function pictureNotFound(): RecipeError {
    return new RecipeError(RecipeErrorCode.PICTURE_NOT_FOUND);
}

/** Stores `files` as a pending upload of the acting User, and returns its id. */
async function storePendingUpload(actor: SessionUser, files: PictureFiles, now: string): Promise<{ id: string }> {
    const picture = await db.picture
        .create({ data: { uploaderId: actor.id, createdAt: toDbDateTime(now) }, select: { id: true } })
        // The only foreign key is the uploader's: the acting User was deleted meanwhile, like having no session.
        .catch((error: unknown) => refusePrisma(error, { P2003: () => new RecipeError(RecipeErrorCode.UNAUTHENTICATED) }));
    try {
        await writePictureFiles(picture.id, files);
    } catch (error) {
        await db.picture.deleteMany({ where: { id: picture.id } });
        throw error;
    }
    return picture;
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
        return storePendingUpload(actor, await makePictureFiles(upload), now);
    },

    /**
     * Stores a copy of a Picture turned clockwise by `degrees` as a pending upload of the acting User, and returns its
     * id for the Recipe form to name instead. The Picture itself stays as it is: the Recipe keeps it until it is saved
     * without it, and browsers keep a Picture's file for good, so it must never change. Refused for a Viewer
     * (FORBIDDEN), and for a Picture the User may not see or that does not exist (PICTURE_NOT_FOUND).
     */
    async rotate(actor: SessionUser, pictureId: string, degrees: PictureTurn, now: string): Promise<{ id: string }> {
        if (!canAddRecipe(actor)) {
            throw new RecipeError(RecipeErrorCode.FORBIDDEN);
        }
        const large = await picturesService.read(actor, pictureId, 'large');
        return storePendingUpload(actor, await rotatePictureFiles(large, degrees), now);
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
