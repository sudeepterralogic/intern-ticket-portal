import { extname, join } from 'node:path';

// Folder where uploaded files are saved.
// It is NOT public: files are only served through GET /api/attachments/:id.
export const UPLOAD_DIR = join(process.cwd(), 'uploads');

// 10 MB in bytes
export const MAX_FILE_SIZE = 10 * 1024 * 1024;

// Allowed extension -> the file type (MIME type) it must have
const ALLOWED_TYPES: Record<string, string[]> = {
  '.jpg': ['image/jpeg'],
  '.jpeg': ['image/jpeg'],
  '.png': ['image/png'],
  '.pdf': ['application/pdf'],
  '.mp4': ['video/mp4'],
};

// true only if BOTH the extension and the type are on the list.
// (Renaming "setup.exe" to "setup.jpg" is not enough: its type is still wrong.)
export function isAllowedFile(originalName: string, mimeType: string): boolean {
  const ext = extname(originalName).toLowerCase();
  return Object.hasOwn(ALLOWED_TYPES, ext) && ALLOWED_TYPES[ext].includes(mimeType);
}
