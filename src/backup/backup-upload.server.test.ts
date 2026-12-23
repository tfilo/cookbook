import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { asUpload, solidPicture, storedPictureFiles } from '../../test/pictures';
import { connectionsWaitingForLock } from '../../test/race';
import { createGram, recipeInput, section } from '../../test/recipe-fixtures';
import { resetDatabase } from '../../test/reset-database';
import { createTestUser } from '../../test/test-user';
import { buildZip, readZip, type FileToZip } from '../../test/zip';
import type { SessionUser } from '../auth/auth.types';
import { categoriesService } from '../categories/categories.server';
import { getEnv } from '../config/env.server';
import { db } from '../db.server';
import { Role, UserState } from '../generated/prisma/client';
import { picturesService } from '../recipes/pictures.server';
import { recipesService } from '../recipes/recipes.server';
import { tagsService } from '../tags/tags.server';
import { unitsService } from '../units/units.server';
import { serveBackup } from './backup-download.server';
import { deleteImportLeftovers, receiveBackupImport } from './backup-upload.server';
import type { Backup, BackupProblem, BackupRecipe, ImportSummary } from './backup.types';

const NOW = '2026-12-23T10:00:00';
const MB = 1024 * 1024;
const MAX_BYTES = 20 * MB;

type Answer = { ok: true; value: ImportSummary } | { ok: false; error: string; details?: BackupProblem[] };

function createAdmin() {
    return createTestUser('jana', NOW, { role: Role.ADMIN });
}

type RequestChange = { contentLength?: string | null; contentType?: string | null; stream?: ReadableStream };

/** A POST /backup-import request with `body`, true to it unless changed. */
function importRequest(body: Uint8Array, { contentLength, contentType = 'application/zip', stream }: RequestChange = {}): Request {
    const headers = new Headers();
    if (contentLength !== null) {
        headers.set('content-length', contentLength ?? String(body.byteLength));
    }
    if (contentType !== null) {
        headers.set('content-type', contentType);
    }
    return new Request('http://localhost/backup-import', {
        method: 'POST',
        body: stream ?? new Blob([new Uint8Array(body)]).stream(),
        duplex: 'half',
        headers
    } as RequestInit);
}

/** The dependencies of a request by `user`, or by nobody logged in. */
function by(user: SessionUser | null, maxBytes = MAX_BYTES) {
    return { readUser: () => Promise.resolve(user), now: () => NOW, maxBytes };
}

/** Imports `zip` as `user` and gives the answer. */
async function importZip(user: SessionUser, zip: Uint8Array, maxBytes?: number): Promise<Answer> {
    return (await (await receiveBackupImport(importRequest(zip), by(user, maxBytes))).json()) as Answer;
}

/** The problems a refused file is answered with. Fails when it was not refused. */
async function problemsOf(user: SessionUser, zip: Uint8Array, maxBytes?: number): Promise<BackupProblem[]> {
    const answer = await importZip(user, zip, maxBytes);
    expect(answer).toMatchObject({ ok: false, error: 'INVALID_FILE' });
    return (answer as { details: BackupProblem[] }).details;
}

/** A Recipe of a Backup in the Category Polievky, changed by `change`. */
function backupRecipe(number: number, change: Partial<BackupRecipe> = {}): BackupRecipe {
    return {
        id: `0197c0a1-0000-7000-8000-${String(number).padStart(12, '0')}`,
        name: `Recept ${number}`,
        description: null,
        servings: null,
        category: 'Polievky',
        tags: [],
        sources: [],
        sections: [],
        pictures: [],
        relatedRecipes: [],
        author: 'jana@example.com',
        createdAt: '2024-03-01T14:05:00',
        editor: 'jana@example.com',
        updatedAt: '2024-03-02T09:00:00',
        ...change
    };
}

