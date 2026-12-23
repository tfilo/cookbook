import { randomBytes } from 'node:crypto';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { asUpload, solidPicture } from '../../test/pictures';
import { connectionsWaitingForLock } from '../../test/race';
import { createGram, recipeInput, section } from '../../test/recipe-fixtures';
import { createTestUser } from '../../test/test-user';
import { readZip } from '../../test/zip';
import type { SessionUser } from '../auth/auth.types';
import { categoriesService } from '../categories/categories.server';
import { getEnv } from '../config/env.server';
import { toDbDateTime } from '../date-time.server';
import { db } from '../db.server';
import { Role, UserState } from '../generated/prisma/client';
import { picturesService } from '../recipes/pictures.server';
import { recipesService } from '../recipes/recipes.server';
import { tagsService } from '../tags/tags.server';
import { unitGroupsService, unitsService } from '../units/units.server';
import { serveBackup } from './backup-download.server';

const NOW = '2026-12-23T10:00:00';

/** The dependencies of a request by `user`, or by nobody logged in. */
function by(user: SessionUser | null) {
    return { readUser: () => Promise.resolve(user) };
}

function createAdmin() {
    return createTestUser('jana', NOW, { role: Role.ADMIN });
}

async function bytesOf(response: Response): Promise<Buffer> {
    return Buffer.from(await response.arrayBuffer());
}

/** The files of the Backup `response` sends, and its parsed cookbook.json. */
async function openBackup(response: Response) {
    const files = await readZip(await bytesOf(response));
    return { files, cookbook: JSON.parse(files.get('cookbook.json')!.content.toString('utf8')) };
}

async function exportBackup(admin: SessionUser) {
    return openBackup(await serveBackup(NOW, by(admin)));
}

/** Uploads a picture as a pending upload of `user` and returns its id. */
async function upload(user: SessionUser, picture: Buffer): Promise<string> {
    return (await picturesService.upload(user, asUpload(picture), NOW)).id;
}

/** A picture of random pixels, whose WebP file is several hundred kilobytes: larger than what streams buffer. */
function noisyPicture(): Promise<Buffer> {
    return sharp(randomBytes(1200 * 1200 * 3), { raw: { width: 1200, height: 1200, channels: 3 } })
        .png()
        .toBuffer();
}

/** Deletes a Picture's files and keeps its row. */
async function loseFiles(pictureId: string) {
    for (const size of ['small', 'large']) {
        await rm(join(getEnv().uploadDir, 'pictures', `${pictureId}-${size}.webp`));
    }
}

afterEach(() => {
    vi.restoreAllMocks();
});

