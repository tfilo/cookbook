import { afterEach, describe, expect, it, vi } from 'vitest';
import { backupFileSchema, sendBackup } from './backup-import';

const FILE = new File(['zip'], 'cookbook-backup-2026-12-23.zip', { type: 'application/x-zip-compressed' });

/** Makes the next fetch answer `response`. */
function answer(response: Response) {
    vi.stubGlobal(
        'fetch',
        vi.fn(() => Promise.resolve(response))
    );
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('sendBackup', () => {
    it('sends the file itself as application/zip, whatever type the browser gave it, and returns what was added', async () => {
        const added = { ok: true, value: { recipes: 2, pictures: 3, unmatchedEmails: [] } };
        answer(Response.json(added));

        expect(await sendBackup(FILE)).toEqual(added);
        expect(fetch).toHaveBeenCalledWith('/backup-import', {
            method: 'POST',
            headers: { 'Content-Type': 'application/zip' },
            body: FILE
        });
    });

    it.each([401, 403, 409, 413, 422])('returns the refusal answered with status %i', async (status) => {
        const refusal = { ok: false, error: 'INVALID_FILE', details: [{ place: '', message: 'x' }] };
        answer(Response.json(refusal, { status }));

        expect(await sendBackup(FILE)).toEqual(refusal);
    });

    it.each([
        ['a broken request', new Response(null, { status: 400 })],
        ['a JSON server error', Response.json({ message: 'boom' }, { status: 500 })],
        ["a proxy's page", new Response('<html>413</html>', { status: 413, headers: { 'content-type': 'text/html' } })]
    ])('throws on %s', async (_, response) => {
        answer(response);

        await expect(sendBackup(FILE)).rejects.toThrow();
    });
});

describe('backupFileSchema', () => {
    const messages = (file: File | null) =>
        backupFileSchema(1)
            .safeParse({ file })
            .error?.issues.map((issue) => issue.message);

    it('accepts a file of exactly the limit', () => {
        expect(messages(new File([new Uint8Array(1024 * 1024)], 'a.zip'))).toBeUndefined();
    });

    it('refuses a larger file and no file', () => {
        expect(messages(new File([new Uint8Array(1024 * 1024 + 1)], 'a.zip'))).toEqual(['Záloha môže mať najviac 1 MB.']);
        expect(messages(null)).toEqual(['Toto pole je povinné.']);
    });
});
