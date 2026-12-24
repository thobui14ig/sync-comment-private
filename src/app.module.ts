import { SyncCommentUseCaseModule } from '@application/sync-comment/sync-comment.module';
import { BullModule } from '@nestjs/bull';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { AppControllerModule } from './app/controllers/app.controller.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    BullModule.forRootAsync({
      useFactory: async (configService: ConfigService) => ({
        redis: {
          host: configService.get('REDIS_HOST', 'localhost'),
          port: configService.get('REDIS_PORT', 6379),
        },
      }),
      inject: [ConfigService],
    }),
    SyncCommentUseCaseModule,
    ScheduleModule.forRoot(),
    AppControllerModule
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
