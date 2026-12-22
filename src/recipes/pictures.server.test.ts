import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { createTestUser } from '../../test/test-user';
import { getEnv } from '../config/env.server';
import { db } from '../db.server';
import { Role, UserState } from '../generated/prisma/client';
import { deleteUser } from '../users/users.server';
import { picturesService } from './pictures.server';
import { RecipeErrorCode } from './recipes.errors';

const NOW = '2026-12-22T10:00:00';
const MISSING_ID = '0193a5e2-7c1d-7000-8000-000000000000';
const TEN_MB = 10 * 1024 * 1024;

/**
 * A phone photo: 4000 × 3000 pixels as stored, with an EXIF Orientation of 6 (turn 90° clockwise to view, so it shows
 * as 3000 × 4000), the camera's make and a GPS position.
 */
async function phoneJpeg(): Promise<Buffer> {
    const jpeg = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: { r: 200, g: 30, b: 30 } } })
        .jpeg()
        .withMetadata({ orientation: 6 })
        .withExif({
            IFD0: { Make: 'TestCam' },
            IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '48/1 8/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '17/1 6/1 0/1' }
        })
        .toBuffer();
    // The test is only as good as its input: check it really carries what the upload must lose.
    const metadata = await sharp(jpeg).metadata();
    expect(metadata).toMatchObject({ orientation: 6, width: 4000, height: 3000 });
    expect(metadata.exif?.includes('TestCam')).toBe(true);
    return jpeg;
}

/** A picture of one colour, `width` × `height` pixels. */
function solidPicture(width: number, height: number, format: 'png' | 'jpeg' | 'webp' | 'gif' | 'tiff' | 'avif'): Promise<Buffer> {
    return sharp({ create: { width, height, channels: 3, background: { r: 30, g: 120, b: 200 } } })
        .toFormat(format)
        .toBuffer();
}

/**
 * An iPhone-style HEIC (HEVC) photo, made with libheif's `heif-enc --rotate-cw 90` from a 400 × 200 JPEG with a camera
 * make and a GPS position in its EXIF: it is stored 400 × 200 and shows as 200 × 400 (test/fixtures/README.md).
 */
function phoneHeic(): Promise<Buffer> {
    return readFile(join(import.meta.dirname, '../../test/fixtures/photo.heic'));
}

/** A file as the browser uploads it. */
function asUpload(file: Buffer): Blob {
    return new Blob([new Uint8Array(file)]);
}

/** The first half of a file, as an interrupted upload leaves it. */
function halve(file: Buffer): Buffer {
    return file.subarray(0, Math.floor(file.length / 2));
}

/** The names of every picture file stored under UPLOAD_DIR. */
async function storedFiles(): Promise<string[]> {
    try {
        return (await readdir(join(getEnv().uploadDir, 'pictures'))).sort();
    } catch {
        return [];
    }
}

/** The files a Picture is stored in. */
function filesOf(pictureId: string): string[] {
    return [`${pictureId}-large.webp`, `${pictureId}-small.webp`];
}

/** A Creator, who may upload pictures. */
function creator() {
    return createTestUser('peter', NOW, { role: Role.CREATOR });
}

describe('upload', () => {
    it('stores a pending upload of the acting User, upright, without metadata, as WebP in a small and a large size', async () => {
        const peter = await creator();

        const { id } = await picturesService.upload(peter, asUpload(await phoneJpeg()), NOW);

        // Upright, the photo is 3000 × 4000: its height is the longer side, so the height is limited.
        const small = await sharp(await picturesService.read(peter, id, 'small')).metadata();
        expect(small).toMatchObject({ format: 'webp', width: 480, height: 640 });
        const large = await sharp(await picturesService.read(peter, id, 'large')).metadata();
        expect(large).toMatchObject({ format: 'webp', width: 1536, height: 2048 });
        for (const picture of [small, large]) {
            expect(picture.exif).toBeUndefined();
            expect(picture.xmp).toBeUndefined();
            expect(picture.icc).toBeUndefined();
            expect(picture.orientation).toBeUndefined();
        }
        expect(await storedFiles()).toEqual(filesOf(id));
        expect(await db.picture.findUniqueOrThrow({ where: { id } })).toMatchObject({
            recipeId: null,
            position: null,
            uploaderId: peter.id
        });
    });

    it('is allowed to an Admin', async () => {
        const admin = await createTestUser('jana', NOW, { role: Role.ADMIN });

        const { id } = await picturesService.upload(admin, asUpload(await solidPicture(600, 400, 'png')), NOW);

        expect(await storedFiles()).toEqual(filesOf(id));
    });

    it('refuses a Viewer before reading the file, and stores nothing', async () => {
        const viewer = await createTestUser('eva', NOW);

        await expect(picturesService.upload(viewer, new Blob(['not a picture']), NOW)).rejects.toMatchObject({
            code: RecipeErrorCode.FORBIDDEN
        });
        expect(await storedFiles()).toEqual([]);
        expect(await db.picture.count()).toBe(0);
    });
});