describe('serveBackup', () => {
    it('refuses anyone not logged in with 401 and no body', async () => {
        const response = await serveBackup(NOW, by(null));

        expect(response.status).toBe(401);
        expect(response.headers.get('cache-control')).toBe('no-store');
        expect(await response.text()).toBe('');
    });

    it.each([Role.CREATOR, Role.VIEWER])('refuses a %s with 403 and no body', async (role) => {
        const response = await serveBackup(NOW, by(await createTestUser('peter', NOW, { role })));

        expect(response.status).toBe(403);
        expect(response.headers.get('cache-control')).toBe('no-store');
        expect(await response.text()).toBe('');
    });

    it('sends an Admin a ZIP to save, named after the day, that nothing may cache', async () => {
        const response = await serveBackup(NOW, by(await createAdmin()));

        expect(response.status).toBe(200);
        expect(Object.fromEntries(response.headers)).toMatchObject({
            'content-type': 'application/zip',
            'content-disposition': 'attachment; filename="cookbook-backup-2026-12-23.zip"',
            'cache-control': 'no-store'
        });
        await response.body!.cancel();
    });

    it('exports an empty cookbook as a valid Backup with empty lists', async () => {
        const { files, cookbook } = await exportBackup(await createAdmin());

        expect([...files.keys()]).toEqual(['cookbook.json']);
        expect(cookbook).toEqual({ format: 'cookbook-backup', version: 1, categories: [], tags: [], unitGroups: [], recipes: [] });
    });

    it('exports every field of the Recipes of all Authors, in the order shown, with their Pictures', async () => {
        const jana = await createAdmin();
        const peter = await createTestUser('peter', NOW, { role: Role.CREATOR });
        const { mass, gram } = await createGram(jana);
        const pinch = await unitsService.create(jana, {
            name: 'Štipka',
            abbreviation: 'št.',
            unitGroupId: mass.id,
            requiresQuantity: false
        });
        const mains = await categoriesService.create(jana, { name: 'Hlavné jedlá' });
        const exotic = await tagsService.create(jana, { name: 'Exotika' });
        const meatless = await tagsService.create(jana, { name: 'Bezmäsité' });

        const bread = await recipesService.create(
            peter,
            recipeInput(mains.id, { name: 'Chlieb', sections: [section(null, [['Soľ', pinch.id, null]])] }),
            '2024-01-01T08:00:00'
        );
        const rice = await recipesService.create(peter, recipeInput(mains.id, { name: 'Ryža' }), '2024-01-02T08:00:00');
        const cover = await solidPicture(3000, 1500, 'jpeg', 200);
        // Uploaded in the opposite order to the one shown.
        const second = await upload(jana, await solidPicture(50, 40, 'png', 10));
        const first = await upload(jana, cover);
        const goulash = await recipesService.create(
            jana,
            recipeInput(mains.id, {
                description: 'Nedeľný obed',
                servings: 4,
                tagIds: [exotic.id, meatless.id],
                sources: ['https://example.com/gulas', 'Babka'],
                sections: [
                    {
                        name: 'Mäso',
                        method: 'Mäso nakrájame.\n\nOpečieme.',
                        ingredients: [
                            { name: 'Hovädzie mäso', unitId: gram.id, quantity: '500' },
                            { name: 'Cibuľa', unitId: gram.id, quantity: '0.5' }
                        ]
                    },
                    { name: null, method: 'Podávame s chlebom.', ingredients: [] }
                ],
                pictureIds: [first, second],
                relatedIds: [rice.id, bread.id]
            }),
            '2024-03-01T14:05:00'
        );
        await db.recipe.update({
            where: { id: bread.id },
            data: { editorId: jana.id, updatedAt: toDbDateTime('2024-03-02T09:00:00') }
        });
        // An Author's Role and state do not matter.
        await db.user.update({ where: { id: peter.id }, data: { role: Role.VIEWER, state: UserState.DISABLED } });

        const { files, cookbook } = await exportBackup(jana);

        const plain = {
            description: null,
            servings: null,
            category: 'Hlavné jedlá',
            tags: [],
            sources: [],
            pictures: [],
            relatedRecipes: []
        };
        expect(cookbook).toEqual({
            format: 'cookbook-backup',
            version: 1,
            categories: ['Hlavné jedlá'],
            tags: ['Bezmäsité', 'Exotika'],
            unitGroups: [
                {
                    name: 'Hmotnosť',
                    units: [
                        { name: 'Gram', abbreviation: 'g', requiresQuantity: true },
                        { name: 'Štipka', abbreviation: 'št.', requiresQuantity: false }
                    ]
                }
            ],
            recipes: [
                {
                    ...plain,
                    id: bread.id,
                    name: 'Chlieb',
                    sections: [{ name: null, ingredients: [{ name: 'Soľ', unit: 'Štipka', quantity: null }], method: null }],
                    author: 'peter@example.com',
                    createdAt: '2024-01-01T08:00:00',
                    editor: 'jana@example.com',
                    updatedAt: '2024-03-02T09:00:00'
                },
                {
                    ...plain,
                    id: rice.id,
                    name: 'Ryža',
                    sections: [],
                    author: 'peter@example.com',
                    createdAt: '2024-01-02T08:00:00',
                    editor: 'peter@example.com',
                    updatedAt: '2024-01-02T08:00:00'
                },
                {
                    id: goulash.id,
                    name: 'Guláš',
                    description: 'Nedeľný obed',
                    servings: 4,
                    category: 'Hlavné jedlá',
                    tags: ['Bezmäsité', 'Exotika'],
                    sources: ['https://example.com/gulas', 'Babka'],
                    sections: [
                        {
                            name: 'Mäso',
                            ingredients: [
                                { name: 'Hovädzie mäso', unit: 'Gram', quantity: '500' },
                                { name: 'Cibuľa', unit: 'Gram', quantity: '0.5' }
                            ],
                            method: 'Mäso nakrájame.\n\nOpečieme.'
                        },
                        { name: null, ingredients: [], method: 'Podávame s chlebom.' }
                    ],
                    pictures: [`pictures/${first}.webp`, `pictures/${second}.webp`],
                    relatedRecipes: [rice.id, bread.id],
                    author: 'jana@example.com',
                    createdAt: '2024-03-01T14:05:00',
                    editor: 'jana@example.com',
                    updatedAt: '2024-03-01T14:05:00'
                }
            ]
        });
        expect([...files.keys()].sort()).toEqual(['cookbook.json', `pictures/${first}.webp`, `pictures/${second}.webp`].sort());
        const large = files.get(`pictures/${first}.webp`)!;
        expect(large.compressed).toBe(false);
        expect(await sharp(large.content).metadata()).toMatchObject({ format: 'webp', width: 2048, height: 1024 });
        expect(files.get('cookbook.json')!.compressed).toBe(true);
    });

    it('exports unused Categories, Tags, Unit groups and Units, sorted the Slovak way', async () => {
        const jana = await createAdmin();
        for (const name of ['Dezerty', 'Čaje', 'Cestoviny']) {
            await categoriesService.create(jana, { name });
            await tagsService.create(jana, { name });
        }
        await unitGroupsService.create(jana, { name: 'Objem' });
        const { mass } = await createGram(jana);
        await unitsService.create(jana, { name: 'Dekagram', abbreviation: 'dag', unitGroupId: mass.id, requiresQuantity: true });

        const { cookbook } = await exportBackup(jana);

        expect(cookbook).toMatchObject({
            categories: ['Cestoviny', 'Čaje', 'Dezerty'],
            tags: ['Cestoviny', 'Čaje', 'Dezerty'],
            unitGroups: [
                { name: 'Hmotnosť', units: [{ name: 'Dekagram' }, { name: 'Gram' }] },
                { name: 'Objem', units: [] }
            ],
            recipes: []
        });
    });

    it('leaves out a pending upload', async () => {
        const jana = await createAdmin();
        await upload(jana, await solidPicture(50, 40, 'png'));

        const { files } = await exportBackup(jana);

        expect([...files.keys()]).toEqual(['cookbook.json']);
    });

    it('leaves out a Picture whose file is missing, logs it and exports the rest', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});
        const jana = await createAdmin();
        const soups = await categoriesService.create(jana, { name: 'Polievky' });
        const lost = await upload(jana, await solidPicture(50, 40, 'png'));
        const kept = await upload(jana, await solidPicture(50, 40, 'png'));
        const { id } = await recipesService.create(jana, recipeInput(soups.id, { pictureIds: [lost, kept] }), NOW);
        await loseFiles(lost);

        const { files, cookbook } = await exportBackup(jana);

        expect(cookbook.recipes).toMatchObject([{ id, pictures: [`pictures/${kept}.webp`] }]);
        expect([...files.keys()].sort()).toEqual(['cookbook.json', `pictures/${kept}.webp`]);
        expect(log).toHaveBeenCalledOnce();
        expect(log.mock.calls[0].join(' ')).toContain(lost);
        expect(log.mock.calls[0].join(' ')).toContain(id);
    });

    it('reads the picture files only as the ZIP is downloaded, and leaves out one deleted meanwhile', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const jana = await createAdmin();
        const soups = await categoriesService.create(jana, { name: 'Polievky' });
        const pictureIds: string[] = [];
        for (let index = 0; index < 4; index++) {
            pictureIds.push(await upload(jana, await noisyPicture()));
        }
        await recipesService.create(jana, recipeInput(soups.id, { pictureIds }), NOW);

        const response = await serveBackup(NOW, by(jana));
        // Without a reader, the Export must stop at the first file rather than read ahead.
        await new Promise((resolve) => setTimeout(resolve, 300));
        await loseFiles(pictureIds[3]);
        const { files, cookbook } = await openBackup(response);

        const packed = pictureIds.slice(0, 3).map((id) => `pictures/${id}.webp`);
        expect(cookbook.recipes[0].pictures).toEqual(packed);
        expect([...files.keys()]).toEqual([...packed, 'cookbook.json']);
    });

    it('breaks the download off and logs it when a picture file cannot be read', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});
        const jana = await createAdmin();
        const soups = await categoriesService.create(jana, { name: 'Polievky' });
        const pictureId = await upload(jana, await solidPicture(50, 40, 'png'));
        await recipesService.create(jana, recipeInput(soups.id, { pictureIds: [pictureId] }), NOW);
        const path = join(getEnv().uploadDir, 'pictures', `${pictureId}-large.webp`);
        // A folder in the file's place opens, but reading it fails.
        await rm(path);
        await mkdir(path);

        const response = await serveBackup(NOW, by(jana));

        await expect(response.arrayBuffer()).rejects.toThrow();
        expect(log).toHaveBeenCalledOnce();
    });

    it('stops without logging when the browser gives the download up', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});
        const jana = await createAdmin();
        const soups = await categoriesService.create(jana, { name: 'Polievky' });
        const pictureIds = [await upload(jana, await noisyPicture()), await upload(jana, await noisyPicture())];
        await recipesService.create(jana, recipeInput(soups.id, { pictureIds }), NOW);

        const reader = (await serveBackup(NOW, by(jana))).body!.getReader();
        await reader.read();
        await reader.cancel();
        await new Promise((resolve) => setTimeout(resolve, 100));

        expect(log).not.toHaveBeenCalled();
    });

    it('reads one snapshot: a Recipe saved during the Export cannot refer to something missing from the file', async () => {
        const jana = await createAdmin();
        let started!: Promise<Response>;
        await db.$transaction(
            async (tx) => {
                // Keeps the Export waiting at the Recipes, once it has read the Categories.
                await tx.$executeRaw`LOCK TABLE "Recipe" IN ACCESS EXCLUSIVE MODE`;
                started = serveBackup(NOW, by(jana));
                await vi.waitFor(async () => expect(await connectionsWaitingForLock()).toBe(1), { timeout: 2000, interval: 10 });
                const category = await tx.category.create({ data: { name: 'Polievky' } });
                const time = toDbDateTime(NOW);
                await tx.recipe.create({
                    data: {
                        name: 'Vývar',
                        categoryId: category.id,
                        authorId: jana.id,
                        editorId: jana.id,
                        createdAt: time,
                        updatedAt: time
                    }
                });
            },
            { timeout: 10_000 }
        );

        const { cookbook } = await openBackup(await started);

        expect(cookbook).toMatchObject({ categories: [], recipes: [] });
    });
});
