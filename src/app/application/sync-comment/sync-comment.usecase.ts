import { GetCommentPublicUseCase } from "@application/get-comment-public/get-comment-public";
import { delay, extractPhoneNumber, groupPostsByType } from "@common/helper";
import { CommentEntity } from "@domain/entities/comment.entity";
import { LinkEntity } from "@domain/entities/links.entity";
import { RedisService } from "@infrastructure/common/redis/redis.service";
import { InjectQueue } from "@nestjs/bull";
import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Cron, CronExpression } from "@nestjs/schedule";
import { Queue } from "bull";
import * as puppeteer from "puppeteer";
import { KEY_HANDLE_QUEUE, KEY_QUEUE } from "./sync-comment-usecase.i";

const KEY_GET_COMMENT = "share-link:execute-comment";
const KEY_GET_COMMENT_PRIVATE = "share-link:execute-comment-user-private";
const FACEBOOK_COMMENT_POLL_INTERVAL = 2_000;
type ScrapedComment = {
  commentId: string | null;
  commentIdEncoded: string;
  userId: string | null;
  username: string | null;
  profileUrl: string;
  author: string;
  time: string;
  message: string;
};

export function formatFacebookTimeUtc(value: string) {
  const vietnameseMatch = value.match(
    /(?:(?:Thứ\s+(?:Hai|Ba|Tư|Năm|Sáu|Bảy)|Chủ Nhật)\s*,\s*)?(\d{1,2})\s+Tháng\s+(\d{1,2}),\s*(\d{4})\s+lúc\s+(\d{1,2}):(\d{2})/i,
  );
  const englishMonthDayMatch = value.match(
    /(?:(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s*,\s*)?(?:([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})|(\d{1,2})\s+([A-Za-z]+),?\s+(\d{4}))\s+(?:lúc|at)\s+(\d{1,2}):(\d{2})/i,
  );
  let utcDate: Date;
  if (vietnameseMatch) {
    const [, day, month, year, hour, minute] = vietnameseMatch;
    utcDate = new Date(
      Date.UTC(
        Number(year),
        Number(month) - 1,
        Number(day),
        Number(hour) - 7,
        Number(minute),
      ),
    );
  } else if (englishMonthDayMatch) {
    const englishMonths: Record<string, number> = {
      january: 1,
      february: 2,
      march: 3,
      april: 4,
      may: 5,
      june: 6,
      july: 7,
      august: 8,
      september: 9,
      october: 10,
      november: 11,
      december: 12,
    };
    const [, monthNameFirst, dayFirst, yearFirst, dayLast, monthNameLast, yearLast, hour, minute] =
      englishMonthDayMatch;
    const monthName = (monthNameFirst || monthNameLast || "").toLowerCase();
    const month = englishMonths[monthName];
    const day = Number(dayFirst || dayLast);
    const year = Number(yearFirst || yearLast);

    if (!month) return null;
    utcDate = new Date(
      Date.UTC(year, month - 1, day, Number(hour) - 7, Number(minute)),
    );
  } else {
    const relativeTime = value.match(
      /(\d+)\s*(giây|phút|giờ|ngày|tuần|tháng|năm|seconds?|minutes?|hours?|days?|weeks?|months?|years?)\s*(?:trước|ago)?/i,
    );
    if (!relativeTime) return null;

    const amount = Number(relativeTime[1]);
    const unit = relativeTime[2].toLowerCase();
    utcDate = new Date();
    if (/giây|second/.test(unit))
      utcDate.setUTCSeconds(utcDate.getUTCSeconds() - amount);
    else if (/phút|minute/.test(unit))
      utcDate.setUTCMinutes(utcDate.getUTCMinutes() - amount);
    else if (/giờ|hour/.test(unit))
      utcDate.setUTCHours(utcDate.getUTCHours() - amount);
    else if (/ngày|day/.test(unit))
      utcDate.setUTCDate(utcDate.getUTCDate() - amount);
    else if (/tuần|week/.test(unit))
      utcDate.setUTCDate(utcDate.getUTCDate() - amount * 7);
    else if (/tháng|month/.test(unit))
      utcDate.setUTCMonth(utcDate.getUTCMonth() - amount);
    else utcDate.setUTCFullYear(utcDate.getUTCFullYear() - amount);
  }

  const pad = (part: number) => String(part).padStart(2, "0");

  return `${utcDate.getUTCFullYear()}-${pad(utcDate.getUTCMonth() + 1)}-${pad(
    utcDate.getUTCDate(),
  )} ${pad(utcDate.getUTCHours())}:${pad(utcDate.getUTCMinutes())}:00`;
}

@Injectable()
export class SyncCommentUseCase {
  linksPublic: LinkEntity[] = [];
  linksPrivate: LinkEntity[] = [];
  isRunning = false;
  speed = 0;
  private readonly publicWorkers = new Map<number, symbol>();
  private readonly privateWorkers = new Map<number, symbol>();
  private readonly queuedCommentIds = new Map<
    number,
    { postId: string | null; ids: Set<string> }
  >();
  private readonly queuedPrivateCommentIds = new Map<
    number,
    { postId: string | null; ids: Set<string> }
  >();

  constructor(
    private configService: ConfigService,
    private redisService: RedisService,
    private getCommentPulic: GetCommentPublicUseCase,
    @InjectQueue(KEY_QUEUE.COMMENT) private queue: Queue,
  ) {}

  @Cron(CronExpression.EVERY_5_SECONDS)
  async startMonitoring() {
    if (this.isRunning) return;
    this.isRunning = true;

    try {
      const [privateLinksSchedule] = await Promise.all([
        this.getLinkSchedule(KEY_GET_COMMENT_PRIVATE),
      ]);
      this.handleStartMonitoringPrivate(privateLinksSchedule);
    } catch (error) {
      console.log(error);
    } finally {
      this.isRunning = false;
    }
  }

  handleStartMonitoringPrivate(links: LinkEntity[]) {
    const currentLinksById = new Map(
      this.linksPrivate.map((item) => [item.id, item]),
    );
    const updatedLinks = links.map((link) => {
      const currentLink = currentLinksById.get(link.id);
      if (!currentLink) return link;

      currentLink.delayTime = link.delayTime;
      currentLink.postId = link.postId;
      currentLink.postIdV1 = link.postIdV1;
      currentLink.userId = link.userId;
      currentLink.linkUrl = link.linkUrl;
      return currentLink;
    });

    const nextIds = new Set(links.map((item) => item.id));
    for (const linkId of this.privateWorkers.keys()) {
      if (!nextIds.has(linkId)) this.privateWorkers.delete(linkId);
    }

    this.linksPrivate = updatedLinks;
    for (const link of updatedLinks) {
      if (this.privateWorkers.has(link.id)) continue;
      const workerToken = Symbol();
      this.privateWorkers.set(link.id, workerToken);
      void this.processLinkPrivate(link.id, workerToken)
        .catch((error) =>
          console.log("Error while monitoring private links.", error),
        )
        .finally(() => {
          if (this.privateWorkers.get(link.id) === workerToken) {
            this.privateWorkers.delete(link.id);
          }
        });
    }
  }

  async processLinkPrivate(linkId: number, workerToken: symbol) {
    let browser: puppeteer.Browser | undefined;

    try {
      const link = this.linksPrivate.find((item) => item.id === linkId);
      if (!link) return;

      const cookieHeader = this.getCookieHeader();
      const cookies = this.parseCookies(cookieHeader);
      browser = await puppeteer.launch({
        headless: false,
        defaultViewport: null,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
        ],
      });
      const page = await browser.newPage();
      await page.browserContext().setCookie(...cookies);

      let currentUrl = "";
      let seenComments = new Set<string>();
      while (this.privateWorkers.get(linkId) === workerToken) {
        const linkRunning = this.linksPrivate.find(
          (item) => item.id === linkId,
        );
        if (!linkRunning) break;

        if (linkRunning.linkUrl !== currentUrl) {
          currentUrl = linkRunning.linkUrl;
          seenComments = new Set<string>();
          await page.goto(currentUrl, {
            waitUntil: "domcontentloaded",
            timeout: 60_000,
          });
          console.log(`Đã mở ${currentUrl}`);
          await delay(5_000);
          await page.waitForFunction(
            () => {
              const buttons = Array.from(
                document.querySelectorAll<HTMLElement>('[role="button"]'),
              );
              return (
                buttons.find((button) =>
                  /\d+(?:[.,]\d+)?\s*[kmb]?\s*bình luận/i.test(
                    button.innerText || "",
                  ),
                ) || null
              );
            },
            { timeout: 60_000 },
          );
          console.log("Bước 2: Đã tìm thấy nút mở bình luận");
          await page.evaluate(() => {
            const button = Array.from(
              document.querySelectorAll<HTMLElement>('[role="button"]'),
            ).find((item) =>
              /\d+(?:[.,]\d+)?\s*[kmb]?\s*bình luận/i.test(
                item.innerText || "",
              ),
            );
            if (!button) throw new Error("Không tìm thấy nút mở bình luận");
            button.click();
          });
          await delay(3_000);
          console.log("Đã mở danh sách bình luận");
        }

        const comments = await page.evaluate((): ScrapedComment[] => {
          const containerSelector =
            ".x9f619.x78zum5.xdt5ytf.x1odjw0f.xish69e.x1xzabdm.xh8yej3";
          const containers = Array.from(
            document.querySelectorAll<HTMLElement>(containerSelector),
          );
          const articles = containers.flatMap((container) =>
            Array.from(
              container.querySelectorAll<HTMLElement>(
                '[role="article"][aria-label]',
              ),
            ),
          );

          return articles.map((article) => {
            const ariaLabel = article.getAttribute("aria-label") || "";
            const authorLink = article.querySelector(
              'a[href*="facebook.com"]',
            ) as HTMLAnchorElement | null;
            const innerText = article.innerText?.trim() || "";
            const lines = innerText
              .split("\n")
              .map((line) => line.trim())
              .filter(Boolean);

            const nameMatch = ariaLabel.match(
              /(?:dưới tên|under the name|by)\s+(.+?)\s+(?:vào|into|at|on)\s/i,
            );
            let author = nameMatch?.[1]?.trim() || "";
            if (!author) {
              author =
                authorLink?.innerText?.trim() ||
                authorLink?.textContent?.trim() ||
                lines[0] ||
                "";
            }

            const timeLink = article.querySelector(
              'a[aria-describedby][aria-label*="xem bình luận"]',
            );
            const describedTime = timeLink
              ?.getAttribute("aria-describedby")
              ?.split(/\s+/)
              .map((id) => document.getElementById(id)?.innerText?.trim())
              .find(Boolean);
            const exactTimeLine =
              describedTime ||
              lines.find((line) =>
                /^(?:Thứ\s+(?:Hai|Ba|Tư|Năm|Sáu|Bảy)|Chủ Nhật)\s*,.*(?:lúc|at)\s+\d{1,2}:\d{2}/i.test(
                  line,
                ),
              );
            let time = exactTimeLine || "";
            if (!time) {
              const relativeTimeMatch = ariaLabel.match(
                /(?:vào|into|at|on)\s+(.+?)\s*$/i,
              );
              if (relativeTimeMatch) {
                time = relativeTimeMatch[1].trim();
              } else {
                time =
                  lines.find((line) =>
                    /(?:giây|phút|giờ|ngày|tuần|tháng|năm)\s+(?:trước|before)|(?:seconds?|minutes?|hours?|days?|weeks?|months?|years?)\s+ago/i.test(
                      line,
                    ),
                  ) || "";
              }
            }

            const metadataLines = new Set([
              author,
              "·",
              "Trả lời",
              "Thích",
              "Chia sẻ",
              "Chỉnh sửa",
            ]);
            const directMessageElement =
              article.querySelector('span[lang][dir="auto"]') ||
              article.querySelector('div[dir="auto"][style*="text-align"]');
            let message = directMessageElement?.textContent?.trim() || "";

            if (!message) {
              const dirAutoCandidates = Array.from(
                article.querySelectorAll('[dir="auto"]'),
              )
                .map((element) => element.textContent?.trim() || "")
                .filter(Boolean);
              message =
                dirAutoCandidates
                  .filter(
                    (line) =>
                      line !== author &&
                      line !== time &&
                      !/^·$|^Trả lời$|^Thích$|^Chia sẻ$/i.test(line) &&
                      !/^Thứ\s+(?:Hai|Ba|Tư|Năm|Sáu|Bảy|Chủ Nhật)/i.test(
                        line,
                      ) &&
                      !/^\d+\s+(?:giây|phút|giờ|ngày|tuần|tháng|năm)$/i.test(
                        line,
                      ),
                  )
                  .sort((a, b) => b.length - a.length)[0] || "";
            }

            if (!message) {
              message = lines
                .filter(
                  (line) =>
                    !metadataLines.has(line) &&
                    line !== time &&
                    !/^Thứ\s+(?:Hai|Ba|Tư|Năm|Sáu|Bảy|Chủ Nhật)/i.test(line) &&
                    !/^(?:lúc\s+)?\d{1,2}(?::\d{2})?/i.test(line) &&
                    !/^\d+\s+(?:giây|phút|giờ|ngày|tuần|tháng|năm)$/i.test(
                      line,
                    ) &&
                    !/\b(?:giây|phút|giờ|ngày|tuần|tháng|năm)\b.*(?:trước|before)/i.test(
                      line,
                    ),
                )
                .join("\n");
            }

            const commentIdEncoded =
              article.closest('[id^="Y29tbWVudD"]')?.id ||
              article.querySelector('[id^="Y29tbWVudD"]')?.id ||
              "";
            let commentId: string | null = null;
            if (commentIdEncoded) {
              try {
                const decodedId = atob(commentIdEncoded);
                commentId = decodedId.match(/_(\d+)$/)?.[1] || decodedId;
              } catch {
                commentId = commentIdEncoded;
              }
            }

            const profileUrl = authorLink?.href || "";
            let userId: string | null = null;
            let username: string | null = null;
            if (profileUrl) {
              const profile = new URL(profileUrl);
              const numericId =
                profile.searchParams.get("id") ||
                profile.pathname.match(/\/(\d+)(?:\/|$)/)?.[1] ||
                null;
              username =
                profile.pathname
                  .split("/")
                  .filter(Boolean)[0]
                  ?.replace(/^profile$/, "") || null;
              userId = numericId || username;
            }

            return {
              commentId,
              commentIdEncoded,
              userId,
              username,
              profileUrl,
              author,
              time,
              message,
            };
          });
        });

        const postId = linkRunning.postIdV1 ?? linkRunning.postId;
        if (!postId) {
          throw new Error(`Missing postId for private link ${linkId}`);
        }

        const previousComments = this.queuedPrivateCommentIds.get(linkId);
        const seenIds =
          previousComments?.postId === postId
            ? previousComments.ids
            : new Set<string>();
        const newCommentIds = new Set<string>();
        const commentsToQueue: Partial<CommentEntity>[] = [];

        for (const comment of comments) {
          const commentKey =
            comment.commentId ||
            comment.commentIdEncoded ||
            `${comment.profileUrl}-${comment.message}-${comment.time}`;
          if (
            seenComments.has(commentKey) ||
            seenIds.has(commentKey) ||
            newCommentIds.has(commentKey)
          ) {
            continue;
          }

          const createdAt = formatFacebookTimeUtc(comment.time);
          console.log(
            JSON.stringify({
              commentId: comment.commentId,
              userId: comment.userId,
              userName: comment.author,
              time: createdAt,
              message: comment.message,
            }),
          );

          if (!createdAt) {
            console.error(
              `Skip comment ${commentKey}: unsupported time "${comment.time}"`,
            );
            seenComments.add(commentKey);
            continue;
          }

          newCommentIds.add(commentKey);
          commentsToQueue.push({
            message: comment.message,
            userUid: comment.userId ?? comment.username ?? comment.profileUrl,
            linkId,
            username: comment.author || comment.username || "",
            cmtId: comment.commentId || comment.commentIdEncoded || commentKey,
            createdAt: new Date(`${createdAt.replace(" ", "T")}Z`),
            postId,
            phoneNumber: extractPhoneNumber(comment.message),
          });
        }

        if (commentsToQueue.length > 0) {
          await this.queue.addBulk(
            commentsToQueue.map((comment) => ({
              name: KEY_HANDLE_QUEUE.ADD_COMMENT,
              data: comment,
              opts: {
                removeOnComplete: true,
                removeOnFail: true,
                attempts: 3,
              },
            })),
          );
          for (const commentId of newCommentIds) {
            seenIds.add(commentId);
            seenComments.add(commentId);
          }
          this.queuedPrivateCommentIds.set(linkId, { postId, ids: seenIds });
        }

        await delay(FACEBOOK_COMMENT_POLL_INTERVAL);
      }
    } catch (error) {
      const link = this.linksPrivate.find((item) => item.id === linkId);
      console.log(
        `Crawl private comment with postId ${link?.postId} Error.`,
        error,
      );
    } finally {
      await browser?.close();
    }
  }

  private getCookieHeader() {
    const cookieHeader = this.configService.get<string>("FACEBOOK_COOKIE");
    if (!cookieHeader) {
      throw new Error("FACEBOOK_COOKIE chưa được cấu hình");
    }

    return cookieHeader.trim().replace(/;$/, "");
  }

  private parseCookies(cookieHeader: string) {
    const httpOnlyNames = new Set(["c_user", "xs", "datr", "sb"]);
    return cookieHeader
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const separator = part.indexOf("=");
        if (separator === -1) throw new Error(`Cookie không hợp lệ: ${part}`);

        const name = part.slice(0, separator).trim();
        const value = part.slice(separator + 1).trim();
        return {
          name,
          value,
          domain: ".facebook.com",
          path: "/",
          secure: true,
          httpOnly: httpOnlyNames.has(name),
          sameSite: "Lax" as const,
        };
      });
  }

  async getLinkSchedule(key = KEY_GET_COMMENT) {
    const port = this.configService.get<string>("PORT");
    try {
      const dataRedis = await this.redisService.get(key);
      if (dataRedis) {
        const links = JSON.parse(dataRedis);
        return links[port] ?? [];
      }

      return [];
    } catch (error) {
      return [];
    }
  }
}