describe('picture sizes', () => {
    /** The width and height of the stored small and large picture of `upload`. */
    async function storedSizes(upload: Buffer): Promise<{ small: [number, number]; large: [number, number] }> {
        const peter = await creator();
        const { id } = await picturesService.upload(peter, asUpload(upload), NOW);
        const size = async (which: 'small' | 'large'): Promise<[number, number]> => {
            const { width, height } = await sharp(await picturesService.read(peter, id, which)).metadata();
            return [width, height];
        };
        return { small: await size('small'), large: await size('large') };
    }

    it('limits a landscape picture by its width', async () => {
        expect(await storedSizes(await solidPicture(4096, 3072, 'jpeg'))).toEqual({ small: [640, 480], large: [2048, 1536] });
    });

    it('limits a portrait picture by its height', async () => {
        expect(await storedSizes(await solidPicture(3072, 4096, 'jpeg'))).toEqual({ small: [480, 640], large: [1536, 2048] });
    });

    it('never enlarges a picture: one smaller than the large size keeps its own size there', async () => {
        expect(await storedSizes(await solidPicture(1200, 800, 'png'))).toEqual({ small: [640, 427], large: [1200, 800] });
    });

    it('keeps a picture smaller than the small size at its own size in both', async () => {
        expect(await storedSizes(await solidPicture(400, 300, 'webp'))).toEqual({ small: [400, 300], large: [400, 300] });
    });

    it('keeps a picture whose longer side is exactly 2048 px at its own size in the large one', async () => {
        expect(await storedSizes(await solidPicture(100, 2048, 'png'))).toEqual({ small: [31, 640], large: [100, 2048] });
    });

    it('keeps a picture whose longer side is exactly 640 px at its own size in both', async () => {
        expect(await storedSizes(await solidPicture(640, 100, 'png'))).toEqual({ small: [640, 100], large: [640, 100] });
    });
});

