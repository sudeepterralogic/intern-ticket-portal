import { Logger } from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';

import { RedisService } from '../../redis/redis.service.js';

// What increment() must return (the package doesn't export this type)
type ThrottlerStorageRecord = Awaited<ReturnType<ThrottlerStorage['increment']>>;

// Where ThrottlerGuard keeps its counts: in Redis, not in the app's memory.
// So the count is shared by every copy of the backend and survives a restart.
//
// Redis key: throttle:<name>:<key>   (key = a hash of the route + the caller's IP)
// The key expires after `ttl`, so the count starts again at 0 by itself.
export class RedisThrottlerStorage implements ThrottlerStorage {
  private readonly logger = new Logger('Throttler');

  constructor(private readonly redis: RedisService) {}

  async increment(
    key: string,
    ttl: number, // ms (60 000 = 1 minute)
    limit: number,
    _blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const result = await this.redis.hit(`throttle:${throttlerName}:${key}`, ttl);

    // Redis down -> let the request through ("fail open"), the same rule as
    // the dashboard cache: the app keeps working, just without the limit.
    if (!result) {
      this.logger.warn('Redis down - login rate limit is off');
      return { totalHits: 0, timeToExpire: 0, isBlocked: false, timeToBlockExpire: 0 };
    }

    const secondsLeft = Math.ceil(result.msLeft / 1000);
    const isBlocked = result.count > limit; // 6th try with limit 5 -> blocked

    return {
      totalHits: result.count,
      timeToExpire: secondsLeft, // seconds, like the built-in storage
      isBlocked,
      timeToBlockExpire: isBlocked ? secondsLeft : 0, // -> Retry-After header
    };
  }
}
