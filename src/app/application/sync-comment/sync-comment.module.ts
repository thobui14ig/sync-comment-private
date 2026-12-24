import { GetCommentPublicUseCaseModule } from "@application/get-comment-public/get-comment-public.module";
import { RedisModule } from "@infrastructure/common/redis/redis.module";
import { HttpModule } from "@nestjs/axios";
import { BullModule } from "@nestjs/bull";
import { Module } from "@nestjs/common";
import { KEY_QUEUE } from "./sync-comment-usecase.i";
import { SyncCommentUseCase } from "./sync-comment.usecase";

@Module({
  imports: [
    RedisModule,
    GetCommentPublicUseCaseModule,
    HttpModule,
    BullModule.registerQueue({
      name: KEY_QUEUE.COMMENT,
    }),
  ],
  providers: [SyncCommentUseCase],
  exports: [SyncCommentUseCase],
})
export class SyncCommentUseCaseModule {}