/** The ZIP of a Backup with `recipes`, the Category Polievky and what `lists` gives, and the picture files `files`. */
function backupZip(recipes: BackupRecipe[], files: FileToZip[] = [], lists: Partial<Backup> = {}): Buffer {
    const backup: Backup = { format: 'cookbook-backup', version: 1, categories: ['Polievky'], tags: [], unitGroups: [], recipes, ...lists };
    return buildZip([...files, { name: 'cookbook.json', content: JSON.stringify(backup), compress: true }]);
}

/** Every Recipe as an Export by `admin` gives it, and the files of that Export. */
async function exportBackup(admin: SessionUser) {
    const zip = Buffer.from(await (await serveBackup(NOW, { readUser: () => Promise.resolve(admin) })).arrayBuffer());
    const files = await readZip(zip);
    return { zip, files, cookbook: JSON.parse(files.get('cookbook.json')!.content.toString('utf8')) as Backup };
}

async function expectNothingLeft() {
    expect(await db.recipe.count()).toBe(0);
    expect(await db.category.count()).toBe(0);
    expect(await db.picture.count()).toBe(0);
    expect(await storedPictureFiles()).toEqual([]);
    expect(await temporaryFiles()).toEqual([]);
}

/** Everything under UPLOAD_DIR/imports. */
async function temporaryFiles(): Promise<string[]> {
    return readdir(join(getEnv().uploadDir, 'imports'), { recursive: true }).catch(() => []);
}

const png = (red = 30) => solidPicture(40, 30, 'png', red);

afterEach(() => {
    vi.restoreAllMocks();
});

describe('receiveBackupImport before the body is read', () => {
    async function expectRefusedUnread(request: Request, user: SessionUser | null, status: number, error?: string) {
        const response = await receiveBackupImport(request, by(user));
        expect(response.status).toBe(status);
        expect(response.headers.get('cache-control')).toBe('no-store');
        expect(request.bodyUsed).toBe(false);
        if (error) {
            expect(await response.json()).toEqual({ ok: false, error });
        }
    }

    it('refuses a visitor who is not logged in', async () => {
        await expectRefusedUnread(importRequest(new Uint8Array(100)), null, 401, 'UNAUTHENTICATED');
    });

    it.each([Role.CREATOR, Role.VIEWER])('refuses a %s', async (role) => {
        await expectRefusedUnread(importRequest(new Uint8Array(100)), await createTestUser('peter', NOW, { role }), 403, 'FORBIDDEN');
    });

    it.each([null, 'text/plain', 'multipart/form-data; boundary=x', 'application/x-www-form-urlencoded', 'application/zipped', ''])(
        'refuses the type %j',
        async (contentType) => {
            await expectRefusedUnread(importRequest(new Uint8Array(100), { contentType }), await createAdmin(), 415);
        }
    );

    it('refuses a missing Content-Length', async () => {
        await expectRefusedUnread(importRequest(new Uint8Array(100), { contentLength: null }), await createAdmin(), 411);
    });

    it.each(['', 'abc', '-1', '1.5', '1e3', '0x10', '10, 10'])('refuses the malformed Content-Length %j', async (contentLength) => {
        await expectRefusedUnread(importRequest(new Uint8Array(100), { contentLength }), await createAdmin(), 400);
    });

    it.each([String(MAX_BYTES + 1), '99999999999999999999999'])('refuses the Content-Length %s as too large', async (contentLength) => {
        await expectRefusedUnread(importRequest(new Uint8Array(100), { contentLength }), await createAdmin(), 413, 'TOO_LARGE');
    });

    it('refuses a second Import while one runs, and lets one start after it', async () => {
        const jana = await createAdmin();
        const zip = backupZip([backupRecipe(1)]);
        let finishUpload!: () => void;
        const stream = new ReadableStream({
            start(controller) {
                finishUpload = () => {
                    controller.enqueue(new Uint8Array(zip));
                    controller.close();
                };
            }
        });
        const first = receiveBackupImport(importRequest(zip, { stream }), by(jana));

        await expectRefusedUnread(importRequest(zip), jana, 409, 'ALREADY_RUNNING');

        finishUpload();
        expect((await first).status).toBe(200);
        expect(await importZip(jana, zip)).toMatchObject({ ok: true });
        expect(await db.recipe.count()).toBe(2);
    });
});

