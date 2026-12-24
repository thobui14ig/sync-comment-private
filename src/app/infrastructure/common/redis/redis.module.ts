import { Global, Module } from '@nestjs/common';
import { RedisModule as NestRedisModule, RedisModuleOptions } from '@nestjs-modules/ioredis';
import { RedisService } from './redis.service';
import { RedisOptions } from 'ioredis';
import { ConfigModule, ConfigService } from '@nestjs/config';

@Global()
@Module({
    imports: [
        NestRedisModule.forRootAsync({
            imports: [ConfigModule],
            inject: [ConfigService],
            useFactory: async (configService: ConfigService): Promise<RedisModuleOptions> => ({
                type: configService.get<string>('REDIS_TYPE', 'single') as 'single',
                options: {
                    host: configService.get<string>('REDIS_HOST', 'redis'),
                    port: Number(configService.get<string>('REDIS_PORT', '6379')),
                    enableReadyCheck: true,
                    maxRetriesPerRequest: null,
                    retryStrategy(times) {
                        if (times > 10) {
                        return null; 
                        }
                        return Math.min(times * 200, 2000);
                    },
                    reconnectOnError(err) {
                        const msg = err.message || '';
                        if (msg.includes('READONLY')) {
                        return false; 
                        }
                        return true;
                    },
                } as RedisOptions,
            }),
        }),
    ],
    providers: [RedisService],
    exports: [RedisService],
})
export class RedisModule { }
