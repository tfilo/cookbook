import { createFileRoute } from '@tanstack/react-router';
import { readSessionUser } from '../../../auth/session-cookie.server';
import { servePicture } from '../../../recipes/picture-download.server';

// A Recipe's Picture in one of its sizes, for logged-in Users only (GET /pictures/$pictureId/$size).
export const Route = createFileRoute('/pictures/$pictureId/$size')({
    server: {
        handlers: {
            GET: ({ params }) => servePicture(params, { readUser: readSessionUser })
        }
    }
});
