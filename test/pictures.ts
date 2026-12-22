import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { getEnv } from '../src/config/env.server';

export type PictureFormat = 'png' | 'jpeg' | 'webp' | 'gif' | 'tiff' | 'avif';

/** A picture of one colour, `width` × `height` pixels. A different `red` makes a different picture, so a mix-up shows. */
export function solidPicture(width: number, height: number, format: PictureFormat, red = 30): Promise<Buffer> {
    return sharp({ create: { width, height, channels: 3, background: { r: red, g: 120, b: 200 } } })
        .toFormat(format)
        .toBuffer();
}

/** A file as the browser uploads it. */
export function asUpload(file: Buffer): Blob {
    return new Blob([new Uint8Array(file)]);
}

/** The names of every picture file stored under UPLOAD_DIR, sorted. */
export async function storedPictureFiles(): Promise<string[]> {
    try {
        return (await readdir(join(getEnv().uploadDir, 'pictures'))).sort();
    } catch {
        return [];
    }
}
