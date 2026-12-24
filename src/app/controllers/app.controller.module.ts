import { Module } from "@nestjs/common";
import { AppController } from "./app.controller";
import { SyncCommentUseCaseModule } from "@application/sync-comment/sync-comment.module";

@Module({
    controllers: [AppController],
    imports: [SyncCommentUseCaseModule]
})
export class AppControllerModule{}