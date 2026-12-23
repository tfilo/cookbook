import { buffer } from 'node:stream/consumers';
import { fromBufferPromise } from 'yauzl';

/** One file of a ZIP: its content, and whether the ZIP stores it compressed. */
export type ZipEntry = { content: Buffer; compressed: boolean };

/** Every file of the ZIP `zip`, by its path. Fails when the ZIP is broken, incomplete or holds a path twice. */
export async function readZip(zip: Buffer): Promise<Map<string, ZipEntry>> {
    const entries = new Map<string, ZipEntry>();
    const file = await fromBufferPromise(zip);
    for await (const entry of file.eachEntry()) {
        if (entries.has(entry.fileName)) {
            throw new Error(`The ZIP holds ${entry.fileName} twice`);
        }
        entries.set(entry.fileName, {
            content: await buffer(await file.openReadStreamPromise(entry)),
            compressed: entry.compressionMethod !== 0
        });
    }
    return entries;
}
