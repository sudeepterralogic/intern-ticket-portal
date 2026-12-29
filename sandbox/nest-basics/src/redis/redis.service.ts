import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';

// A small wrapper around Redis that NEVER throws.
// If Redis is down:  get() -> null ("not in the cache"),
//                    set() / del() -> do nothing.
// So the app keeps working (just without the cache).
@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger('Redis');
  private readonly client: Redis;
  private down = false; // log "not reachable" once, not on every retry

  constructor(config: ConfigService) {
    this.client = new Redis(
      config.get<string>('REDIS_URL') ?? 'redis://localhost:6379',
      {
        enableOfflineQueue: false, // Redis down -> fail AT ONCE (don't make the user wait)
        maxRetriesPerRequest: 1,
        connectTimeout: 2000,
        retryStrategy: () => 5000, // keep trying to reconnect every 5 s
      },
    );

    this.client.on('ready', () => {
      this.down = false;
      this.logger.log('Redis connected');
    });

    this.client.on('error', (error: Error) => {
      if (!this.down) {
        this.down = true;
        this.logger.warn(
          `Redis not reachable (${error.message}) - working without cache`,
        );
      }
    });
  }

  // The saved text, or null if it is not there (or Redis is down)
  async get(key: string): Promise<string | null> {
    try {
      return await this.client.get(key);
    } catch {
      return null;
    }
  }

  // Save text that Redis deletes by itself after `seconds` (EX = expire)
  async set(key: string, value: string, seconds: number): Promise<void> {
    try {
      await this.client.set(key, value, 'EX', seconds);
    } catch {
      // Redis down: skip caching
    }
  }

  async del(key: string): Promise<void> {
    try {
      await this.client.del(key);
    } catch {
      // Redis down: nothing to clear
    }
  }

  // Counter for rate limiting: add 1 to `key` and return the new count
  // and how many ms are left before Redis deletes the key.
  // The first hit starts the clock (`ttlMs`), so the count resets by itself.
  // null = Redis is down (the caller decides what to do).
  async hit(
    key: string,
    ttlMs: number,
  ): Promise<{ count: number; msLeft: number } | null> {
    try {
      const count = await this.client.incr(key); // 1, 2, 3...
      let msLeft = await this.client.pttl(key); // -1 = key has no expiry yet

      if (count === 1 || msLeft < 0) {
        await this.client.pexpire(key, ttlMs);
        msLeft = ttlMs;
      }

      return { count, msLeft };
    } catch {
      return null;
    }
  }

  // Delete EVERY key that starts with `prefix:` (e.g. all saved dashboard ranges).
  // SCAN walks the keys in small batches, so Redis is never blocked.
  async delByPrefix(prefix: string): Promise<void> {
    try {
      let cursor = '0';
      do {
        const [next, keys] = await this.client.scan(cursor, 'MATCH', `${prefix}:*`, 'COUNT', 100);
        if (keys.length > 0) await this.client.del(...keys);
        cursor = next;
      } while (cursor !== '0');
    } catch {
      // Redis down: nothing to clear
    }
  }

  onModuleDestroy() {
    this.client.disconnect();
  }
}
