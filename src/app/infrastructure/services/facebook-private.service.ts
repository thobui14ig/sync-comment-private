import {
  getBodyComment,
  getHttpAgent,
  handleDataComment,
} from "@common/helper";
import { RedisService } from "@infrastructure/common/redis/redis.service";
import { LoadResource } from "@infrastructure/service.i";
import { HttpService } from "@nestjs/axios";
import { ConfigService } from "@nestjs/config";
import { Injectable } from "@nestjs/common";
import fetch from "node-fetch";
import { firstValueFrom } from "rxjs";

type CookieCredentials = {
  id: number;
  cookie: string;
  fbDtsg: string;
  jazoest: string;
};

@Injectable()
export class FacebookPrivateService {
  constructor(
    private readonly redisService: RedisService,
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
  ) {}

  async getManyComments(postId: string, userId: number, referer: string) {
    const cookieRedis = await this.redisService.get(LoadResource.COOKIE);

    if (!cookieRedis) return [];

    let cookiesByUser: unknown;
    try {
      cookiesByUser = JSON.parse(cookieRedis);
    } catch (error) {
      console.error(
        "[FacebookPrivateService] Invalid cookie data in Redis:",
        error,
      );
      return null;
    }

    let userCookies: unknown;
    if (Array.isArray(cookiesByUser)) {
      userCookies = cookiesByUser.filter(
        (item) =>
          item &&
          typeof item === "object" &&
          String((item as { createdBy?: unknown }).createdBy) ===
            String(userId),
      );
    } else if (cookiesByUser && typeof cookiesByUser === "object") {
      userCookies = (cookiesByUser as Record<string, unknown>)[String(userId)];
    }

    if (!Array.isArray(userCookies)) return [];

    const validCookies = userCookies.filter(
      (item): item is CookieCredentials => {
        if (!item || typeof item !== "object") return false;
        const candidate = item as Partial<CookieCredentials>;
        return (
          typeof candidate.id === "number" &&
          candidate.id > 0 &&
          typeof candidate.cookie === "string" &&
          candidate.cookie.length > 0 &&
          typeof candidate.fbDtsg === "string" &&
          candidate.fbDtsg.length > 0 &&
          typeof candidate.jazoest === "string"
          && candidate.jazoest.length > 0
        );
      },
    );

    if (validCookies.length === 0) return [];

    const cookie =
      validCookies[Math.floor(Math.random() * validCookies.length)];
    if (!cookie) return [];

    const facebookUserId = cookie.cookie.match(/(?:^|;\s*)c_user=(\d+)/)?.[1];
    if (!facebookUserId) return [];

    const proxyRedis = await this.redisService.get(LoadResource.PROXY_CMT);
    if (!proxyRedis) return null;

    let proxies: unknown;
    try {
      proxies = JSON.parse(proxyRedis);
    } catch (error) {
      console.error(
        "[FacebookPrivateService] Invalid proxy data in Redis:",
        error,
      );
      return null;
    }
    if (!Array.isArray(proxies) || proxies.length === 0) return null;

    const encodedPostId = Buffer.from(`feedback:${postId}`, "utf8").toString(
      "base64",
    );
    const body = {
      ...getBodyComment(encodedPostId),
      av: facebookUserId,
      __user: facebookUserId,
      fb_dtsg: cookie.fbDtsg,
      jazoest: cookie.jazoest,
      variables: JSON.stringify({
        commentsIntentToken: "REVERSE_CHRONOLOGICAL_UNFILTERED_INTENT_V1",
        feedLocation: "COMET_MEDIA_VIEWER",
        feedbackSource: 65,
        focusCommentID: null,
        scale: 2,
        useDefaultActor: false,
        id: encodedPostId,
        __relay_internal__pv__CometUFICommentAutoTranslationTyperelayprovider:
          "AUTO_TRANSLATE",
        __relay_internal__pv__IsWorkUserrelayprovider: false,
        __relay_internal__pv__CometUFICommentAvatarStickerAnimatedImagerelayprovider: false,
        __relay_internal__pv__CometUFICommentActionLinksRewriteEnabledrelayprovider: true,
        __relay_internal__pv__CometUFICommentActionLinkStableIDsrelayprovider: false,
      }),
      doc_id: "29103885182587417",
    };

    try {
      const response = await fetch("https://www.facebook.com/api/graphql/", {
        headers: {
          accept: "*/*",
          "accept-language": "en-US,en;q=0.9",
          "content-type": "application/x-www-form-urlencoded",
          priority: "u=1, i",
          "x-asbd-id": "359341",
          "x-fb-friendly-name": "CommentListComponentsRootQuery",
          "x-fb-lsd": body.lsd,
          cookie: cookie.cookie,
          Referer: referer || "https://www.facebook.com/",
        },
        body: new URLSearchParams(body).toString(),
        method: "POST",
      });

      if (!response.ok) {
        throw new Error(
          `Facebook GraphQL request failed with status ${response.status}`,
        );
      }
      const res = (await response.json()) as any;
      const edges =
        res?.data?.node?.comment_rendering_instance_for_feed_location?.comments
          ?.edges;
      if (!Array.isArray(edges)) return [];

      return edges.map((edge) => handleDataComment(edge)).filter(Boolean);
    } catch (error) {
      console.error("[FacebookPrivateService] Comment request failed:", error);
      try {
        const cronJobService = this.configService.get<string>("CRONJOB_SERVICE");
        if (!cronJobService) {
          throw new Error("CRON_JOB_SERVICE is not configured");
        }

        await firstValueFrom(
          this.httpService.post(
            `http://${cronJobService}/cookie/inactive`,
            { cookieId: cookie.id },
          ),
        );
      } catch (deactivationError) {
        console.error(
          "[FacebookPrivateService] Failed to deactivate cookie:",
          deactivationError,
        );
      }
      return null;
    }
  }

  async getOneComment(postId: string, userId: number, referer: string) {
    const comments = await this.getManyComments(postId, userId, referer);
    return comments?.[0] ?? null;
  }
}
