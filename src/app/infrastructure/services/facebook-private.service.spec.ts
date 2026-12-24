import { RedisService } from "@infrastructure/common/redis/redis.service";
import { LoadResource } from "@infrastructure/service.i";
import fetch from "node-fetch";
import { FacebookPrivateService } from "./facebook-private.service";

jest.mock("node-fetch", () => ({
  __esModule: true,
  default: jest.fn(),
}));

const mockedFetch = fetch as jest.MockedFunction<typeof fetch>;

describe("FacebookPrivateService", () => {
  const cookie = {
    cookie: "c_user=123456; xs=session-cookie",
    fbDtsg: "fb-dtsg-for-user",
    jazoest: "12345",
  };
  const redisService = {
    get: jest.fn(),
  } as unknown as RedisService;
  let service: FacebookPrivateService;

  beforeEach(() => {
    jest.clearAllMocks();
    redisService.get = jest.fn(async (key: string) => {
      if (key === LoadResource.COOKIE)
        return JSON.stringify({ "123": [cookie] });
      if (key === LoadResource.PROXY_CMT) {
        return JSON.stringify([
          { proxyAddress: "127.0.0.1:8080:user:password" },
        ]);
      }
      return null;
    });
    mockedFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ data: { node: { comments: { edges: [] } } } }),
    } as unknown as Awaited<ReturnType<typeof fetch>>);
    service = new FacebookPrivateService(redisService);
  });

  it("uses the owner cookie values in the GraphQL request", async () => {
    await service.getManyComments(
      "post-1",
      123,
      "https://www.facebook.com/reel/post-1",
    );

    expect(mockedFetch).toHaveBeenCalledTimes(1);
    const [, options] = mockedFetch.mock.calls[0];
    expect(options.headers).toMatchObject({ cookie: cookie.cookie });

    const body = new URLSearchParams(options.body as string);
    expect(body.get("av")).toBe("123456");
    expect(body.get("__user")).toBe("123456");
    expect(body.get("fb_dtsg")).toBe(cookie.fbDtsg);
    expect(body.get("jazoest")).toBe(cookie.jazoest);
  });

  it("does not use a cookie belonging to another user", async () => {
    await service.getManyComments(
      "post-1",
      456,
      "https://www.facebook.com/reel/post-1",
    );

    expect(mockedFetch).not.toHaveBeenCalled();
  });

  it("supports a flat Redis cookie list scoped by createdBy", async () => {
    redisService.get = jest.fn(async (key: string) => {
      if (key === LoadResource.COOKIE)
        return JSON.stringify([{ ...cookie, createdBy: 123 }]);
      if (key === LoadResource.PROXY_CMT) {
        return JSON.stringify([
          { proxyAddress: "127.0.0.1:8080:user:password" },
        ]);
      }
      return null;
    });

    await service.getManyComments(
      "post-1",
      123,
      "https://www.facebook.com/reel/post-1",
    );

    expect(mockedFetch).toHaveBeenCalledTimes(1);
  });
});
