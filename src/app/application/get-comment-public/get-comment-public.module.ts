import { ServicesModule } from "@infrastructure/services/services.module";
import { Module } from "@nestjs/common";
import { GetCommentPublicUseCase } from "./get-comment-public";

@Module({
    imports: [
        ServicesModule
    ],
    controllers: [],
    providers: [GetCommentPublicUseCase],
    exports: [GetCommentPublicUseCase],
})
export class GetCommentPublicUseCaseModule { }
