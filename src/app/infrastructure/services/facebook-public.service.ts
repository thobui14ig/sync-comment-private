import { Injectable } from '@nestjs/common';
import { FacebookBaseService } from './facebook-base.service';
import { HttpService } from '@nestjs/axios';
import { getBodyComment, getHeaderComment, handleDataComment } from '@common/helper';
import { RedisService } from '@infrastructure/common/redis/redis.service';
import { lastValueFrom } from 'rxjs';

@Injectable()
export class FacebookPublicService extends FacebookBaseService {
  private readonly fbUrl = 'https://www.facebook.com';
  private readonly fbGraphql = 'https://www.facebook.com/api/graphql';

  constructor(
    httpService: HttpService,
    redisService: RedisService
  ) {
    super(httpService, redisService);
  }

  /** Encode postId thành dạng GraphQL */
  private encodePostId(postId: string): string {
    return Buffer.from(`feedback:${postId}`, 'utf8').toString('base64');
  }

  /** Tách phần xử lý lỗi FB block */
  private async handleFbBlock(response: any, proxy: any) {
    const code = response?.data?.errors?.[0]?.code;
    if (code === 1675004) {
      // await this.proxyRepository.updateProxyFbBlock(proxy);
    }
  }

  /** Parse dữ liệu FB trả về dạng string hoặc json */
  private parseEdges(raw: any) {
    if (!raw) return null;

    const getEdges = (data: any) =>
      data?.node
        ?.comment_rendering_instance_for_feed_location
        ?.comments?.edges;

    // Khi FB trả về dạng JSON object
    let edges = getEdges(raw.data);
    if (Array.isArray(edges)) return edges;

    // Khi trả về text/plain → parse thủ công
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw.trim().split('\n')[0]);
        edges = getEdges(parsed);
        return Array.isArray(edges) ? edges : null;
      } catch {
        return null;
      }
    }

    return null;
  }

  /** Core request */
  private async fetchRawEdges(postId: string) {
    const encodedPostId = this.encodePostId(postId);

    const proxyAgent = await this.getProxyAgent();
    if (!proxyAgent) return null;

    const { proxy, httpsAgent } = proxyAgent;

    const headers = getHeaderComment(this.fbUrl);
    const body = getBodyComment(encodedPostId);

    try {
      // const start = Date.now();
      const res = await this.postRequest(this.fbGraphql, body, headers, httpsAgent);


      await this.handleFbBlock(res, proxy);

      const result = this.parseEdges(res.data);
      // const end = Date.now();
      // const duration = (end - start) / 1000;
      // if (duration >= 20) {
      //   this.insertProxyLow({ proxy, duration })
      // }
      return result
    } catch (err) {
      // console.error('[FacebookPublicService] fetch error:', err?.message);
      return null;
    }
  }

  /** Trả về 1 comment */
  async getOneComment(postId: string) {
    const edges = await this.fetchRawEdges(postId);
    if (!edges || edges.length === 0) return null;
    if (postId == "122103214401092454") {
      console.log(handleDataComment(edges[0]))
    }
    return handleDataComment(edges[0]) ?? null;
  }

  /** Trả về tất cả comment */
  async getManyComments(postId: string) {
    const edges = await this.fetchRawEdges(postId);
    if (!edges || edges.length === 0) return [];
    return edges.map(e => handleDataComment(e)).filter(Boolean);
  }

  // async insertProxyLow(data: { proxy: any, duration: number }) {
  //   try {
  //     return await lastValueFrom(this.httpService.post(`https://${process.env.BACKEND_SERVICE}/api/proxy-low`, data));
  //   } catch (error) {}
  // }
}
