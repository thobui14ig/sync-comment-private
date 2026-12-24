import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ConfigService } from '@nestjs/config';

export class App {
  static async bootstrap(module: any) {
    const app = await NestFactory.create(module);
    const configService = app.get(ConfigService);
    const port = configService.get<number>('PORT', 4000);
    await app.listen(port);
    console.log(`Start port ${port}`);
  }
}
App.bootstrap(AppModule);
