import {
  BadRequestException,
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  PayloadTooLargeException,
} from '@nestjs/common';
import { catchError, throwError } from 'rxjs';

// multer's "file too large" becomes 413 in Nest; the task wants 400.
// Must be listed BEFORE FileInterceptor so it can catch that error.
@Injectable()
export class FileTooLargeInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler) {
    return next.handle().pipe(
      catchError((error: unknown) =>
        throwError(() =>
          error instanceof PayloadTooLargeException
            ? new BadRequestException('File is larger than 10 MB')
            : error,
        ),
      ),
    );
  }
}