describe('receiveBackupImport reading the body', () => {
    it('refuses a body longer than its Content-Length as too large', async () => {
        const zip = backupZip([backupRecipe(1)]);
        const response = await receiveBackupImport(importRequest(zip, { contentLength: String(zip.length - 1) }), by(await createAdmin()));

        expect(response.status).toBe(413);
        await expectNothingLeft();
    });

    it('refuses a body shorter than its Content-Length as a broken request', async () => {
        const zip = backupZip([backupRecipe(1)]);
        const response = await receiveBackupImport(importRequest(zip, { contentLength: String(zip.length + 1) }), by(await createAdmin()));

        expect(response.status).toBe(400);
        await expectNothingLeft();
    });

    it('cleans up after an upload that breaks off', async () => {
        const stream = new ReadableStream({
            start: (controller) => controller.enqueue(new Uint8Array(100)),
            pull: (controller) => controller.error(new Error('connection lost'))
        });
        const jana = await createAdmin();
        const response = await receiveBackupImport(importRequest(new Uint8Array(200), { stream }), by(jana));

        expect(response.status).toBe(400);
        await expectNothingLeft();
        expect(await importZip(jana, backupZip([]))).toMatchObject({ ok: true });
    });
});

describe('importing a Backup', () => {
    it('gives back the same cookbook when an Export is imported into an empty one', async () => {
        const jana = await createAdmin();
        const peter = await createTestUser('peter', NOW, { role: Role.CREATOR });
        const { mass, gram } = await createGram(jana);
        const pinch = await unitsService.create(jana, {
            name: 'Štipka',
            abbreviation: 'št.',
            unitGroupId: mass.id,
            requiresQuantity: false
        });
        const soups = await categoriesService.create(jana, { name: 'Polievky' });
        await categoriesService.create(jana, { name: 'Nepoužitá' });
        const exotic = await tagsService.create(jana, { name: 'Exotika' });
        const upload = async (red: number) => (await picturesService.upload(jana, asUpload(await png(red)), NOW)).id;
        const bread = await recipesService.create(peter, recipeInput(soups.id, { name: 'Chlieb' }), '2024-01-01T08:00:00');
        await recipesService.create(
            jana,
            recipeInput(soups.id, {
                description: 'Nedeľný obed',
                servings: 4,
                tagIds: [exotic.id],
                sources: ['https://example.com', 'Babka'],
                sections: [
                    {
                        ...section('Mäso', [
                            ['Kura', gram.id, '0.5'],
                            ['Soľ', pinch.id, null]
                        ]),
                        method: ' Varíme.\n\nHotovo.'
                    },
                    { name: null, ingredients: [], method: 'Podávame.' }
                ],
                pictureIds: [await upload(200), await upload(10)],
                relatedIds: [bread.id]
            }),
            '2024-03-01T14:05:00'
        );
        const before = await exportBackup(jana);
        await resetDatabase(db);
        const admin = await createTestUser('eva', NOW, { role: Role.ADMIN });
        await createTestUser('jana', NOW, { email: 'JANA@example.com', state: UserState.DISABLED });
        await createTestUser('peter', NOW, { state: UserState.PENDING });

        expect(await importZip(admin, before.zip)).toEqual({ ok: true, value: { recipes: 2, pictures: 2, unmatchedEmails: [] } });

        const after = await exportBackup(admin);
        /** cookbook.json with ids and picture paths replaced by their order, and emails in one letter case. */
        const comparable = ({ cookbook }: { cookbook: Backup }) => {
            const ids = cookbook.recipes.map((recipe) => recipe.id);
            return {
                ...cookbook,
                recipes: cookbook.recipes.map((recipe, index) => ({
                    ...recipe,
                    id: index,
                    pictures: recipe.pictures.length,
                    relatedRecipes: recipe.relatedRecipes.map((id) => ids.indexOf(id)),
                    author: recipe.author.toLowerCase(),
                    editor: recipe.editor.toLowerCase()
                }))
            };
        };
        expect(comparable(after)).toEqual(comparable(before));
        expect(after.cookbook.recipes[1].id).not.toBe(before.cookbook.recipes[1].id);
        const reds = async ({ cookbook, files }: typeof after) =>
            Promise.all(
                cookbook.recipes[1].pictures.map(async (path) => (await sharp(files.get(path)!.content).stats()).channels[0].mean > 100)
            );
        expect(await reds(after)).toEqual([true, false]);
        expect(await temporaryFiles()).toEqual([]);
    });

    it('only adds new Recipes, each time again, and changes none that exist', async () => {
        const jana = await createAdmin();
        const zip = backupZip(
            [backupRecipe(1, { name: 'Vývar', pictures: ['pictures/a.png'] })],
            [{ name: 'pictures/a.png', content: await png() }]
        );
        await importZip(jana, zip);
        const [first] = await db.recipe.findMany({ include: { pictures: true } });

        await importZip(jana, zip);

        expect(await db.recipe.count()).toBe(2);
        expect(await db.recipe.findUnique({ where: { id: first.id }, include: { pictures: true } })).toEqual(first);
        expect(await storedPictureFiles()).toHaveLength(4);
    });

    it('keeps when each Recipe was added and last changed', async () => {
        const jana = await createAdmin();
        await importZip(jana, backupZip([backupRecipe(1)]));

        expect((await exportBackup(jana)).cookbook.recipes).toMatchObject([
            { createdAt: '2024-03-01T14:05:00', updatedAt: '2024-03-02T09:00:00' }
        ]);
    });

    it('gives the Recipes of unknown emails to the Admin and lists each email once', async () => {
        const jana = await createAdmin();
        await createTestUser('peter', NOW);
        const zip = backupZip([
            backupRecipe(1, { author: 'Nikto@example.com', editor: 'PETER@example.com' }),
            backupRecipe(2, { author: 'peter@example.com', editor: 'nikto@example.com' }),
            backupRecipe(3, { author: 'iny@example.com', editor: 'nikto@example.com' })
        ]);

        expect(await importZip(jana, zip)).toMatchObject({ value: { unmatchedEmails: ['Nikto@example.com', 'iny@example.com'] } });

        const { cookbook } = await exportBackup(jana);
        expect(cookbook.recipes.map(({ author, editor }) => [author, editor])).toEqual([
            ['jana@example.com', 'peter@example.com'],
            ['peter@example.com', 'jana@example.com'],
            ['jana@example.com', 'jana@example.com']
        ]);
        expect(await db.user.count()).toBe(2);
    });

    it('uses existing names in any letter case without changing them, and adds the missing ones', async () => {
        const jana = await createAdmin();
        await createGram(jana);
        await categoriesService.create(jana, { name: 'Čaje' });
        await tagsService.create(jana, { name: 'Huby' });
        const zip = backupZip(
            [
                backupRecipe(1, {
                    category: 'ČAJE',
                    tags: ['huby', 'Nová'],
                    sections: [{ name: null, method: null, ingredients: [{ name: 'Med', unit: 'GRAM', quantity: null }] }]
                })
            ],
            [],
            {
                categories: ['čaje', 'Dezerty'],
                tags: ['HUBY', 'nová'],
                unitGroups: [
                    {
                        name: 'Iná',
                        units: [
                            { name: 'gram', abbreviation: 'gr', requiresQuantity: false },
                            { name: 'Kus', abbreviation: 'ks', requiresQuantity: true }
                        ]
                    },
                    { name: 'HMOTNOSŤ', units: [{ name: 'Kilo', abbreviation: 'kg', requiresQuantity: true }] }
                ]
            }
        );

        expect(await importZip(jana, zip)).toMatchObject({ ok: true });

        const { cookbook } = await exportBackup(jana);
        expect(cookbook).toMatchObject({
            categories: ['Čaje', 'Dezerty'],
            tags: ['Huby', 'nová'],
            unitGroups: [
                { name: 'Hmotnosť', units: [{ name: 'Gram', abbreviation: 'g', requiresQuantity: true }, { name: 'Kilo' }] },
                { name: 'Iná', units: [{ name: 'Kus' }] }
            ],
            recipes: [{ category: 'Čaje', tags: ['Huby', 'nová'], sections: [{ ingredients: [{ unit: 'Gram', quantity: null }] }] }]
        });
    });

    it('links Related recipes forwards, backwards and in both directions', async () => {
        const jana = await createAdmin();
        const [first, second, third] = [1, 2, 3].map((number) => backupRecipe(number).id);
        await importZip(
            jana,
            backupZip([backupRecipe(1, { relatedRecipes: [third, second] }), backupRecipe(2, { relatedRecipes: [first] }), backupRecipe(3)])
        );

        const { recipes } = (await exportBackup(jana)).cookbook;
        const ids = recipes.map((recipe) => recipe.id);
        expect(recipes.map((recipe) => recipe.relatedRecipes)).toEqual([[ids[2], ids[1]], [ids[0]], []]);
        expect(ids).not.toContain(first);
    });

    it('takes JPEG and HEIC pictures and drops their metadata', async () => {
        const jana = await createAdmin();
        const heic = await readFile(join(import.meta.dirname, '../../test/fixtures/photo.heic'));
        const zip = backupZip(
            [backupRecipe(1, { pictures: ['pictures/IMG_1.HEIC', 'pictures/b.jpg'] })],
            [
                { name: 'pictures/IMG_1.HEIC', content: heic },
                { name: 'pictures/b.jpg', content: await solidPicture(3000, 1000, 'jpeg'), compress: true }
            ]
        );

        expect(await importZip(jana, zip)).toMatchObject({ value: { pictures: 2 } });

        const { cookbook, files } = await exportBackup(jana);
        const [photo, wide] = await Promise.all(cookbook.recipes[0].pictures.map((path) => sharp(files.get(path)!.content).metadata()));
        expect(photo).toMatchObject({ format: 'webp', width: 200, height: 400 });
        expect(photo.exif).toBeUndefined();
        expect(wide).toMatchObject({ width: 2048, height: 683 });
    });

    it('ignores folders and everything outside pictures/, such as a path that leads out of the ZIP', async () => {
        const jana = await createAdmin();
        const zip = buildZip([
            { name: '../x', content: 'x' },
            { name: '/etc/x', content: 'x' },
            { name: '__MACOSX/pictures/._a.png', content: 'x', compress: true, encrypted: true },
            { name: 'pictures/', content: '' },
            {
                name: 'cookbook.json',
                content: JSON.stringify({ format: 'cookbook-backup', version: 1, categories: [], tags: [], unitGroups: [], recipes: [] })
            }
        ]);

        expect(await importZip(jana, zip)).toEqual({ ok: true, value: { recipes: 0, pictures: 0, unmatchedEmails: [] } });
    });

    it('survives a Category it uses being deleted at the same moment, by adding it again', async () => {
        const jana = await createAdmin();
        const { id } = await categoriesService.create(jana, { name: 'Polievky' });
        let running!: Promise<Answer>;
        await db.$transaction(
            async (tx) => {
                await tx.category.delete({ where: { id } });
                running = importZip(jana, backupZip([backupRecipe(1)]));
                await vi.waitFor(async () => expect(await connectionsWaitingForLock()).toBe(1), { timeout: 4000, interval: 10 });
            },
            { timeout: 10_000 }
        );

        expect(await running).toMatchObject({ ok: true });
        expect((await exportBackup(jana)).cookbook).toMatchObject({ categories: ['Polievky'], recipes: [{ category: 'Polievky' }] });
    });

    it('uses a Category someone else adds at the same moment', async () => {
        const jana = await createAdmin();
        let running!: Promise<Answer>;
        await db.$transaction(
            async (tx) => {
                await tx.category.create({ data: { name: 'POLIEVKY' } });
                running = importZip(jana, backupZip([backupRecipe(1)]));
                await vi.waitFor(async () => expect(await connectionsWaitingForLock()).toBe(1), { timeout: 4000, interval: 10 });
            },
            { timeout: 10_000 }
        );

        expect(await running).toMatchObject({ ok: true });
        expect((await exportBackup(jana)).cookbook.categories).toEqual(['POLIEVKY']);
    });
});

