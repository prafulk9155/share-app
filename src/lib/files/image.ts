import sharp from "sharp";

// Refuse decompression bombs: 50 megapixels is plenty for chat images.
const LIMIT_INPUT_PIXELS = 50_000_000;
export const THUMBNAIL_MAX_SIZE = 640;
export const AVATAR_SIZE = 256;

export interface ImageInfo {
  width: number;
  height: number;
}

/** Dimensions as displayed (EXIF orientation applied). */
export async function inspectImage(buffer: Buffer): Promise<ImageInfo | null> {
  try {
    const meta = await sharp(buffer, { limitInputPixels: LIMIT_INPUT_PIXELS, animated: false }).metadata();
    if (!meta.width || !meta.height) return null;
    const rotated = (meta.orientation ?? 1) >= 5;
    return rotated ? { width: meta.height, height: meta.width } : { width: meta.width, height: meta.height };
  } catch {
    return null;
  }
}

/**
 * WebP thumbnail used in the chat timeline, so the full-size original is only
 * fetched when the viewer is opened. Re-encoding also strips EXIF metadata.
 */
export async function createThumbnail(buffer: Buffer): Promise<{ data: Buffer; width: number; height: number }> {
  const { data, info } = await sharp(buffer, { limitInputPixels: LIMIT_INPUT_PIXELS, animated: false })
    .rotate()
    .resize({ width: THUMBNAIL_MAX_SIZE, height: THUMBNAIL_MAX_SIZE, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 78 })
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

export async function processAvatar(buffer: Buffer): Promise<Buffer> {
  return sharp(buffer, { limitInputPixels: LIMIT_INPUT_PIXELS, animated: false })
    .rotate()
    .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: "cover", position: "attention" })
    .webp({ quality: 85 })
    .toBuffer();
}
