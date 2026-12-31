// The files of Recipe Pictures under UPLOAD_DIR, outside the public folder. Each Picture is two WebP files named after
// its id, one for each of PICTURE_SIZES: `<id>-small.webp` and `<id>-large.webp`. Only the Recipes services,
// the Export and the Import call this module; they decide who may upload, read and delete a Picture.
import { mkdir, open, readFile, rename, rm, writeFile, type FileHandle } from 'node:fs/promises';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import sharp, { type Metadata, type SharpOptions } from 'sharp';
import { getEnv } from '../config/env.server';
import { UnreadableHeicError, withHeicPixels } from './heic-decoder.server';
import { MAX_PICTURE_BYTES, PICTURE_SIZE_NAMES, PICTURE_SIZES, type PictureSize, type PictureTurn } from './pictures.schema';
import { RecipeError, RecipeErrorCode } from './recipes.errors';

function pictureDir(): string {
    return join(getEnv().uploadDir, 'pictures');
}

function picturePath(pictureId: string, size: PictureSize, dir = pictureDir()): string {
    return join(dir, `${pictureId}-${size}.webp`);
}

/**
 * The most pixels a picture may have: enough for 50-megapixel Samsung and 48-megapixel iPhone photos. It is checked
 * from the file's header, before any decoding, so a small file that claims a huge picture (a decompression bomb) costs
 * nothing. Decoding a HEIC photo takes about 12 bytes a pixel; ADR 0003 records what one at this limit costs.
 */
const MAX_PIXELS = 64_000_000;

/** A picture sharp can read: the uploaded bytes, or the pixels of a decoded HEIC photo. */
type Decoded = { input: Buffer | Uint8ClampedArray; options: SharpOptions };

function unsupported(): RecipeError {
    return new RecipeError(RecipeErrorCode.PICTURE_UNSUPPORTED);
}

/**
 * Gives `handle` the uploaded picture in a form sharp can read, and returns what it returns. The upload is recognised by
 * its content, whatever its name or stated type says. JPEG, PNG and WebP go to sharp as they are. A HEIC photo (HEIF
 * with HEVC) is decoded first, because sharp's prebuilt binaries cannot decode HEVC; the decoder applies its rotation
 * and mirroring and returns bare pixels, so no metadata survives. The next HEIC photo waits until `handle` is done
 * (ADR 0003).
 */
async function withDecoded<T>(upload: Buffer, handle: (decoded: Decoded) => Promise<T>): Promise<T> {
    let metadata: Metadata;
    try {
        // sharp refuses an empty buffer as soon as it is given one, so this awaits inside the try.
        metadata = await sharp(upload).metadata();
    } catch {
        throw unsupported();
    }
    if (metadata.width * metadata.height > MAX_PIXELS) {
        throw new RecipeError(RecipeErrorCode.PICTURE_TOO_MANY_PIXELS);
    }
    if (metadata.format === 'jpeg' || metadata.format === 'png' || metadata.format === 'webp') {
        return handle({ input: upload, options: { failOn: 'warning', limitInputPixels: MAX_PIXELS } });
    }
    if (metadata.format === 'heif' && metadata.compression === 'hevc') {
        try {
            return await withHeicPixels(upload, ({ width, height, data }) =>
                handle({ input: data, options: { raw: { width, height, channels: 4 }, limitInputPixels: MAX_PIXELS } })
            );
        } catch (error) {
            throw error instanceof UnreadableHeicError ? unsupported() : error;
        }
    }
    throw unsupported();
}

/**
 * The picture turned upright to match its EXIF Orientation and scaled down, keeping its aspect ratio, until its longer
 * side is at most `limit` pixels, as WebP. Turning it upright first means an upright portrait photo is limited by its
 * height. A smaller picture keeps its own size: enlarging it would only make a bigger, blurrier file. sharp writes no
 * metadata unless asked to, so EXIF (GPS included), XMP and ICC profiles are all dropped.
 */
async function toWebp({ input, options }: Decoded, limit: number): Promise<Buffer> {
    try {
        return await sharp(input, options)
            .autoOrient()
            .resize({ width: limit, height: limit, fit: 'inside', withoutEnlargement: true })
            .webp()
            .toBuffer();
    } catch {
        // The file looked like a supported picture, but its pixels are broken or cut off.
        throw unsupported();
    }
}

/** The WebP files of a Picture, one for each of PICTURE_SIZES. */
export type PictureFiles = Record<PictureSize, Buffer>;

