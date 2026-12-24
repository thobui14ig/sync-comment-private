import { SyncCommentUseCase } from "@application/sync-comment/sync-comment.usecase";
import { Controller, Get, HttpCode, HttpStatus, Post } from "@nestjs/common";

@Controller()
export class AppController {
    constructor(private readonly syncCommentService: SyncCommentUseCase) {}

    @Get('health-check')
    healthCheck() {
        return {
            speed: this.syncCommentService.speed,
            status: "live"
        };
    }

    @Post('restart')
    @HttpCode(HttpStatus.ACCEPTED)
    restart() {
        console.log('Restart service...');
        setTimeout(() => {
            process.exit(1);
        }, 1000);

        return {
            message: 'Service is restarting...',
        };
    }
}