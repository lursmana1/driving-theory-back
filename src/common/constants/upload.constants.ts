/**
 * Accepted image types and the extension each is stored with. No SVG: it can
 * carry scripts and the bucket is public.
 */
export const IMAGE_EXTENSIONS = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/avif': '.avif',
} as const;

export type ImageMimetype = keyof typeof IMAGE_EXTENSIONS;

export const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // 5MB

export const FILE_INTERCEPTOR_OPTIONS = {
  limits: { fileSize: MAX_IMAGE_SIZE },
};
