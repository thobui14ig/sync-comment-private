// redis.service.ts
import { Injectable } from '@nestjs/common';
import { InjectRedis } from '@nestjs-modules/ioredis';
import Redis from 'ioredis';

@Injectable()
export class RedisService {
    constructor(@InjectRedis() private readonly redis: Redis) { }

    // async checkAndUpdateKey(newKey: string): Promise<boolean> {
    //     try {
    //         const [linkId, newDateStr] = newKey.split('_');
    //         const newDate = parseInt(newDateStr, 10);

    //         // Lấy timestamp đã lưu
    //         const lastTimestampStr = await this.redis.get(linkId);
    //         const lastTimestamp = lastTimestampStr ? parseInt(lastTimestampStr, 10) : null;

    //         // Nếu đã có timestamp và newDate <= lastTimestamp → comment cũ → bỏ
    //         if (lastTimestamp && newDate <= lastTimestamp) {
    //             return true; // nghĩa là COMMENT ĐÃ TỒN TẠI hoặc CŨ
    //         }

    //         // Ngược lại: comment mới → cập nhật timestamp
    //         await this.redis.set(linkId, newDate.toString());

    //         return false; // comment mới → xử lý
    //     } catch (error) {
    //         this.SLAVEOF();
    //         return false;
    //     }
    // }


    // async SLAVEOF() {
    //     await this.redis.call('SLAVEOF', ['NO', 'ONE']);

    //     return this.clearAll()
    // }

    // async clearAll() {
    //     await this.redis.flushall();
    // }

    rpush(key: string, body) {
        return this.redis.rpush(key, JSON.stringify(body));
    }

    llen(key: string) {
        return this.redis.llen(key);
    }

    lrange(key: string) {
        return this.redis.lrange(key, 0, 199);
    }

    ltrim(key: string) {
        return this.redis.ltrim(key, 200, -1);
    }

    async setNx(key: string, second: number) {
        try {
            const result = await this.redis.set(
                key,
                '1',
                'EX',
                second,
                'NX',
            ); 
            
            if (result === null) {
                return false
            }       
            return true     
        } catch (error) {
            return false   
        }
    }

    get(key: string) {
        return this.redis.get(key);
    }
}
