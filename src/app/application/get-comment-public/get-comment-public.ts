import { LinkEntity } from '@domain/entities/links.entity';
import { FacebookPublicService } from '@infrastructure/services/facebook-public.service';
import { Injectable } from '@nestjs/common';
import { ICommentResponse } from './get-comment-public.i';

@Injectable()
export class GetCommentPublicUseCase {
  constructor(private readonly facebookService: FacebookPublicService) {}

  async executeOne(link: LinkEntity): Promise<ICommentResponse> {
    const postId = link.postIdV1??link.postId
    let data = await this.facebookService.getOneComment(postId)
    
    return data;
  }

  async executeMany(link: LinkEntity): Promise<ICommentResponse[]> {
    const postId = link.postIdV1??link.postId
    return await this.facebookService.getManyComments(postId)
  }
}
