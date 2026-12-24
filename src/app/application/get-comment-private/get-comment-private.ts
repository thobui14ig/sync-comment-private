import { LinkEntity } from "@domain/entities/links.entity";
import { FacebookPrivateService } from "@infrastructure/services/facebook-private.service";
import { Injectable } from "@nestjs/common";
import { ICommentResponse } from "@application/get-comment-public/get-comment-public.i";

@Injectable()
export class GetCommentPrivateUseCase {
  constructor(private readonly facebookService: FacebookPrivateService) {}

  async executeOne(link: LinkEntity): Promise<ICommentResponse> {
    const postId = link.postIdV1 ?? link.postId;
    if (!postId) return null;
    return this.facebookService.getOneComment(
      postId,
      link.userId,
      link.linkUrl,
    );
  }

  async executeMany(link: LinkEntity): Promise<ICommentResponse[]> {
    const postId = link.postIdV1 ?? link.postId;
    if (!postId) return [];
    return (
      (await this.facebookService.getManyComments(
        postId,
        link.userId,
        link.linkUrl,
      )) ?? []
    );
  }
}