describe('accepted and refused uploads', () => {
    it.each(['png', 'webp', 'jpeg'] as const)('accepts a %s picture', async (format) => {
        const peter = await creator();

        const { id } = await picturesService.upload(peter, asUpload(await solidPicture(600, 400, format)), NOW);

        expect(await sharp(await picturesService.read(peter, id, 'large')).metadata()).toMatchObject({
            format: 'webp',
            width: 600,
            height: 400
        });
    });

    it('accepts a HEIC photo, turns it upright and strips its metadata', async () => {
        const peter = await creator();
        const heic = await phoneHeic();
        expect(heic.includes('TestCam')).toBe(true);

        const { id } = await picturesService.upload(peter, asUpload(heic), NOW);

        // The photo is 200 × 400 once upright: smaller than both sizes, so it is not enlarged.
        for (const size of ['small', 'large'] as const) {
            const picture = await sharp(await picturesService.read(peter, id, size)).metadata();
            expect(picture).toMatchObject({ format: 'webp', width: 200, height: 400 });
            expect(picture.exif).toBeUndefined();
            expect(picture.xmp).toBeUndefined();
        }
    });

    it.each([
        ['a GIF', () => solidPicture(600, 400, 'gif')],
        ['a TIFF', () => solidPicture(600, 400, 'tiff')],
        ['an AVIF', () => solidPicture(600, 400, 'avif')],
        ['a text file', async () => Buffer.from('not a picture')],
        ['an empty file', async () => Buffer.alloc(0)],
        ['a JPEG cut off halfway', async () => halve(await phoneJpeg())],
        ['a HEIC cut off halfway', async () => halve(await phoneHeic())],
        ['exactly 10 MB of something else', async () => Buffer.alloc(TEN_MB, 1)]
    ])('refuses %s as an unsupported picture, and stores nothing', async (_, upload) => {
        const peter = await creator();

        await expect(picturesService.upload(peter, asUpload(await upload()), NOW)).rejects.toMatchObject({
            code: RecipeErrorCode.PICTURE_UNSUPPORTED
        });
        expect(await storedFiles()).toEqual([]);
        expect(await db.picture.count()).toBe(0);
    });

    it('accepts a picture of exactly 64 megapixels', async () => {
        const peter = await creator();

        const { id } = await picturesService.upload(peter, asUpload(await solidPicture(8000, 8000, 'png')), NOW);

        expect(await sharp(await picturesService.read(peter, id, 'large')).metadata()).toMatchObject({ width: 2048, height: 2048 });
    });

    it.each([
        ['a PNG', () => solidPicture(8001, 8000, 'png')],
        ['a JPEG', () => solidPicture(8001, 8000, 'jpeg')],
        ['a WebP', () => solidPicture(8000, 8001, 'webp')],
        // Decoding HEIC takes about 12 bytes a pixel, so it must be refused before it is decoded.
        ['a HEIC', () => readFile(join(import.meta.dirname, '../../test/fixtures/over-64-megapixels.heic'))]
    ])('refuses %s of just over 64 megapixels, and stores nothing', async (_, upload) => {
        const peter = await creator();

        await expect(picturesService.upload(peter, asUpload(await upload()), NOW)).rejects.toMatchObject({
            code: RecipeErrorCode.PICTURE_TOO_MANY_PIXELS
        });
        expect(await storedFiles()).toEqual([]);
        expect(await db.picture.count()).toBe(0);
    });

    it('refuses a file larger than 10 MB before reading it as a picture, and stores nothing', async () => {
        const peter = await creator();
        const jpeg = await phoneJpeg();
        const oversized = Buffer.concat([jpeg, Buffer.alloc(TEN_MB + 1 - jpeg.length)]);

        await expect(picturesService.upload(peter, asUpload(oversized), NOW)).rejects.toMatchObject({
            code: RecipeErrorCode.PICTURE_TOO_LARGE
        });
        expect(await storedFiles()).toEqual([]);
    });
});

describe('read', () => {
    it("shows a pending upload only to its uploader, as if anyone else's did not exist", async () => {
        const peter = await creator();
        const jana = await createTestUser('jana', NOW, { role: Role.ADMIN });
        const { id } = await picturesService.upload(peter, asUpload(await solidPicture(600, 400, 'png')), NOW);

        expect(await picturesService.read(peter, id, 'small')).toBeInstanceOf(Buffer);
        await expect(picturesService.read(jana, id, 'small')).rejects.toMatchObject({ code: RecipeErrorCode.PICTURE_NOT_FOUND });
    });

    it('refuses a Picture that does not exist', async () => {
        const peter = await creator();

        await expect(picturesService.read(peter, MISSING_ID, 'large')).rejects.toMatchObject({ code: RecipeErrorCode.PICTURE_NOT_FOUND });
    });

    it('keeps the pending uploads of a deleted User, which nobody can see or attach any more', async () => {
        const admin = await createTestUser('jana', NOW, { role: Role.ADMIN });
        const peter = await creator();
        const { id } = await picturesService.upload(peter, asUpload(await solidPicture(600, 400, 'png')), NOW);
        // Only a Disabled User can be deleted.
        await db.user.update({ where: { id: peter.id }, data: { state: UserState.DISABLED } });

        await deleteUser(admin, peter.id, 'peter');

        expect(await db.picture.findUniqueOrThrow({ where: { id } })).toMatchObject({ uploaderId: null, recipeId: null });
        await expect(picturesService.read(admin, id, 'small')).rejects.toMatchObject({ code: RecipeErrorCode.PICTURE_NOT_FOUND });
    });
});
