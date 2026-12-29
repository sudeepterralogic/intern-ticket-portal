import { Logger } from '@nestjs/common';

const logger = new Logger('CORS');

// The websites (origins) allowed to call this API from a browser.
// From .env, comma-separated, no trailing slash:
//   CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
// Read on every request, so it always matches the current .env values.
export function getAllowedOrigins(): string[] {
  const list =
    process.env.CORS_ORIGINS ??
    process.env.FRONTEND_URL ?? // older single-origin setting
    'http://localhost:5173';

  return list
    .split(',')
    .map((origin) => origin.trim())  
    .filter(Boolean);
}

// "Is this origin allowed?" Used by app.enableCors() (HTTP) and the socket gateway.
//   allowed  -> the response gets Access-Control-Allow-Origin: <origin>
//   unknown  -> no such header -> the BROWSER blocks the response
export function checkOrigin(
  origin: string | undefined,
  callback: (err: Error | null, allow?: boolean) => void,
): void {
  // No Origin header = not a web page on another site (Postman, curl, server-to-server).
  // CORS can't protect those anyway; the JWT and role guards still apply.
  if (!origin) {
    callback(null, true);
    return;
  }

  if (getAllowedOrigins().includes(origin)) {
    callback(null, true);
    return;
  }

  // false (not an Error): no "allowed" header, instead of a 500 error
  logger.warn(`Blocked origin: ${origin}`);
  callback(null, false);
}
