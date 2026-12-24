import { LinkEntity } from "@domain/entities/links.entity";
import type { FacebookPrivateService } from "@infrastructure/services/facebook-private.service";
import { GetCommentPrivateUseCase } from "./get-comment-private";

jest.mock("node-fetch", () => ({
  __esModule: true,
  default: jest.fn(),
}));

describe("GetCommentPrivateUseCase", () => {
  it("passes the link owner and URL to the private comment service", async () => {
    const facebookService = {
      getManyComments: jest.fn().mockResolvedValue([]),
    } as unknown as FacebookPrivateService;
    const useCase = new GetCommentPrivateUseCase(facebookService);
    const link = {
      postId: "original-post",
      postIdV1: "encoded-post",
      userId: 123,
      linkUrl: "https://www.facebook.com/reel/post",
    } as LinkEntity;

    await useCase.executeMany(link);

    expect(facebookService.getManyComments).toHaveBeenCalledWith(
      "encoded-post",
      123,
      link.linkUrl,
    );
  });
});
