import { BadRequestException } from '@nestjs/common';
import type { ImageMimetype } from '../constants/upload.constants.js';

const ERROR_MESSAGE =
  'Unsupported file type. Use JPEG, PNG, WebP, GIF, or AVIF.';

/** The image type by the file's first bytes; null when it is none we accept. */
export function detectImageType(buffer: Buffer): ImageMimetype | null {
  const ascii = (from: number, to: number) =>
    buffer.toString('latin1', from, to);

  if (buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (ascii(0, 8) === '\x89PNG\r\n\x1a\n') return 'image/png';
  if (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a') return 'image/gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (ascii(4, 8) === 'ftyp' && /^avi[fs]$/.test(ascii(8, 12))) {
    return 'image/avif';
  }
  return null;
}

/**
 * Checks the content, not the type or name the client sent, and replaces
 * `file.mimetype` with the real type (used for the S3 key and Content-Type).
 */
export function validateImageFile(
  file: Express.Multer.File | undefined,
  required: boolean,
): void {
  if (!file) {
    if (required) throw new BadRequestException('Image file is required');
    return;
  }
  const type = detectImageType(file.buffer);
  if (!type) throw new BadRequestException(ERROR_MESSAGE);
  file.mimetype = type;
}