describe('refusing an invalid Backup', () => {
    const DAMAGED = 'Súbor je poškodený alebo to nie je ZIP.';

    it('lists all problems with their places and changes nothing', async () => {
        const jana = await createAdmin();
        const zip = backupZip(
            [backupRecipe(1, { category: 'Dezerty', pictures: ['pictures/a.png'] })],
            [{ name: 'pictures/b.png', content: await png() }]
        );

        expect(await problemsOf(jana, zip)).toEqual([
            { place: 'Recept 1 (Recept 1) › category', message: 'Kategória nie je v zozname categories.' },
            { place: 'Recept 1 (Recept 1) › Obrázok 1 (pictures/a.png)', message: 'Tento súbor v ZIP nie je.' },
            { place: 'pictures/b.png', message: 'Tento súbor nepatrí žiadnemu receptu.' }
        ]);
        await expectNothingLeft();
    });

    it('lists every picture that cannot be used, and keeps none of the good ones', async () => {
        const jana = await createAdmin();
        const good = await png();
        const files: FileToZip[] = [
            { name: 'pictures/good.png', content: good },
            { name: 'pictures/text.png', content: 'polievka' },
            { name: 'pictures/gif.gif', content: await solidPicture(10, 10, 'gif') },
            {
                name: 'pictures/huge.heic',
                content: await readFile(join(import.meta.dirname, '../../test/fixtures/over-64-megapixels.heic'))
            },
            { name: 'pictures/big.png', content: Buffer.alloc(10 * MB + 1), compress: true },
            { name: 'pictures/secret.png', content: good, encrypted: true, statedSize: good.length - 12 },
            { name: 'pictures/broken.png', content: good, compress: true, corrupt: true },
            // yauzl would let these wrong bytes through.
            { name: 'pictures/flipped.png', content: good, corrupt: true },
            { name: 'pictures/more.png', content: good, compress: true, statedSize: good.length - 1 },
            { name: 'pictures/less.png', content: good, compress: true, statedSize: good.length + 1 }
        ];
        const zip = backupZip([backupRecipe(1, { name: 'Vývar', pictures: files.map((file) => file.name) })], files);

        const unsupported = 'Toto nie je obrázok vo formáte JPEG, PNG, WebP ani HEIC, alebo je poškodený.';
        const place = (number: number, name: string) => `Recept 1 (Vývar) › Obrázok ${number} (pictures/${name})`;
        expect(await problemsOf(jana, zip)).toEqual([
            { place: place(2, 'text.png'), message: unsupported },
            { place: place(3, 'gif.gif'), message: unsupported },
            { place: place(4, 'huge.heic'), message: 'Obrázok môže mať najviac 64 megapixelov.' },
            { place: place(5, 'big.png'), message: 'Obrázok môže mať najviac 10 MB.' },
            { place: place(6, 'secret.png'), message: 'Súbor je zašifrovaný.' },
            { place: place(7, 'broken.png'), message: DAMAGED },
            { place: place(8, 'flipped.png'), message: DAMAGED },
            { place: place(9, 'more.png'), message: DAMAGED },
            { place: place(10, 'less.png'), message: DAMAGED }
        ]);
        await expectNothingLeft();
    });

    /** The end of a ZIP that points to a ZIP64 record at an impossible offset. */
    function impossibleOffset(): Buffer {
        const locator = Buffer.alloc(20);
        locator.writeUInt32LE(0x07064b50, 0);
        locator.fill(0xff, 8, 16);
        return Buffer.concat([Buffer.alloc(100), locator, buildZip([])]);
    }

    /** A ZIP64 record that puts the list of files at an impossible offset. */
    function impossibleDirectory(): Buffer {
        const record = Buffer.alloc(56);
        record.writeUInt32LE(0x06064b50, 0);
        record.writeUInt32LE(1, 32);
        record.fill(0xff, 48, 56);
        const locator = Buffer.alloc(20);
        locator.writeUInt32LE(0x07064b50, 0);
        return Buffer.concat([record, locator, buildZip([])]);
    }

    it.each([
        ['an empty file', () => Buffer.alloc(0)],
        ['a file that is no ZIP', () => Buffer.from('polievka')],
        ['a ZIP cut off at its end', () => backupZip([backupRecipe(1)]).subarray(0, -10)],
        ['a ZIP cut off at its start', () => backupZip([backupRecipe(1)]).subarray(50)],
        ['a ZIP that refers to an impossible offset', impossibleOffset],
        ['a ZIP whose list of files is at an impossible offset', impossibleDirectory],
        ['a stored file with a false size', () => buildZip([{ name: 'cookbook.json', content: '{}', statedSize: 1 }])]
    ])('refuses %s', async (_, zip) => {
        const jana = await createAdmin();

        expect(await problemsOf(jana, zip())).toEqual([{ place: '', message: DAMAGED }]);
        await expectNothingLeft();
    });

    it.each<[string, FileToZip[], BackupProblem]>([
        [
            'no cookbook.json',
            [{ name: 'folder/cookbook.json', content: '{}' }],
            { place: '', message: 'V súbore ZIP chýba cookbook.json.' }
        ],
        [
            'text that is no JSON',
            [{ name: 'cookbook.json', content: '{' }],
            { place: 'cookbook.json', message: 'Súbor nie je platný JSON v kódovaní UTF-8.' }
        ],
        [
            'JSON that is not UTF-8',
            [{ name: 'cookbook.json', content: Buffer.from('"\xe1"', 'latin1') }],
            { place: 'cookbook.json', message: 'Súbor nie je platný JSON v kódovaní UTF-8.' }
        ],
        [
            'an encrypted cookbook.json',
            [{ name: 'cookbook.json', content: '{}', compress: true, encrypted: true }],
            { place: 'cookbook.json', message: 'Súbor je zašifrovaný.' }
        ],
        [
            'a damaged cookbook.json',
            [{ name: 'cookbook.json', content: '{"a": 1}', corrupt: true }],
            { place: 'cookbook.json', message: DAMAGED }
        ]
    ])('refuses a ZIP with %s', async (_, files, problem) => {
        expect(await problemsOf(await createAdmin(), buildZip(files))).toEqual([problem]);
    });

    it('refuses a cookbook.json over 50 MB, however small it is in the ZIP', async () => {
        const zip = buildZip([{ name: 'cookbook.json', content: Buffer.alloc(50 * MB + 1, ' '), compress: true }]);

        expect(await problemsOf(await createAdmin(), zip, 100 * MB)).toEqual([
            { place: 'cookbook.json', message: 'Súbor cookbook.json môže mať najviac 50 MB.' }
        ]);
    });

    it('stops as soon as all files together unpack to more than the largest Backup', async () => {
        const jana = await createAdmin();
        // Each is under its own limit, and the ZIP itself is tiny.
        const files = [1, 2, 3].map((number) => ({ name: `pictures/${number}.png`, content: Buffer.alloc(9 * MB), compress: true }));
        const problems = await problemsOf(jana, backupZip([backupRecipe(1, { pictures: files.map((file) => file.name) })], files));

        expect(problems.at(-1)).toEqual({
            place: 'Recept 1 (Recept 1) › Obrázok 3 (pictures/3.png)',
            message: 'Obsah zálohy je po rozbalení väčší, než server dovoľuje.'
        });
        await expectNothingLeft();
    });

    it('refuses the same name twice in the ZIP', async () => {
        const jana = await createAdmin();
        const file = { name: 'pictures/a.png', content: await png() };

        expect(await problemsOf(jana, backupZip([backupRecipe(1, { pictures: [file.name] })], [file, file]))).toEqual([
            { place: 'pictures/a.png', message: 'Tento súbor je v ZIP viackrát.' }
        ]);
    });
});

