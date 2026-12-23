import { buffer } from 'node:stream/consumers';
import { crc32, deflateRawSync } from 'node:zlib';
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

/** A file to put in a ZIP by buildZip. What is not given is true to its content. */
export type FileToZip = {
    name: string;
    content: Buffer | string;
    /** Stored as it is unless given. */
    compress?: boolean;
    /** Marks the file as encrypted, without encrypting it. */
    encrypted?: boolean;
    /** The unpacked size the ZIP states. */
    statedSize?: number;
    /** Changes a byte of the content after its checksum was made. */
    corrupt?: boolean;
};

/**
 * A ZIP of `files`, byte by byte, so a test can put in what no ZIP tool writes: false sizes, wrong checksums, the same
 * name twice or names such as `../x`.
 */
export function buildZip(files: FileToZip[]): Buffer {
    const locals: Buffer[] = [];
    const directory: Buffer[] = [];
    let offset = 0;
    for (const { name, content, compress = false, encrypted = false, statedSize, corrupt = false } of files) {
        const original = Buffer.from(content);
        const data = Buffer.from(compress ? deflateRawSync(original) : original);
        if (corrupt) {
            data[data.length >> 1] ^= 1;
        }
        const nameBytes = Buffer.from(name);
        // The fields both headers share, from "version needed to extract" to the length of the extra field.
        const shared = Buffer.alloc(26);
        shared.writeUInt16LE(20, 0);
        // Bit 11: the name is UTF-8.
        shared.writeUInt16LE(0x800 | (encrypted ? 1 : 0), 2);
        shared.writeUInt16LE(compress ? 8 : 0, 4);
        shared.writeUInt32LE(crc32(original), 10);
        shared.writeUInt32LE(data.length, 14);
        shared.writeUInt32LE(statedSize ?? original.length, 18);
        shared.writeUInt16LE(nameBytes.length, 22);
        const local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), shared, nameBytes, data]);
        const rest = Buffer.alloc(14);
        rest.writeUInt32LE(offset, 10);
        directory.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x00', 'latin1'), shared, rest, nameBytes]));
        locals.push(local);
        offset += local.length;
    }
    const end = Buffer.alloc(22);
    end.write('PK\x05\x06', 'latin1');
    end.writeUInt16LE(files.length, 8);
    end.writeUInt16LE(files.length, 10);
    end.writeUInt32LE(Buffer.concat(directory).length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...locals, ...directory, end]);
}
