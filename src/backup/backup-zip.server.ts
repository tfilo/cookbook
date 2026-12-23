// Reads the ZIP of a Backup from a file on disk, one entry at a time. The ZIP is not trusted: its names are only ever
// compared, never used as paths, and limits count the bytes actually unpacked, whatever sizes it states.
import { open, type FileHandle } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { crc32 } from 'node:zlib';
import { fromRandomAccessReaderPromise, getFileNameLowLevel, RandomAccessReader, type Entry, type ZipFile } from 'yauzl';

export const COOKBOOK_FILE = 'cookbook.json';
export const PICTURES_FOLDER = 'pictures/';

/** How many bytes of the ZIP are read at a time. */
const CHUNK_BYTES = 64 * 1024;

/**
 * Why a file could not be read: it is broken, it is encrypted, it unpacks to more than its own limit, or all files read
 * so far unpack to more than the limit for the whole Backup.
 */
export type UnreadableReason = 'DAMAGED' | 'ENCRYPTED' | 'TOO_LARGE' | 'BACKUP_TOO_LARGE';

export class UnreadableZipError extends Error {
    readonly reason: UnreadableReason;

    constructor(reason: UnreadableReason, cause?: unknown) {
        super(`The ZIP cannot be read: ${reason}`, { cause });
        this.name = 'UnreadableZipError';
        this.reason = reason;
    }
}

/** `error` as an UnreadableZipError, unless the disk failed: that is no fault of the ZIP, so it is thrown as it is. */
function unreadable(error: unknown): UnreadableZipError {
    if (error instanceof UnreadableZipError) {
        return error;
    }
    if (error instanceof Error && 'syscall' in error) {
        throw error;
    }
    return new UnreadableZipError('DAMAGED', error);
}

async function* readRange(file: FileHandle, start: number, end: number): AsyncGenerator<Buffer> {
    for (let position = start; position < end;) {
        const { bytesRead, buffer } = await file.read(Buffer.allocUnsafe(Math.min(CHUNK_BYTES, end - position)), { position });
        if (bytesRead === 0) {
            return;
        }
        position += bytesRead;
        yield buffer.subarray(0, bytesRead);
    }
}

/**
 * Reads the ZIP for yauzl. Its own reader for files passes the offsets a ZIP states straight to the file system, and an
 * impossible one throws where nothing can catch it, which would stop the whole server. This one checks them first.
 */
class CheckedReader extends RandomAccessReader {
    readonly #file: FileHandle;
    readonly #size: number;

    constructor(file: FileHandle, size: number) {
        super();
        this.#file = file;
        this.#size = size;
    }

    override read(
        buffer: Buffer,
        offset: number,
        length: number,
        position: number,
        callback: (error: Error | null, bytesRead?: number) => void
    ) {
        if (!Number.isSafeInteger(position) || position < 0 || position + length > this.#size) {
            setImmediate(() => callback(new Error(`The ZIP refers to bytes outside the file, at ${position}`)));
            return;
        }
        this.#file.read(buffer, offset, length, position).then(
            ({ bytesRead }) => callback(null, bytesRead),
            (error: Error) => callback(error)
        );
    }

    override _readStreamForRange(start: number, end: number): Readable {
        return Readable.from(readRange(this.#file, start, end), { objectMode: false });
    }
}

/** An open Backup ZIP: cookbook.json and the files under `pictures/`. Folders and anything else in it are left out. */
export class BackupZip {
    /** The files by name; a name the ZIP holds more than once has its first file here and is in `repeated`. */
    readonly #entries = new Map<string, Entry>();
    readonly repeated = new Set<string>();
    readonly #zip: ZipFile;
    readonly #file: FileHandle;
    /** How many more bytes may be unpacked. */
    #bytesLeft: number;

    private constructor(zip: ZipFile, file: FileHandle, maxBytes: number) {
        this.#zip = zip;
        this.#file = file;
        this.#bytesLeft = maxBytes;
        // eachEntry reports every error that matters; without a listener, any other would stop the server.
        zip.on('error', () => {});
    }

    /**
     * Opens the ZIP at `path`, from which at most `maxBytes` may be unpacked in all. Throws an UnreadableZipError when it
     * is not a ZIP or its list of files is broken. Close it when done.
     */
    static async open(path: string, maxBytes: number): Promise<BackupZip> {
        const file = await open(path);
        try {
            const { size } = await file.stat();
            const zip = await fromRandomAccessReaderPromise(new CheckedReader(file, size), size, {
                autoClose: false,
                // Names are decoded below: yauzl would refuse the whole ZIP for one such as `../x`, which is only ignored.
                decodeStrings: false
            });
            const backup = new BackupZip(zip, file, maxBytes);
            await backup.#readEntries();
            return backup;
        } catch (error) {
            await file.close();
            throw unreadable(error);
        }
    }

    async #readEntries(): Promise<void> {
        for await (const entry of this.#zip.eachEntry()) {
            const name = getFileNameLowLevel(entry.generalPurposeBitFlag, entry.fileNameRaw, entry.extraFields, false);
            if (name !== COOKBOOK_FILE && !(name.startsWith(PICTURES_FOLDER) && !name.endsWith('/'))) {
                continue;
            }
            if (this.#entries.has(name)) {
                this.repeated.add(name);
            } else {
                this.#entries.set(name, entry);
            }
        }
    }

    has(name: string): boolean {
        return this.#entries.has(name);
    }

    /** The names of the files under `pictures/`. */
    get pictures(): string[] {
        return [...this.#entries.keys()].filter((name) => name !== COOKBOOK_FILE);
    }

    /**
     * The content of the file `name`, which the ZIP must have, of at most `limit` bytes. Throws an UnreadableZipError as
     * soon as the file unpacks to more, or when it is encrypted or damaged.
     */
    async read(name: string, limit: number): Promise<Buffer> {
        const entry = this.#entries.get(name);
        if (!entry) {
            throw new Error(`The ZIP has no file ${name}`);
        }
        if (entry.isEncrypted()) {
            throw new UnreadableZipError('ENCRYPTED');
        }
        const chunks: Buffer[] = [];
        let size = 0;
        let checksum = 0;
        try {
            // Leaving the loop early destroys the stream, so nothing more is unpacked.
            for await (const chunk of (await this.#zip.openReadStreamPromise(entry)) as AsyncIterable<Buffer>) {
                size += chunk.length;
                this.#bytesLeft -= chunk.length;
                if (this.#bytesLeft < 0) {
                    throw new UnreadableZipError('BACKUP_TOO_LARGE');
                }
                if (size > limit) {
                    throw new UnreadableZipError('TOO_LARGE');
                }
                checksum = crc32(chunk, checksum);
                chunks.push(chunk);
            }
        } catch (error) {
            throw unreadable(error);
        }
        // yauzl does not check it, and a picture with a few wrong bytes may still open.
        if (checksum !== entry.crc32) {
            throw new UnreadableZipError('DAMAGED');
        }
        return Buffer.concat(chunks, size);
    }

    async close(): Promise<void> {
        await this.#file.close();
    }
}
