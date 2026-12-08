import { open, unlink } from 'fs/promises';

export type ImageKind = 'png' | 'jpg' | 'webp';

/** Detecta el tipo real por los primeros bytes (el mimetype que envía el cliente no es confiable). */
export function detectImage(head: Buffer): ImageKind | null {
  if (head.length >= 8 && head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'jpg';
  if (head.length >= 12 && head.subarray(0, 4).toString('ascii') === 'RIFF' && head.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
  return null;
}

export const MIME: Record<ImageKind, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

/** Lee la cabecera del archivo en disco y devuelve el tipo real, o null si no es una imagen válida. */
export async function sniffFile(path: string): Promise<ImageKind | null> {
  const fh = await open(path, 'r');
  try {
    const buf = Buffer.alloc(12);
    const { bytesRead } = await fh.read(buf, 0, 12, 0);
    return detectImage(buf.subarray(0, bytesRead));
  } finally {
    await fh.close();
  }
}

export const removeQuietly = (path: string | null | undefined) => (path ? unlink(path).catch(() => undefined) : Promise.resolve());
