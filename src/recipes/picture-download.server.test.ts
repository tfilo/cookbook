import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { asUpload, solidPicture } from '../../test/pictures';
import { MISSING_ID } from '../../test/recipe-fixtures';
import { createTestUser } from '../../test/test-user';
import type { SessionUser } from '../auth/auth.types';
import { Role } from '../generated/prisma/client';
import { servePicture } from './picture-download.server';
import { picturesService } from './pictures.server';

const NOW = '2026-12-22T10:00:00';

/** The dependencies of a request by `user`, or by nobody logged in. */
function by(user: SessionUser | null) {
    return { readUser: () => Promise.resolve(user) };
}

/** A pending upload of Peter, a Creator. */
async function petersUpload() {
    const peter = await createTestUser('peter', NOW, { role: Role.CREATOR });
    const { id } = await picturesService.upload(peter, asUpload(await solidPicture(60, 40, 'png')), NOW);
    return { peter, id };
}

describe('servePicture', () => {
    it('serves the Picture as WebP that the browser may keep for good, and may not sniff', async () => {
        const { peter, id } = await petersUpload();

        const response = await servePicture({ pictureId: id, size: 'small' }, by(peter));

        expect(response.status).toBe(200);
        expect(Object.fromEntries(response.headers)).toMatchObject({
            'content-type': 'image/webp',
            'cache-control': 'private, max-age=31536000, immutable',
            'x-content-type-options': 'nosniff'
        });
        expect(await sharp(Buffer.from(await response.arrayBuffer())).metadata()).toMatchObject({ format: 'webp', width: 60, height: 40 });
    });

    it('refuses anyone not logged in with 401 and no body', async () => {
        const { id } = await petersUpload();

        const response = await servePicture({ pictureId: id, size: 'small' }, by(null));

        expect(response.status).toBe(401);
        expect(response.headers.get('cache-control')).toBe('no-store');
        expect(await response.text()).toBe('');
    });

    it.each([
        ['a Picture that does not exist', async () => MISSING_ID],
        ['a pending upload of someone else', async () => (await petersUpload()).id]
    ])('answers 404 with no body for %s', async (_, pictureId) => {
        const eva = await createTestUser('eva', NOW);

        const response = await servePicture({ pictureId: await pictureId(), size: 'large' }, by(eva));

        expect(response.status).toBe(404);
        expect(response.headers.get('cache-control')).toBe('no-store');
        expect(await response.text()).toBe('');
    });

    it.each([
        ['an id that is no UUID', { pictureId: 'abc', size: 'small' }],
        ['an unknown size', { pictureId: MISSING_ID, size: 'medium' }]
    ])('answers 404 for %s, whoever asks', async (_, params) => {
        expect((await servePicture(params, by(null))).status).toBe(404);
    });
});
