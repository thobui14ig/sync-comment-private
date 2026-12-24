import { GetCommentPublicUseCase } from "@application/get-comment-public/get-comment-public";
import { LinkEntity } from "@domain/entities/links.entity";
import { RedisService } from "@infrastructure/common/redis/redis.service";
import { ConfigService } from "@nestjs/config";
import { Queue } from "bull";
import * as puppeteer from "puppeteer";
import { formatFacebookTimeUtc, SyncCommentUseCase } from "./sync-comment.usecase";

jest.mock("node-fetch", () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock("@common/helper", () => ({
  delay: jest.fn().mockResolvedValue(undefined),
  extractPhoneNumber: jest.fn().mockReturnValue(null),
  groupPostsByType: jest.fn(),
}));
jest.mock("puppeteer", () => ({
  launch: jest.fn(),
}));

describe("formatFacebookTimeUtc", () => {
  it("formats English Facebook date strings", () => {
    expect(formatFacebookTimeUtc("Thursday, 24 December, 2026 lúc 21:07")).toBe(
      "2026-12-24 14:07:00",
    );
  });

  it("formats US-style English Facebook date strings", () => {
    expect(formatFacebookTimeUtc("December 24, 2026 at 21:07")).toBe(
      "2026-12-24 14:07:00",
    );
  });
});

describe("SyncCommentUseCase private links", () => {
  it("launches one browser for the link, logs comments, and queues them", async () => {
    const setCookie = jest.fn();
    const comment = {
      commentId: "comment-1",
      commentIdEncoded: "encoded-comment-1",
      userId: "facebook-user",
      username: "facebook-user",
      profileUrl: "https://www.facebook.com/facebook-user",
      author: "name",
      time: "5 Tháng 4, 2026 lúc 14:30",
      message: "message",
    };
    const page = {
      browserContext: jest.fn().mockReturnValue({ setCookie }),
      goto: jest.fn(),
      waitForFunction: jest.fn().mockResolvedValue(true),
      evaluate: jest.fn().mockImplementation(async () => {
        (syncComment as any).privateWorkers.delete(1);
        return [comment];
      }),
    };
    const browser = {
      newPage: jest.fn().mockResolvedValue(page),
      close: jest.fn(),
    };
    (puppeteer.launch as jest.Mock).mockResolvedValue(browser);
    const redisService = {} as RedisService;
    const addBulk = jest.fn();
    const configService = {
      get: jest.fn().mockReturnValue("c_user=123456; xs=session-cookie;"),
    } as unknown as ConfigService;
    const syncComment = new SyncCommentUseCase(
      configService,
      redisService,
      {} as GetCommentPublicUseCase,
      { addBulk } as unknown as Queue,
    );
    const link = {
      id: 1,
      userId: 123,
      postId: "post-1",
      postIdV1: null,
      linkUrl: "https://www.facebook.com/video",
      delayTime: 0,
    } as LinkEntity;
    const workerToken = Symbol();
    syncComment.linksPrivate = [link];
    (syncComment as any).privateWorkers.set(link.id, workerToken);
    const log = jest.spyOn(console, "log").mockImplementation();

    try {
      await syncComment.processLinkPrivate(link.id, workerToken);

      expect(puppeteer.launch).toHaveBeenCalledTimes(1);
      expect(setCookie).toHaveBeenCalledWith(
        expect.objectContaining({ name: "c_user", value: "123456" }),
        expect.objectContaining({ name: "xs", value: "session-cookie" }),
      );
      expect(configService.get).toHaveBeenCalledWith("FACEBOOK_COOKIE");
      expect(log).toHaveBeenCalledWith(
        JSON.stringify({
          commentId: "comment-1",
          userId: "facebook-user",
          userName: "name",
          time: "2026-04-05 07:30:00",
          message: "message",
        }),
      );
      expect(addBulk).toHaveBeenCalledWith([
        expect.objectContaining({
          name: "add-comment",
          data: expect.objectContaining({
            message: "message",
            userUid: "facebook-user",
            linkId: 1,
            username: "name",
            cmtId: "comment-1",
            createdAt: new Date("2026-04-05T07:30:00.000Z"),
            postId: "post-1",
            phoneNumber: null,
          }),
          opts: expect.objectContaining({
            removeOnComplete: true,
            removeOnFail: true,
            attempts: 3,
          }),
        }),
      ]);
      expect(browser.close).toHaveBeenCalledTimes(1);
    } finally {
      log.mockRestore();
    }
  });
});