describe('failing for a reason other than the file', () => {
    async function zipWithPicture() {
        return backupZip([backupRecipe(1, { pictures: ['pictures/a.png'] })], [{ name: 'pictures/a.png', content: await png() }]);
    }

    it('leaves nothing behind when the database fails after the lists are written', async () => {
        const jana = await createAdmin();
        const zip = await zipWithPicture();
        await db.$executeRaw`ALTER TABLE "Picture" RENAME TO "Picture_renamed"`;
        try {
            await expect(receiveBackupImport(importRequest(zip), by(jana))).rejects.toThrow();
        } finally {
            await db.$executeRaw`ALTER TABLE "Picture_renamed" RENAME TO "Picture"`;
        }

        await expectNothingLeft();
        expect(await importZip(jana, zip)).toMatchObject({ ok: true });
    });

    it('leaves nothing behind when the picture files cannot be stored', async () => {
        const jana = await createAdmin();
        const zip = await zipWithPicture();
        // A file in the place of the folder for pictures.
        await mkdir(getEnv().uploadDir, { recursive: true });
        await writeFile(join(getEnv().uploadDir, 'pictures'), '');

        await expect(receiveBackupImport(importRequest(zip), by(jana))).rejects.toThrow();

        await expectNothingLeft();
    });

    it('keeps the picture files when the Import was committed but the connection was lost before the answer', async () => {
        const jana = await createAdmin();
        const zip = await zipWithPicture();
        const transaction = db.$transaction.bind(db) as (...args: unknown[]) => Promise<unknown>;
        vi.spyOn(db, '$transaction').mockImplementationOnce((async (...args: unknown[]) => {
            await transaction(...args);
            throw new Error('connection lost');
        }) as never);

        await expect(receiveBackupImport(importRequest(zip), by(jana))).rejects.toThrow('connection lost');

        expect(await db.picture.count()).toBe(1);
        expect(await storedPictureFiles()).toHaveLength(2);
    });

    it('is refused when the Admin was deleted meanwhile', async () => {
        const jana = await createAdmin();
        await db.user.delete({ where: { id: jana.id } });

        const response = await receiveBackupImport(importRequest(await zipWithPicture()), by(jana));

        expect(response.status).toBe(401);
        await expectNothingLeft();
    });
});

describe('deleteImportLeftovers', () => {
    it('deletes what a crashed Import left behind, and no stored picture', async () => {
        const dir = join(getEnv().uploadDir, 'imports', 'import-abc');
        await mkdir(dir, { recursive: true });
        await writeFile(join(dir, 'backup.zip'), 'x');
        await mkdir(join(getEnv().uploadDir, 'pictures'));
        await writeFile(join(getEnv().uploadDir, 'pictures', 'a-small.webp'), 'x');

        deleteImportLeftovers();

        expect(await temporaryFiles()).toEqual([]);
        expect(await storedPictureFiles()).toEqual(['a-small.webp']);
    });

    it('does nothing when there is nothing to delete', () => {
        expect(() => deleteImportLeftovers()).not.toThrow();
    });
});
