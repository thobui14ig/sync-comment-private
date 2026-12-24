import { Module } from "@nestjs/common";
import { FacebookPublicService } from "./facebook-public.service";
import { HttpModule } from "@nestjs/axios";
import { FacebookPrivateService } from "./facebook-private.service";

const services = [FacebookPublicService, FacebookPrivateService];
@Module({
  imports: [HttpModule],
  providers: [...services],
  exports: [...services],
})
export class ServicesModule {}
