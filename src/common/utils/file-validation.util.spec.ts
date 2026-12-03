import { BadRequestException } from '@nestjs/common';
import { detectImageType, validateImageFile } from './file-validation.util';

const pad = (head: string) =>
  Buffer.concat([Buffer.from(head, 'latin1'), Buffer.alloc(16)]);

const file = (buffer: Buffer, mimetype: string) =>
  ({ buffer, mimetype, originalname: 'x.html' }) as Express.Multer.File;

describe('detectImageType', () => {
  it.each([
    ['image/jpeg', '\xff\xd8\xff\xe0'],
    ['image/png', '\x89PNG\r\n\x1a\n'],
    ['image/gif', 'GIF89a'],
    ['image/webp', 'RIFF\x00\x00\x00\x00WEBP'],
    ['image/avif', '\x00\x00\x00\x1cftypavif'],
  ])('%s', (type, head) => {
    expect(detectImageType(pad(head))).toBe(type);
  });

  it.each([
    ['svg', '<svg xmlns="http://www.w3.org/2000/svg">'],
    ['html', '<!doctype html><script>'],
    ['heic', '\x00\x00\x00\x1cftypheic'],
    ['wav', 'RIFF\x00\x00\x00\x00WAVE'],
  ])('%s is not accepted', (_l, head) => {
    expect(detectImageType(pad(head))).toBeNull();
  });

  it('an empty file is not accepted', () => {
    expect(detectImageType(Buffer.alloc(0))).toBeNull();
  });
});

describe('validateImageFile', () => {
  it('rejects HTML sent as image/png', () => {
    expect(() =>
      validateImageFile(file(pad('<!doctype html>'), 'image/png'), true),
    ).toThrow(BadRequestException);
  });

  it('uses the real type, not the one the client sent', () => {
    const f = file(pad('GIF89a'), 'text/html');
    validateImageFile(f, true);
    expect(f.mimetype).toBe('image/gif');
  });

  it('a missing file is an error only when required', () => {
    expect(() => validateImageFile(undefined, false)).not.toThrow();
    expect(() => validateImageFile(undefined, true)).toThrow(
      BadRequestException,
    );
  });
});
