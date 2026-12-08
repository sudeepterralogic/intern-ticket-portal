// Same rules as the backend (nest-basics/src/tickets/attachment-rules.ts).
// Checking here gives an instant message; the backend still checks again.

export const ALLOWED_EXTENSIONS = [".jpg", ".jpeg", ".png", ".pdf", ".mp4"];
export const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

// For <input accept="...">: the file picker only shows these types
export const ACCEPT = ALLOWED_EXTENSIONS.join(",");

// null = OK, otherwise the problem to show
export function checkFile(file: File): string | null {
  const dot = file.name.lastIndexOf(".");
  const ext = dot === -1 ? "" : file.name.slice(dot).toLowerCase();

  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    return `${file.name}: only JPG, PNG, PDF and MP4 files are allowed`;
  }
  if (file.size > MAX_FILE_SIZE) {
    return `${file.name}: is larger than 10 MB`;
  }
  return null;
}

// 245678 -> "240 KB", 3145728 -> "3.0 MB"
export function formatSize(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
