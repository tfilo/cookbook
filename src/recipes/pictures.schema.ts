// The limits and shapes of a Recipe's Pictures, shared by the Recipe form (browser) and the server.
import { z } from 'zod';
import type { RecipeErrorCode } from './recipes.errors';

/** The most Pictures a Recipe can have. */
export const PICTURES_MAX = 20;

/** The largest picture file a User can upload, in bytes. */
export const MAX_PICTURE_BYTES = 10 * 1024 * 1024;

/**
 * The picture formats a User can upload, as browsers state them. Phone photos in HEIF may be named and typed either
 * HEIC or HEIF, so both are offered. The server checks the content again: it decodes any HEIF that holds HEVC and
 * refuses one that holds AVIF (ADR 0003).
 */
const PICTURE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];

/** The file picker's hint: the same formats, plus the HEIC and HEIF extensions for browsers that know no type for them. */
export const PICTURE_ACCEPT = [...PICTURE_TYPES, '.heic', '.heif'].join(',');

/** A file a browser gives no type is judged by its name. Browsers that cannot show HEIC often do that. */
const PICTURE_EXTENSION = /\.(jpe?g|png|webp|heic|heif)$/i;

/**
 * Why the browser does not upload `file`, or null when it may: only its stated type, name and size are checked, so a
 * wrong file is refused before it is sent. The server reads its content and refuses anything else with the same codes.
 */
export function pictureFileRefusal(file: File): Extract<RecipeErrorCode, 'PICTURE_TOO_LARGE' | 'PICTURE_UNSUPPORTED'> | null {
    if (file.size > MAX_PICTURE_BYTES) {
        return 'PICTURE_TOO_LARGE';
    }
    const known = file.type === '' ? PICTURE_EXTENSION.test(file.name) : PICTURE_TYPES.includes(file.type);
    return file.size > 0 && known ? null : 'PICTURE_UNSUPPORTED';
}

/**
 * The FormData of a picture upload: one file. The page always sends exactly one, so anything else is a broken request
 * and throws. The file's size and format are left to the service, which reads its content and refuses a wrong one with
 * a code the page translates.
 */
export function parsePictureUpload(data: unknown): { picture: File } {
    if (!(data instanceof FormData)) {
        throw new TypeError('Expected FormData');
    }
    const picture = data.getAll('picture');
    if (picture.length !== 1 || !(picture[0] instanceof File)) {
        throw new TypeError('Expected exactly one picture file');
    }
    return { picture: picture[0] };
}

/** The sizes each Picture is stored in, and the most pixels the longer side of each may have. */
export const PICTURE_SIZES = { small: 640, large: 2048 } as const;

export type PictureSize = keyof typeof PICTURE_SIZES;

/** The names of PICTURE_SIZES, for listing every file of a Picture. */
export const PICTURE_SIZE_NAMES = Object.keys(PICTURE_SIZES) as [PictureSize, ...PictureSize[]];

/** The picture route's parameters: which Picture, in which size. */
export const pictureParamsSchema = z.object({
    pictureId: z.uuid(),
    size: z.enum(PICTURE_SIZE_NAMES)
});

/** The clockwise turns, in degrees, a Picture can be rotated by. */
const PICTURE_TURNS = [90, 180, 270] as const;

export type PictureTurn = (typeof PICTURE_TURNS)[number];

/** Which Picture to rotate, and how far clockwise. The Recipe form always sends a valid one. */
export const pictureRotationSchema = z.object({
    pictureId: z.uuid(),
    degrees: z.literal(PICTURE_TURNS)
});

/** Where the browser loads a Picture: the route that serves it to logged-in Users only. */
export function pictureUrl(pictureId: string, size: PictureSize): string {
    return `/pictures/${pictureId}/${size}`;
}
