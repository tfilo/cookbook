import { describe, expect, it } from 'vitest';
import {
    MAX_PICTURE_BYTES,
    parsePictureUpload,
    pictureFileRefusal,
    pictureParamsSchema,
    pictureRotationSchema,
    pictureUrl
} from './pictures.schema';

const PICTURE_ID = '0193a5e2-7c1d-7000-8000-000000000006';

/** A file of `size` bytes as the browser gives it, with its name and stated type. */
function file(name: string, type: string, size = 1000): File {
    return new File([new Uint8Array(size)], name, { type });
}

describe('pictureFileRefusal', () => {
    it.each([
        ['a JPEG', file('polievka.jpg', 'image/jpeg')],
        ['a PNG', file('polievka.png', 'image/png')],
        ['a WebP', file('polievka.webp', 'image/webp')],
        ['a HEIC typed image/heic', file('IMG_0001.HEIC', 'image/heic')],
        ['a HEIF typed image/heif', file('IMG_0001.heif', 'image/heif')],
        ['an untyped .heic', file('IMG_0001.heic', '')],
        ['an untyped .JPEG', file('polievka.JPEG', '')],
        ['a JPEG of exactly 10 MB', file('polievka.jpg', 'image/jpeg', MAX_PICTURE_BYTES)]
    ])('lets %s be uploaded', (_, picked) => {
        expect(pictureFileRefusal(picked)).toBeNull();
    });

    it.each([
        ['a GIF', file('polievka.gif', 'image/gif')],
        ['an AVIF', file('polievka.avif', 'image/avif')],
        ['a PDF', file('recept.pdf', 'application/pdf')],
        ['a JPEG named .jpg but typed as text', file('polievka.jpg', 'text/plain')],
        ['an untyped text file', file('recept.txt', '')],
        ['an untyped file with no extension', file('polievka', '')],
        ['an untyped file whose name only contains .jpg', file('polievka.jpg.exe', '')],
        ['an empty JPEG', file('polievka.jpg', 'image/jpeg', 0)]
    ])('refuses %s as unsupported', (_, picked) => {
        expect(pictureFileRefusal(picked)).toBe('PICTURE_UNSUPPORTED');
    });

    it('refuses a file one byte over 10 MB as too large, whatever its type', () => {
        expect(pictureFileRefusal(file('polievka.jpg', 'image/jpeg', MAX_PICTURE_BYTES + 1))).toBe('PICTURE_TOO_LARGE');
        expect(pictureFileRefusal(file('film.mp4', 'video/mp4', MAX_PICTURE_BYTES + 1))).toBe('PICTURE_TOO_LARGE');
    });
});

describe('parsePictureUpload', () => {
    it('takes the one picked file', () => {
        const picked = file('polievka.jpg', 'image/jpeg');
        const body = new FormData();
        body.append('picture', picked);

        expect(parsePictureUpload(body).picture).toBeInstanceOf(File);
        expect(parsePictureUpload(body).picture.name).toBe('polievka.jpg');
    });

    it.each([
        ['no FormData', () => ({ picture: 'polievka.jpg' })],
        ['no file', () => new FormData()],
        [
            'two files',
            () => {
                const body = new FormData();
                body.append('picture', file('a.jpg', 'image/jpeg'));
                body.append('picture', file('b.jpg', 'image/jpeg'));
                return body;
            }
        ],
        [
            'text instead of a file',
            () => {
                const body = new FormData();
                body.append('picture', 'polievka.jpg');
                return body;
            }
        ]
    ])('throws for a broken request with %s', (_, data) => {
        expect(() => parsePictureUpload(data())).toThrow(TypeError);
    });
});

describe('pictureParamsSchema', () => {
    it.each(['small', 'large'] as const)('accepts a Picture id and the size %s, as pictureUrl puts them', (size) => {
        const [, , pictureId, parsedSize] = pictureUrl(PICTURE_ID, size).split('/');

        expect(pictureParamsSchema.parse({ pictureId, size: parsedSize })).toEqual({ pictureId: PICTURE_ID, size });
    });

    it.each([
        ['an unknown size', { pictureId: PICTURE_ID, size: 'medium' }],
        ['a size in capitals', { pictureId: PICTURE_ID, size: 'SMALL' }],
        ['a missing size', { pictureId: PICTURE_ID }],
        ['an id that is not a UUID', { pictureId: 'polievka', size: 'small' }],
        ['an id with a missing digit', { pictureId: PICTURE_ID.slice(0, -1), size: 'small' }],
        ['an id with a file extension', { pictureId: `${PICTURE_ID}.webp`, size: 'small' }],
        ['a path in the id', { pictureId: `../${PICTURE_ID}`, size: 'small' }]
    ])('refuses %s', (_, params) => {
        expect(pictureParamsSchema.safeParse(params).success).toBe(false);
    });
});

describe('pictureRotationSchema', () => {
    it.each([90, 180, 270])('accepts a turn by %d degrees', (degrees) => {
        expect(pictureRotationSchema.parse({ pictureId: PICTURE_ID, degrees })).toEqual({ pictureId: PICTURE_ID, degrees });
    });

    it.each([
        ['no turn', { pictureId: PICTURE_ID, degrees: 0 }],
        ['a full turn', { pictureId: PICTURE_ID, degrees: 360 }],
        ['a turn to the left as a negative number', { pictureId: PICTURE_ID, degrees: -90 }],
        ['a skewed turn', { pictureId: PICTURE_ID, degrees: 45 }],
        ['a turn as text', { pictureId: PICTURE_ID, degrees: '90' }],
        ['a missing turn', { pictureId: PICTURE_ID }],
        ['an id that is not a UUID', { pictureId: 'polievka', degrees: 90 }],
        ['a missing id', { degrees: 90 }]
    ])('refuses %s', (_, rotation) => {
        expect(pictureRotationSchema.safeParse(rotation).success).toBe(false);
    });
});
