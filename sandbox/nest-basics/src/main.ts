import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';

import { AppModule } from './app.module.js';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor.js';
import { StripSecretsInterceptor } from './common/interceptors/strip-secrets.interceptor.js';
import { checkOrigin } from './common/cors.js';
import type { TimedRequest } from './common/http-error.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // helmet: adds security headers to every response (nosniff, no iframes
  // from other sites, CSP, HSTS...) and removes "X-Powered-By: Express".
  // crossOriginResourcePolicy 'cross-origin': the frontend runs on another
  // origin (port 5173) and must still be able to load files from this API.
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  // Note the time each request arrives, so the logs can show its duration
  // (even for requests rejected by a guard before the interceptor runs)
  app.use((req: TimedRequest, _res: unknown, next: () => void) => {
    req.startTime = Date.now();
    next();
  });

  // Reads cookies into req.cookies (needed for the refresh_token cookie)
  app.use(cookieParser());

  app.setGlobalPrefix('api');

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  // Same error shape for every error; 500s never leak a stack trace
  app.useGlobalFilters(new AllExceptionsFilter());

  // StripSecretsInterceptor: removes any `password` field from every response
  // LoggingInterceptor: logs method, URL, status and time in ms for every request
  app.useGlobalInterceptors(
    new StripSecretsInterceptor(),
    new LoggingInterceptor(),
  );

  // CORS allow-list from .env (CORS_ORIGINS). Unknown origins get no
  // Access-Control-Allow-Origin header, so the browser blocks them.
  // credentials: true lets the browser send/receive the refresh cookie.
  // With credentials, each origin must be an exact URL (not "*").
  app.enableCors({
    origin: checkOrigin,
    credentials: true,
  });

  const port = Number(process.env.PORT) || 3000;

  await app.listen(port);

  console.log(`Server running at http://localhost:${port}/api`);
}

bootstrap();