/**
 * Reads an uploaded picture and makes its files, without storing them. Refuses a file larger than MAX_PICTURE_BYTES
 * (PICTURE_TOO_LARGE), a picture of more than MAX_PIXELS (PICTURE_TOO_MANY_PIXELS), and anything that is not a readable
 * JPEG, PNG, WebP or HEIC picture (PICTURE_UNSUPPORTED).
 */
export async function makePictureFiles(upload: Blob): Promise<PictureFiles> {
    // Checked before the file is read as a picture. The request body is already read by then: this limits what is decoded.
    if (upload.size > MAX_PICTURE_BYTES) {
        throw new RecipeError(RecipeErrorCode.PICTURE_TOO_LARGE);
    }
    return withDecoded(Buffer.from(await upload.arrayBuffer()), async (decoded) => {
        const [small, large] = await Promise.all([toWebp(decoded, PICTURE_SIZES.small), toWebp(decoded, PICTURE_SIZES.large)]);
        return { small, large };
    });
}

/** The files of a stored Picture, whose large file is `large`, turned clockwise by `degrees`. */
export async function rotatePictureFiles(large: Buffer, degrees: PictureTurn): Promise<PictureFiles> {
    const turned = (limit: number) =>
        sharp(large).rotate(degrees).resize({ width: limit, height: limit, fit: 'inside', withoutEnlargement: true }).webp().toBuffer();
    const [small, rotated] = await Promise.all([turned(PICTURE_SIZES.small), turned(PICTURE_SIZES.large)]);
    return { small, large: rotated };
}

/** Stores the files of the Picture `pictureId`. When one cannot be written, none is left behind. */
export async function writePictureFiles(pictureId: string, files: PictureFiles): Promise<void> {
    await mkdir(pictureDir(), { recursive: true });
    try {
        await Promise.all(PICTURE_SIZE_NAMES.map((size) => writeFile(picturePath(pictureId, size), files[size])));
    } catch (error) {
        await deletePictureFiles([pictureId]);
        throw error;
    }
}

/**
 * Writes the files of a Picture that is not stored yet into the existing folder `dir`, on the same disk as the stored
 * ones, for storeStagedPictureFiles to move. The caller deletes the folder.
 */
export async function stagePictureFiles(dir: string, pictureId: string, files: PictureFiles): Promise<void> {
    await Promise.all(PICTURE_SIZE_NAMES.map((size) => writeFile(picturePath(pictureId, size, dir), files[size])));
}

/** Moves the files of each Picture from `dir`, where stagePictureFiles wrote them, among the stored ones: all, or none. */
export async function storeStagedPictureFiles(dir: string, pictureIds: readonly string[]): Promise<void> {
    await mkdir(pictureDir(), { recursive: true });
    try {
        for (const pictureId of pictureIds) {
            for (const size of PICTURE_SIZE_NAMES) {
                await rename(picturePath(pictureId, size, dir), picturePath(pictureId, size));
            }
        }
    } catch (error) {
        await deletePictureFiles(pictureIds);
        throw error;
    }
}

/** A stored Picture in `size`, as WebP bytes, or null when its file is gone: the Picture was just deleted. */
export async function readPictureFile(pictureId: string, size: PictureSize): Promise<Buffer | null> {
    try {
        return await readFile(picturePath(pictureId, size));
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
            return null;
        }
        throw error;
    }
}

/** The same file as readPictureFile, as a stream that never holds all of it. Once open, it can be read even if it is deleted. */
export async function openPictureFile(pictureId: string, size: PictureSize): Promise<Readable | null> {
    let file: FileHandle;
    try {
        file = await open(picturePath(pictureId, size));
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
            return null;
        }
        throw error;
    }
    return file.createReadStream();
}

/**
 * Deletes the files of each Picture. It runs after the database no longer refers to them, so a file that cannot be
 * deleted is logged and left behind rather than failing an operation that has already succeeded.
 */
export async function deletePictureFiles(pictureIds: readonly string[]): Promise<void> {
    await Promise.all(
        pictureIds.flatMap((pictureId) =>
            PICTURE_SIZE_NAMES.map((size) =>
                rm(picturePath(pictureId, size), { force: true }).catch((error: unknown) => {
                    console.error(`Could not delete the picture file ${picturePath(pictureId, size)}`, error);
                })
            )
        )
    );
}
