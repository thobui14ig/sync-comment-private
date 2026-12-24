import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { getHttpAgent } from '@common/helper';
import { RedisService } from '@infrastructure/common/redis/redis.service';
import { LoadResource } from '@infrastructure/service.i';

export abstract class FacebookBaseService {
  constructor(
    public httpService: HttpService,
    public redisService: RedisService
  ) {}

  /** lấy proxy và httpsAgent */
  protected async getProxyAgent() {
    const dataRedis = await this.redisService.get(LoadResource.PROXY_CMT)
    let proxy = null
    if (dataRedis) {
      const proxies = JSON.parse(dataRedis)
      const randomIndex = Math.floor(Math.random() * proxies?.length);
      proxy = proxies[randomIndex];
    } else {
      proxy = []
    }

    if (!proxy) return null;
    const httpsAgent = getHttpAgent(proxy);
    return { proxy, httpsAgent };
  }

  /** Wrapper request POST */
  protected async postRequest(
    url: string,
    body: any,
    headers: any,
    httpsAgent: any,
  ) {
    const controller = new AbortController();

    const timer = setTimeout(() => {
      // console.log('ABORT REQUEST');
      controller.abort();
    }, 10000);

    try {
      const response = await firstValueFrom(
        this.httpService.post(url, body, {
          headers,
          httpsAgent,
          timeout: 10000,
          signal: controller.signal,
        }),
      );


      return response;
    } catch (error) {
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Wrapper request GET */
  // protected async getRequest(url: string, params: any, headers: any, httpsAgent: any) {
  //   return firstValueFrom(
  //     this.httpService.get(url, { params, headers, httpsAgent })
  //   );
  // }
}
