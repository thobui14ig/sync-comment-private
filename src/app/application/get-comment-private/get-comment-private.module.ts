import { ServicesModule } from "@infrastructure/services/services.module";
import { Module } from "@nestjs/common";
import { GetCommentPrivateUseCase } from "./get-comment-private";

@Module({
  imports: [ServicesModule],
  providers: [GetCommentPrivateUseCase],
  exports: [GetCommentPrivateUseCase],
})
export class GetCommentPrivateUseCaseModule {}
