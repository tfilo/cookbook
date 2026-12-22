import { createFileRoute, notFound } from '@tanstack/react-router';
import { readSessionUser } from '../../auth/session-cookie.server';
import { receivePictureUpload } from '../../recipes/picture-upload.server';
import { wallClockNow } from '../../wall-clock';

// Uploads one picture as a pending upload of the logged-in User (POST /pictures). The session, the Role and the
// declared size are checked before the body is read, so nobody else can make the server take in a large upload.
// There is no page here: opening the address shows the app's not-found page.
export const Route = createFileRoute('/pictures/')({
    beforeLoad: () => {
        throw notFound();
    },
    server: {
        handlers: {
            POST: ({ request }) => receivePictureUpload(request, { readUser: readSessionUser, now: wallClockNow })
        }
    }
});
